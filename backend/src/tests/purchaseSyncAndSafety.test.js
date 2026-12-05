const { request, app, register, createAdmin, as, uid } = require('./helpers');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const Dealer = require('../models/Dealer');
const DealerOffer = require('../models/DealerOffer');
const Purchase = require('../models/Purchase');
const PaymentRecord = require('../models/PaymentRecord');
const AdvanceInvoice = require('../models/AdvanceInvoice');
const OfferRevision = require('../models/OfferRevision');
const PurchaseAgreement = require('../models/PurchaseAgreement');

const BANK = {
  bankName: 'Meezan Bank',
  accountHolderName: 'Apex Motors',
  accountNumber: '0123456789',
  iban: 'PK36MEZN0000000123456789',
};

async function scenario() {
  const admin = await createAdmin();
  const buyer = await register('buyer', { name: 'Primary Buyer' });
  const dealerUser = await register('dealer');
  const dealer = await Dealer.findByIdAndUpdate(dealerUser.user.dealer._id, { verificationStatus: 'verified' }, { new: true });

  await as(admin).put('/api/admin/settings').send({
    settings: [
      { key: 'advancePaymentEnabled', value: true },
      { key: 'advanceDefaultPercent', value: 10 },
      { key: 'advanceMaxPercent', value: 25 },
    ],
  });
  await as(dealerUser).patch('/api/dealers/advance-settings').send({ enabled: true, percent: 10, ...BANK });

  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: `Sync Motors ${uid()}` });
  const vehicle = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'City',
    variant: 'Aspire',
    year: 2026,
    colors: ['Crystal Black'],
    isActive: true,
  });

  const group = await Group.create({
    vehicle: vehicle.body.data._id,
    createdBy: buyer.user._id,
    title: 'Sync Car Group',
    targetSize: 5,
    memberCount: 1,
    status: 'deal_selected',
    joinDeadline: new Date(Date.now() + 7 * 86400000),
    purchaseDeadline: new Date(Date.now() + 7 * 86400000),
  });
  await GroupMember.create({ group: group._id, user: buyer.user._id, role: 'creator', status: 'active' });

  // Mirrors the reported Rs. 950,000 quotation: 880,000 list, 835,000 final,
  // one dealer-stated on-road price of 950,000, no itemised taxes/charges.
  const offer = await DealerOffer.create({
    group: group._id,
    dealer: dealer._id,
    pricePerUnit: 880000,
    finalPrice: 835000,
    discount: 45000,
    onRoadPrice: 950000,
    deliveryDays: 7,
    status: 'selected',
    expiresAt: new Date(Date.now() + 5 * 86400000),
  });
  group.selectedOffer = offer._id;
  await group.save();

  return { admin, buyer, dealerUser, dealer, group, offer, vehicle: vehicle.body.data };
}

