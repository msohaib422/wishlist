const { register, createAdmin, as, uid } = require('./helpers');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const Dealer = require('../models/Dealer');
const DealerOffer = require('../models/DealerOffer');
const Purchase = require('../models/Purchase');
const PurchaseAgreement = require('../models/PurchaseAgreement');
const PaymentRecord = require('../models/PaymentRecord');
const DeliveryDispute = require('../models/DeliveryDispute');

const BANK = {
  bankName: 'Meezan Bank',
  accountHolderName: 'Apex Motors Pvt Ltd',
  accountNumber: '0192837465',
  iban: 'PK36MEZN0000000192837465',
  paymentInstructions: 'Quote invoice number in IBFT remarks',
};

async function setupScenario({ withSecondBuyer = false } = {}) {
  const admin = await createAdmin();
  const buyer1 = await register('buyer');
  const buyer2 = withSecondBuyer ? await register('buyer') : null;
  const outsider = await register('buyer');
  const dealerUser = await register('dealer');
  const otherDealerUser = await register('dealer');

  const dealer = await Dealer.findByIdAndUpdate(
    dealerUser.user.dealer._id,
    { verificationStatus: 'verified' },
    { new: true }
  );
  await Dealer.findByIdAndUpdate(
    otherDealerUser.user.dealer._id,
    { verificationStatus: 'verified' },
    { new: true }
  );

  await as(admin).put('/api/admin/settings').send({
    settings: [
      { key: 'advancePaymentEnabled', value: true },
      { key: 'advanceDefaultPercent', value: 10 },
      { key: 'advanceMaxPercent', value: 25 },
    ],
  });
  await as(dealerUser).patch('/api/dealers/advance-settings').send({
    enabled: true,
    percent: 10,
    ...BANK,
  });

  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: `Handover Motors ${uid()}` });
  const vehicle = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'Civic',
    variant: 'RS Turbo',
    year: 2025,
    bodyType: 'Sedan',
    fuelType: 'Petrol',
    transmission: 'Automatic',
    engine: '1498 cc',
    exShowroomPrice: 2000000,
    colors: ['Crystal Black'],
  });

  const group = await Group.create({
    vehicle: vehicle.body.data._id,
    createdBy: buyer1.user._id,
    title: 'Civic RS Group Deal',
    targetSize: 5,
    memberCount: withSecondBuyer ? 2 : 1,
    city: 'Lahore',
    state: 'Punjab',
    joinDeadline: new Date(Date.now() + 7 * 86400000),
    status: 'deal_selected',
    purchaseDeadline: new Date(Date.now() + 7 * 86400000),
  });
  await GroupMember.create({ group: group._id, user: buyer1.user._id, role: 'creator', status: 'active' });
  if (buyer2) {
    await GroupMember.create({ group: group._id, user: buyer2.user._id, role: 'member', status: 'active' });
  }

  const offer = await DealerOffer.create({
    group: group._id,
    dealer: dealer._id,
    pricePerUnit: 2000000,
    finalPrice: 1900000,
    deliveryDays: 10,
    taxes: 50000,
    deliveryCharges: 50000,
    totalPayable: 2000000,
    expiresAt: new Date(Date.now() + 5 * 86400000),
    status: 'selected',
  });
  group.selectedOffer = offer._id;
  await group.save();

  return { admin, buyer1, buyer2, outsider, dealerUser, otherDealerUser, dealer, group, offer };
}