describe('Purchase progress, evidence count and safe deletion', () => {
  it('keeps one purchase with correct evidence/progress, PDF content and production-safe QR origin', async () => {
    const ctx = await scenario();
    const init = await as(ctx.buyer).post(`/api/purchases/groups/${ctx.group._id}`).send({ offer: String(ctx.offer._id) });
    expect(init.status).toBe(201);
    const pId = init.body.data.purchase._id;

    const duplicate = await as(ctx.buyer).post(`/api/purchases/groups/${ctx.group._id}`).send({ offer: String(ctx.offer._id) });
    expect(duplicate.status).toBe(409);
    expect(await Purchase.countDocuments({ group: ctx.group._id, buyer: ctx.buyer.user._id })).toBe(1);

    await as(ctx.dealerUser).patch(`/api/purchases/${pId}/confirm`).send({});
    await as(ctx.dealerUser).post(`/api/purchases/${pId}/advance-invoice`).send({});
    await as(ctx.buyer)
      .post(`/api/purchases/${pId}/advance-invoice/evidence`)
      .attach('file', Buffer.from('receipt'), { filename: 'advance.png', contentType: 'image/png' });

    // Dealer list: real buyer name and evidence from the linked advance invoice.
    const list = await as(ctx.dealerUser).get('/api/purchases/dealer/list');
    const row = list.body.data.find((r) => String(r._id) === String(pId));
    expect(row.buyer.name).toBe('Primary Buyer');
    expect(row.evidenceCount).toBe(1);
    expect(row.progress.steps.find((s) => s.key === 'evidence_submitted').complete).toBe(true);
    expect(row.progress.steps.find((s) => s.key === 'advance_payment_verified').complete).toBe(false);

    // Authorized verification — evidence alone never verifies a payment.
    await as(ctx.dealerUser).patch(`/api/purchases/${pId}/advance-invoice/verification`).send({ decision: 'verified' });
    const detail = await as(ctx.buyer).get(`/api/purchases/${pId}`);
    const flags = Object.fromEntries(detail.body.data.purchase.progress.steps.map((s) => [s.key, s.complete]));
    expect(flags.evidence_submitted).toBe(true);
    expect(flags.advance_payment_verified).toBe(true);
    expect(flags.agreement_generated).toBe(true);
    expect(flags.awaiting_vehicle_collection).toBe(true);
    expect(detail.body.data.purchase.vehicleDetails.color).toBe('Crystal Black');

    // PDF content: corrected terms, itemised on-road amount, no stray '?' or
    // removed sections, and a QR URL built from the configured app origin.
    const pdfRes = await as(ctx.buyer).get(`/api/purchases/${pId}/agreements/pdf`);
    expect(pdfRes.status).toBe(200);
    const pdf = String(pdfRes.body);
    expect(pdf).toContain('If the buyer cancels the purchase, the advance payment will not be refunded.');
    expect(pdf).toContain('Settle remaining balance at dealership via bank transfer or cash.');
    expect(pdf).toContain('On-Road Charges');
    expect(pdf).toContain('115,000.00');
    expect(pdf).not.toContain('Stock Reference');
    expect(pdf).not.toContain('Collection Deadline');
    expect(pdf).not.toContain('PHYSICAL HANDOVER ACKNOWLEDGEMENT');
    expect(pdf).not.toContain('?');
    expect(pdf).toContain('/verify/agreement/');
    expect(pdf).not.toContain('localhost:5000');

    const agreement = await PurchaseAgreement.findOne({ purchase: pId }).lean();
    const verified = await request(app).get(`/api/public/verify-agreement/${agreement.qrToken}`);
    expect(verified.status).toBe(200);
    expect(verified.body.data.valid).toBe(true);

    // A revised version must download by its explicit version number.
    const revised = await as(ctx.dealerUser).post(`/api/purchases/${pId}/agreements/revise`).send({ reason: 'Updated handover details' });
    expect(revised.status).toBe(201);
    expect(revised.body.data.agreement.version).toBe(2);
    const revisedPdf = await as(ctx.buyer).get(`/api/purchases/${pId}/agreements/pdf?version=2`);
    expect(revisedPdf.status).toBe(200);
    expect(String(revisedPdf.body)).toContain('VEHICLE PURCHASE & HANDOVER AGREEMENT');

    // Safe delete: only the purchase leaves the dealer list; records survive.
    const removed = await as(ctx.dealerUser).delete(`/api/purchases/${pId}`).send({ reason: 'test archive' });
    expect(removed.status).toBe(200);
    const after = await as(ctx.dealerUser).get('/api/purchases/dealer/list');
    expect(after.body.data.some((r) => String(r._id) === String(pId))).toBe(false);
    expect(await AdvanceInvoice.countDocuments({ purchase: pId })).toBe(1);
    expect(await PaymentRecord.countDocuments({ purchase: pId })).toBe(1);
    expect(await PurchaseAgreement.countDocuments({ purchase: pId })).toBe(2);
    expect(await Purchase.countDocuments({ _id: pId })).toBe(1);
  });

  it('archives only the selected quotation and preserves its revision history', async () => {
    const ctx = await scenario();
    const locked = await Group.create({
      vehicle: ctx.vehicle._id,
      createdBy: ctx.buyer.user._id,
      title: 'Archive Quotation Group',
      targetSize: 5,
      memberCount: 1,
      status: 'locked',
      joinDeadline: new Date(Date.now() + 86400000),
      quoteDeadline: new Date(Date.now() + 86400000),
    });
    const payload = {
      pricePerUnit: 880000,
      finalPrice: 835000,
      onRoadPrice: 950000,
      deliveryDays: 7,
      validityDays: 7,
    };
    const submitted = await as(ctx.dealerUser).post(`/api/offers/groups/${locked._id}`).send(payload);
    expect(submitted.status).toBe(201);
    const offerId = submitted.body.data.offer._id;
    expect(await OfferRevision.countDocuments({ offer: offerId })).toBe(1);

    const removed = await as(ctx.dealerUser).delete(`/api/offers/${offerId}`);
    expect(removed.status).toBe(200);
    const list = await as(ctx.dealerUser).get('/api/offers/mine');
    expect(list.body.data.some((o) => String(o._id) === String(offerId))).toBe(false);
    expect(await OfferRevision.countDocuments({ offer: offerId })).toBe(1);
    expect(await DealerOffer.countDocuments({ _id: offerId })).toBe(1);
  });
});