describe('Complete Vehicle Purchase, Billing & Handover Lifecycle', () => {
  it('executes full end-to-end lifecycle: purchase -> advance -> agreement & QR -> billing & remaining payment -> mutual handover -> completed', async () => {
    const ctx = await setupScenario({ withSecondBuyer: true });

    // 1. Individual purchase initialization for buyer1 & buyer2 in same group
    const init1 = await as(ctx.buyer1).post(`/api/purchases/groups/${ctx.group._id}`).send({ offer: String(ctx.offer._id) });
    expect(init1.status).toBe(201);
    const p1Id = init1.body.data.purchase._id;
    expect(init1.body.data.purchase.purchaseReferenceId).toMatch(/^PUR-\d{4}-/);

    const init2 = await as(ctx.buyer2).post(`/api/purchases/groups/${ctx.group._id}`).send({ offer: String(ctx.offer._id) });
    expect(init2.status).toBe(201);
    const p2Id = init2.body.data.purchase._id;
    expect(init2.body.data.purchase.purchaseReferenceId).not.toBe(init1.body.data.purchase.purchaseReferenceId);

    // Duplicate purchase prevention
    const dupInit = await as(ctx.buyer1).post(`/api/purchases/groups/${ctx.group._id}`).send({ offer: String(ctx.offer._id) });
    expect(dupInit.status).toBe(409);

    // Dealer confirms p1
    const confirm1 = await as(ctx.dealerUser).patch(`/api/purchases/${p1Id}/confirm`).send({});
    expect(confirm1.status).toBe(200);

    // 2. Advance invoice generation & duplicate prevention
    const invRes = await as(ctx.dealerUser).post(`/api/purchases/${p1Id}/advance-invoice`).send({});
    expect(invRes.status).toBe(201);
    expect(invRes.body.data.invoice.advanceAmount).toBe(190000); // 10% of 1,900,000

    const dupInv = await as(ctx.dealerUser).post(`/api/purchases/${p1Id}/advance-invoice`).send({});
    expect(dupInv.status).toBe(409);

    // 3. Buyer submits payment evidence -> pending verification (NOT verified yet)
    const evRes = await as(ctx.buyer1)
      .post(`/api/purchases/${p1Id}/advance-invoice/evidence`)
      .field('note', 'IBFT receipt #101')
      .attach('file', Buffer.from('receipt-img'), { filename: 'adv.png', contentType: 'image/png' });
    expect(evRes.status).toBe(201);
    expect(evRes.body.data.invoice.paymentStatus).toBe('verification_pending');

    // Agreement must not exist before verification
    expect(await PurchaseAgreement.countDocuments({ purchase: p1Id })).toBe(0);

    // 4 & 5. Dealer verifies advance payment -> creates PaymentRecord + auto-generates PurchaseAgreement v1
    const verRes = await as(ctx.dealerUser)
      .patch(`/api/purchases/${p1Id}/advance-invoice/verification`)
      .send({ decision: 'verified' });
    expect(verRes.status).toBe(200);

    const agreementsRes = await as(ctx.buyer1).get(`/api/purchases/${p1Id}/agreements`);
    expect(agreementsRes.status).toBe(200);
    expect(agreementsRes.body.data.activeAgreement).toBeTruthy();
    const agr = agreementsRes.body.data.activeAgreement;
    expect(agr.version).toBe(1);
    expect(agr.status).toBe('active');
    expect(agr.snapshots.financial.verifiedAdvanceReceived).toBe(190000);
    expect(agr.snapshots.financial.remainingBalance).toBe(1810000); // 2,000,000 - 190,000

    // 6. PDF download (multi-page with QR code)
    const pdfRes = await as(ctx.buyer1).get(`/api/purchases/${p1Id}/agreements/pdf`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toMatch(/application\/pdf/);
    expect(String(pdfRes.body).includes('VEHICLE PURCHASE & HANDOVER AGREEMENT')).toBe(true);

    // 7. Public QR verification (must protect sensitive info: no CNIC, no bank account, no email)
    const qrRes = await as(ctx.outsider).get(`/api/public/verify-agreement/${agr.qrToken}`);
    expect(qrRes.status).toBe(200);
    expect(qrRes.body.data.valid).toBe(true);
    expect(qrRes.body.data.verificationStatus).toBe('valid');
    expect(qrRes.body.data.document.documentId).toBe(agr.documentId);
    expect(JSON.stringify(qrRes.body)).not.toContain(BANK.accountNumber);
    expect(JSON.stringify(qrRes.body)).not.toContain(ctx.buyer1.email);

    // Agreement revision preserves v1 and marks it revised
    await as(ctx.dealerUser).patch(`/api/purchases/${p1Id}/handover-details`).send({
      chassisNumber: 'CHS-2025-9911',
      engineNumber: 'ENG-2025-4422',
      color: 'Crystal Black',
    });
    const revRes = await as(ctx.dealerUser).post(`/api/purchases/${p1Id}/agreements/revise`).send({
      reason: 'Added chassis and engine numbers',
    });
    expect(revRes.status).toBe(201);
    expect(revRes.body.data.agreement.version).toBe(2);

    const oldQr = await as(ctx.outsider).get(`/api/public/verify-agreement/${agr.qrToken}`);
    expect(oldQr.body.data.verificationStatus).toBe('revised');

    // 8. Billing record synchronization & Advance Payment Receipt PDF
    const billRes = await as(ctx.buyer1).get(`/api/billing/records/${p1Id}`);
    expect(billRes.status).toBe(200);
    expect(billRes.body.data.record.verifiedAdvance).toBe(190000);
    expect(billRes.body.data.record.remainingBalance).toBe(1810000);
    const advPayRecord = billRes.body.data.record.payments.find((p) => p.paymentType === 'advance');
    expect(advPayRecord).toBeTruthy();

    const advReceiptPdf = await as(ctx.buyer1).get(`/api/billing/payments/${advPayRecord._id}/receipt/pdf`);
    expect(advReceiptPdf.status).toBe(200);
    expect(String(advReceiptPdf.body).includes('ADVANCE PAYMENT RECEIPT')).toBe(true);

    // 9 & 10. Remaining payment submission, duplicate guard, verification, receipt & statement PDF
    const remSubmit = await as(ctx.buyer1)
      .post(`/api/billing/records/${p1Id}/payments`)
      .field('amount', '1810000')
      .field('paymentMethod', 'bank_transfer')
      .field('transactionReference', 'IBFT-FINAL-8899')
      .attach('file', Buffer.from('final-slip'), { filename: 'final.png', contentType: 'image/png' });
    expect(remSubmit.status).toBe(201);
    const remId = remSubmit.body.data.paymentRecord._id;

    // Duplicate pending remaining payment blocked
    const dupRem = await as(ctx.buyer1)
      .post(`/api/billing/records/${p1Id}/payments`)
      .send({ amount: 1810000, paymentMethod: 'cash' });
    expect(dupRem.status).toBe(409);

    // Outsider cannot verify payment
    const unauthVerify = await as(ctx.outsider)
      .patch(`/api/billing/payments/${remId}/verify`)
      .send({ decision: 'verified' });
    expect(unauthVerify.status).toBe(403);

    // Dealer verifies remaining payment -> receipt issued
    const remVerify = await as(ctx.dealerUser)
      .patch(`/api/billing/payments/${remId}/verify`)
      .send({ decision: 'verified' });
    expect(remVerify.status).toBe(200);
    expect(remVerify.body.data.paymentRecord.receiptNumber).toMatch(/^RCP-REM-/);

    const remReceiptPdf = await as(ctx.buyer1).get(`/api/billing/payments/${remId}/receipt/pdf`);
    expect(remReceiptPdf.status).toBe(200);
    expect(String(remReceiptPdf.body).includes('REMAINING PAYMENT RECEIPT')).toBe(true);

    const stmtPdf = await as(ctx.buyer1).get(`/api/billing/records/${p1Id}/statement/pdf`);
    expect(stmtPdf.status).toBe(200);
    expect(String(stmtPdf.body).includes('FINAL FINANCIAL STATEMENT')).toBe(true);

    // 11. Dealer marks vehicle as delivered (must NOT complete purchase yet)
    const deliverRes = await as(ctx.dealerUser)
      .post(`/api/purchases/${p1Id}/delivery/dealer-confirm`)
      .field('actualDeliveryDate', '2026-12-04')
      .field('actualDeliveryTime', '14:30')
      .field('handoverNotes', 'Handed over keys and spare fob');
    expect(deliverRes.status).toBe(200);
    expect(deliverRes.body.data.purchase.delivery.status).toBe('buyer_confirmation_pending');
    expect(deliverRes.body.data.purchase.status).not.toBe('completed');

    // Outsider cannot confirm delivery
    const unauthConfirm = await as(ctx.outsider).post(`/api/purchases/${p1Id}/delivery/buyer-confirm`).send({});
    expect(unauthConfirm.status).toBe(403);

    // 12 & 13. Buyer confirms physical receipt -> Purchase Completed!
    const buyerConfirm = await as(ctx.buyer1).post(`/api/purchases/${p1Id}/delivery/buyer-confirm`).send({ note: 'Received in perfect condition' });
    expect(buyerConfirm.status).toBe(200);
    expect(buyerConfirm.body.data.purchase.delivery.status).toBe('completed');
    expect(buyerConfirm.body.data.purchase.status).toBe('completed');

    // Billing summary reflects real numbers
    const summaryRes = await as(ctx.buyer1).get('/api/billing/summary');
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.summary.totalVerifiedReceived).toBe(2000000);
    expect(summaryRes.body.data.summary.completedTransactions).toBe(1);
  });

  it('handles buyer non-delivery dispute and admin dispute investigation/resolution', async () => {
    const ctx = await setupScenario();
    const init = await as(ctx.buyer1).post(`/api/purchases/groups/${ctx.group._id}`).send({ offer: String(ctx.offer._id) });
    const pId = init.body.data.purchase._id;
    await as(ctx.dealerUser).patch(`/api/purchases/${pId}/confirm`).send({});
    await as(ctx.dealerUser).post(`/api/purchases/${pId}/advance-invoice`).send({});
    await as(ctx.buyer1)
      .post(`/api/purchases/${pId}/advance-invoice/evidence`)
      .attach('file', Buffer.from('img'), { filename: 'adv.png', contentType: 'image/png' });
    await as(ctx.dealerUser)
      .patch(`/api/purchases/${pId}/advance-invoice/verification`)
      .send({ decision: 'verified' });

    // Dealer marks delivered
    await as(ctx.dealerUser)
      .post(`/api/purchases/${pId}/delivery/dealer-confirm`)
      .field('actualDeliveryDate', '2026-12-04')
      .field('actualDeliveryTime', '15:00')
      .field('handoverNotes', 'Left at showroom');

    // 14. Buyer selects "Not Received" -> creates dispute, does NOT complete purchase
    const disputeRes = await as(ctx.buyer1)
      .post(`/api/purchases/${pId}/delivery/buyer-dispute`)
      .field('statement', 'I visited the dealership and the vehicle was not ready for handover.');
    expect(disputeRes.status).toBe(201);
    const disputeId = disputeRes.body.data.dispute._id;
    expect(disputeRes.body.data.purchase.delivery.status).toBe('disputed');
    expect(disputeRes.body.data.purchase.status).not.toBe('completed');

    // Non-admin cannot resolve dispute
    const unauthResolve = await as(ctx.dealerUser)
      .post(`/api/admin/disputes/${disputeId}/resolve`)
      .send({ decision: 'uphold_dealer', reason: 'Trying to force complete' });
    expect(unauthResolve.status).toBe(403);

    // 15. Admin reviews & resolves dispute -> reopens handover
    const listRes = await as(ctx.admin).get('/api/admin/disputes?status=open');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.disputes.length).toBe(1);

    const resolveRes = await as(ctx.admin)
      .post(`/api/admin/disputes/${disputeId}/resolve`)
      .send({ decision: 'reopen_handover', reason: 'Dealer confirmed vehicle PDI was still pending; handover reopened.' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.dispute.status).toBe('reopened');
    expect(resolveRes.body.data.purchase.delivery.status).toBe('awaiting_collection');
  });
});
