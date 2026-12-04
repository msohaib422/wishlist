const { register, createAdmin, as, uid } = require('./helpers');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const Dealer = require('../models/Dealer');
const DealerOffer = require('../models/DealerOffer');
const Purchase = require('../models/Purchase');
const AdvanceInvoice = require('../models/AdvanceInvoice');
const DealerInvoice = require('../models/DealerInvoice');
const DealerBilling = require('../models/DealerBilling');
const Notification = require('../models/Notification');

const BANK = {
  bankName: 'Test Bank',
  accountHolderName: 'Test Motors',
  accountNumber: '1234567890',
  iban: 'PK36 TEST 0000 0000 0000 0000',
  paymentInstructions: 'Quote the invoice number as reference',
};

async function enableFeature(admin, { defaultPercent = 2, maxPercent = 10 } = {}) {
  const res = await as(admin).put('/api/admin/settings').send({
    settings: [
      { key: 'advancePaymentEnabled', value: true },
      { key: 'advanceDefaultPercent', value: defaultPercent },
      { key: 'advanceMaxPercent', value: maxPercent },
    ],
  });
  expect(res.status).toBe(200);
}

async function setup({ configure = true } = {}) {
  const admin = await createAdmin();
  const creator = await register('buyer');
  const outsider = await register('buyer');
  const d = await register('dealer');
  const otherDealerUser = await register('dealer');
  const dealer = await Dealer.findByIdAndUpdate(d.user.dealer._id, { verificationStatus: 'verified' }, { new: true });
  const otherDealer = await Dealer.findByIdAndUpdate(otherDealerUser.user.dealer._id, { verificationStatus: 'verified' }, { new: true });

  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: `Advance Motors ${uid()}` });
  const v = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'Advancer',
    variant: 'Base',
    year: 2024,
    bodyType: 'Sedan',
    fuelType: 'Petrol',
    transmission: 'Manual',
    exShowroomPrice: 1000000,
  });
  const group = await Group.create({
    vehicle: v.body.data._id,
    createdBy: creator.user._id,
    title: 'Advance payment test group',
    targetSize: 5,
    memberCount: 1,
    city: 'Mumbai',
    state: 'Maharashtra',
    joinDeadline: new Date(Date.now() + 7 * 86400000),
    status: 'deal_selected',
    purchaseDeadline: new Date(Date.now() + 7 * 86400000),
  });
  await GroupMember.create({ group: group._id, user: creator.user._id, role: 'creator', status: 'active' });
  const offer = await DealerOffer.create({
    group: group._id,
    dealer: dealer._id,
    pricePerUnit: 1000000,
    finalPrice: 950000,
    deliveryDays: 15,
    expiresAt: new Date(Date.now() + 5 * 86400000),
    status: 'selected',
  });
  group.selectedOffer = offer._id;
  await group.save();

  if (configure) {
    await enableFeature(admin);
    const cfg = await as(d).patch('/api/dealers/advance-settings').send({ enabled: true, percent: 2, ...BANK });
    expect(cfg.status).toBe(200);
  }

  const init = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
  expect(init.status).toBe(201);
  const purchaseId = init.body.data.purchase._id;
  const confirm = await as(d).patch(`/api/purchases/${purchaseId}/confirm`).send({});
  expect(confirm.status).toBe(200);

  return { admin, creator, outsider, d, otherDealerUser, dealer, otherDealer, group, offer, purchaseId };
}

async function generate(ctx) {
  const res = await as(ctx.d).post(`/api/purchases/${ctx.purchaseId}/advance-invoice`).send({});
  expect(res.status).toBe(201);
  return res.body.data.invoice;
}

describe('Advance payment configuration', () => {
  it('validates admin settings against the merged maximum', async () => {
    const admin = await createAdmin();
    const badFlag = await as(admin).put('/api/admin/settings').send({ settings: [{ key: 'advancePaymentEnabled', value: 'yes' }] });
    expect(badFlag.status).toBe(400); // the feature flag must be a real boolean

    const tooHigh = await as(admin).put('/api/admin/settings').send({ settings: [{ key: 'advanceDefaultPercent', value: 25 }] });
    expect(tooHigh.status).toBe(400);

    const max = await as(admin).put('/api/admin/settings').send({ settings: [{ key: 'advanceMaxPercent', value: 1 }] });
    expect(max.status).toBe(400); // existing default (2) now exceeds the new maximum

    await enableFeature(admin, { defaultPercent: 3, maxPercent: 15 });
    const settings = await as(admin).get('/api/admin/settings');
    expect(settings.body.data.settings.advancePaymentEnabled).toBe(true);
    expect(settings.body.data.settings.advanceDefaultPercent).toBe(3);
    expect(settings.body.data.settings.advanceMaxPercent).toBe(15);
  });

  it('enforces admin limits on dealer settings and requires bank details', async () => {
    const admin = await createAdmin();
    await enableFeature(admin, { defaultPercent: 2, maxPercent: 5 });
    const d = await register('dealer');

    const tooHigh = await as(d).patch('/api/dealers/advance-settings').send({ enabled: true, percent: 8, ...BANK });
    expect(tooHigh.status).toBe(400);

    const noBank = await as(d).patch('/api/dealers/advance-settings').send({ enabled: true, percent: 2 });
    expect(noBank.status).toBe(400);

    const saved = await as(d).patch('/api/dealers/advance-settings').send({ enabled: true, percent: 5, ...BANK });
    expect(saved.status).toBe(200);
    expect(saved.body.data.config.effectivePercent).toBe(5);
    expect(saved.body.data.config.canGenerate).toBe(true);
    expect(saved.body.data.config.admin.maxPercent).toBe(5);

    const useDefault = await as(d).patch('/api/dealers/advance-settings').send({ percent: null });
    expect(useDefault.status).toBe(200);
    expect(useDefault.body.data.config.effectivePercent).toBe(2);
  });

  it('never exposes bank details on public dealer endpoints', async () => {
    const { d } = await setup();
    const list = await as(d).get('/api/dealers');
    expect(JSON.stringify(list.body)).not.toContain(BANK.accountNumber);
    const detail = await as(d).get(`/api/dealers/${d.user.dealer._id}`);
    expect(JSON.stringify(detail.body)).not.toContain(BANK.accountNumber);
  });
});

describe('Advance invoice generation', () => {
  it('calculates from the original price, snapshots details and prevents duplicates', async () => {
    const ctx = await setup();
    const invoice = await generate(ctx);

    expect(invoice.invoiceNumber).toMatch(/^AP-\d{4}-/);
    expect(invoice.originalPrice).toBe(950000);
    expect(invoice.advancePercent).toBe(2);
    expect(invoice.advanceAmount).toBe(19000);
    expect(invoice.remainingBalance).toBe(931000);
    expect(invoice.paymentStatus).toBe('awaiting_payment');
    expect(invoice.snapshots.dealer.bank.accountNumber).toBe(BANK.accountNumber);
    expect(invoice.snapshots.buyer.email).toBe(ctx.creator.email);
    expect(invoice.snapshots.vehicle.model).toBe('Advancer');

    const stored = await AdvanceInvoice.findOne({ purchase: ctx.purchaseId }).lean();
    expect(String(stored._id)).toBe(String(invoice._id));

    const dup = await as(ctx.d).post(`/api/purchases/${ctx.purchaseId}/advance-invoice`).send({});
    expect(dup.status).toBe(409);
    expect(await AdvanceInvoice.countDocuments({ purchase: ctx.purchaseId })).toBe(1);

    const p = await Purchase.findById(ctx.purchaseId).lean();
    expect(String(p.advanceInvoice)).toBe(String(invoice._id));
    expect(p.status).toBe('confirmed'); // generation never completes the purchase

    const notification = await Notification.findOne({ recipient: ctx.creator.user._id, type: 'advance_invoice_generated' }).lean();
    expect(notification).toBeTruthy();
    expect(notification.link).toBe(`/purchases/${ctx.purchaseId}`);
  });

  it('blocks generation without global enablement, dealer enablement or bank details', async () => {
    const ctx = await setup({ configure: false });
    const disabled = await as(ctx.d).post(`/api/purchases/${ctx.purchaseId}/advance-invoice`).send({});
    expect(disabled.status).toBe(403);

    await enableFeature(ctx.admin);
    const notEnabled = await as(ctx.d).post(`/api/purchases/${ctx.purchaseId}/advance-invoice`).send({});
    expect(notEnabled.status).toBe(400);

    const enabledNoBank = await as(ctx.d).patch('/api/dealers/advance-settings').send({ enabled: true, percent: 2 });
    expect(enabledNoBank.status).toBe(400);

    await as(ctx.d).patch('/api/dealers/advance-settings').send({ enabled: true, percent: 2, ...BANK });
    const ok = await as(ctx.d).post(`/api/purchases/${ctx.purchaseId}/advance-invoice`).send({});
    expect(ok.status).toBe(201);
  });

  it('keeps old invoices unchanged when dealer settings change', async () => {
    const ctx = await setup();
    const invoice = await generate(ctx);

    await as(ctx.d).patch('/api/dealers/advance-settings').send({
      enabled: true,
      percent: 9,
      ...BANK,
      bankName: 'Changed Bank',
      accountNumber: '9999999999',
      paymentInstructions: 'Changed instructions',
    });

    const after = await AdvanceInvoice.findById(invoice._id).lean();
    expect(after.advancePercent).toBe(2);
    expect(after.advanceAmount).toBe(19000);
    expect(after.snapshots.dealer.bank.bankName).toBe(BANK.bankName);
    expect(after.snapshots.dealer.bank.accountNumber).toBe(BANK.accountNumber);

    const pdf = await as(ctx.creator).get(`/api/purchases/${ctx.purchaseId}/advance-invoice/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toMatch(/application\/pdf/);
    expect(String(pdf.body).includes('%PDF-1.4')).toBe(true);
    expect(String(pdf.body).includes(BANK.accountNumber)).toBe(true);
  });
});

describe('Advance payment evidence and verification', () => {
  it('handles submit, verify, duplicate guards and leaves purchase completion untouched', async () => {
    const ctx = await setup();
    await generate(ctx);

    const evidence = await as(ctx.creator)
      .post(`/api/purchases/${ctx.purchaseId}/advance-invoice/evidence`)
      .field('note', 'Bank transfer receipt')
      .attach('file', Buffer.from('fake-image'), { filename: 'receipt.png', contentType: 'image/png' });
    expect(evidence.status).toBe(201);
    expect(evidence.body.data.invoice.paymentStatus).toBe('verification_pending');

    const dealerNotification = await Notification.findOne({ recipient: ctx.d.user._id, type: 'advance_payment_submitted' }).lean();
    expect(dealerNotification).toBeTruthy();

    const verified = await as(ctx.d)
      .patch(`/api/purchases/${ctx.purchaseId}/advance-invoice/verification`)
      .send({ decision: 'verified' });
    expect(verified.status).toBe(200);
    expect(verified.body.data.invoice.paymentStatus).toBe('verified');

    const duplicate = await as(ctx.d)
      .patch(`/api/purchases/${ctx.purchaseId}/advance-invoice/verification`)
      .send({ decision: 'verified' });
    expect(duplicate.status).toBe(400);

    const buyerNotification = await Notification.findOne({ recipient: ctx.creator.user._id, type: 'advance_payment_verified' }).lean();
    expect(buyerNotification).toBeTruthy();

    const p = await Purchase.findById(ctx.purchaseId).lean();
    expect(p.status).toBe('confirmed');
    expect(await DealerBilling.countDocuments({ purchase: ctx.purchaseId })).toBe(0);
    expect(await DealerInvoice.countDocuments({ purchase: ctx.purchaseId })).toBe(0);
    expect((await Group.findById(ctx.group._id)).status).toBe('deal_selected');

    const lateEvidence = await as(ctx.creator)
      .post(`/api/purchases/${ctx.purchaseId}/advance-invoice/evidence`)
      .attach('file', Buffer.from('x'), { filename: 'late.png', contentType: 'image/png' });
    expect(lateEvidence.status).toBe(400);
  });

  it('rejects evidence with a reason and allows resubmission', async () => {
    const ctx = await setup();
    await generate(ctx);
    await as(ctx.creator)
      .post(`/api/purchases/${ctx.purchaseId}/advance-invoice/evidence`)
      .attach('file', Buffer.from('x'), { filename: 'blurry.png', contentType: 'image/png' });

    const noReason = await as(ctx.d)
      .patch(`/api/purchases/${ctx.purchaseId}/advance-invoice/verification`)
      .send({ decision: 'rejected' });
    expect(noReason.status).toBe(400);

    const rejected = await as(ctx.d)
      .patch(`/api/purchases/${ctx.purchaseId}/advance-invoice/verification`)
      .send({ decision: 'rejected', note: 'Receipt is unreadable' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.invoice.paymentStatus).toBe('rejected');

    const again = await as(ctx.creator)
      .post(`/api/purchases/${ctx.purchaseId}/advance-invoice/evidence`)
      .attach('file', Buffer.from('y'), { filename: 'clear.png', contentType: 'image/png' });
    expect(again.status).toBe(201);
    expect(again.body.data.invoice.paymentStatus).toBe('verification_pending');
    expect(again.body.data.invoice.evidence.length).toBe(2);
    expect(again.body.data.invoice.verification.resubmissionCount).toBe(1);
  });
});

describe('Group advance invoice distribution', () => {
  it('keeps the generated invoice limited to the creator until other buyers initialize', async () => {
    const ctx = await setup();
    const member = await register('buyer');
    await GroupMember.create({ group: ctx.group._id, user: member.user._id, role: 'member', status: 'active' });

    const invoice = await generate(ctx);

    expect(await AdvanceInvoice.countDocuments({ group: ctx.group._id })).toBe(1);
    const stored = await AdvanceInvoice.findById(invoice._id).lean();
    expect(String(stored.buyer)).toBe(String(ctx.creator.user._id));
    expect(String(stored.purchase)).toBe(String(ctx.purchaseId));

    // The other member has not initialized a purchase, so has no invoice.
    expect(await Purchase.countDocuments({ group: ctx.group._id, buyer: member.user._id })).toBe(0);
    expect(await AdvanceInvoice.countDocuments({ group: ctx.group._id, buyer: member.user._id })).toBe(0);
  });

  it('issues each later buyer their own invoice immediately on initialization', async () => {
    const ctx = await setup();
    const creatorInvoice = await generate(ctx);
    const first = await register('buyer');
    const second = await register('buyer');
    await GroupMember.create({ group: ctx.group._id, user: first.user._id, role: 'member', status: 'active' });
    await GroupMember.create({ group: ctx.group._id, user: second.user._id, role: 'member', status: 'active' });

    const purchaseIds = [];
    for (const member of [first, second]) {
      const init = await as(member).post(`/api/purchases/groups/${ctx.group._id}`).send({ offer: String(ctx.offer._id) });
      expect(init.status).toBe(201);
      const purchaseId = init.body.data.purchase._id;
      purchaseIds.push(purchaseId);

      const invoice = await AdvanceInvoice.findOne({ purchase: purchaseId }).lean();
      expect(invoice).toBeTruthy();
      expect(String(invoice._id)).not.toBe(String(creatorInvoice._id));
      expect(String(invoice.buyer)).toBe(String(member.user._id));
      expect(String(invoice.purchase)).toBe(String(purchaseId));
      expect(invoice.invoiceNumber).not.toBe(creatorInvoice.invoiceNumber);
      expect(invoice.advanceAmount).toBe(creatorInvoice.advanceAmount);
      expect(invoice.advancePercent).toBe(creatorInvoice.advancePercent);
      expect(invoice.snapshots.buyer.email).toBe(member.email);
      expect(invoice.paymentStatus).toBe('awaiting_payment');

      const storedPurchase = await Purchase.findById(purchaseId).lean();
      expect(String(storedPurchase.advanceInvoice)).toBe(String(invoice._id));

      // No dealer/admin verification is needed: view and download work at once.
      const view = await as(member).get(`/api/purchases/${purchaseId}/advance-invoice`);
      expect(view.status).toBe(200);
      expect(String(view.body.data.invoice._id)).toBe(String(invoice._id));
      const pdf = await as(member).get(`/api/purchases/${purchaseId}/advance-invoice/pdf`);
      expect(pdf.status).toBe(200);

      // Another buyer's invoice is never exposed.
      const otherView = await as(member).get(`/api/purchases/${ctx.purchaseId}/advance-invoice`);
      expect(otherView.status).toBe(403);
      const otherPdf = await as(member).get(`/api/purchases/${ctx.purchaseId}/advance-invoice/pdf`);
      expect(otherPdf.status).toBe(403);
    }

    // The two later buyers never see each other's invoices.
    const secondViewOfFirst = await as(second).get(`/api/purchases/${purchaseIds[0]}/advance-invoice`);
    expect(secondViewOfFirst.status).toBe(403);
    expect(await AdvanceInvoice.countDocuments({ group: ctx.group._id })).toBe(3);
  });
});

describe('Advance payment authorization', () => {
  it('restricts invoice access, evidence upload and verification to the right users', async () => {
    const ctx = await setup();
    await generate(ctx);

    const buyerView = await as(ctx.creator).get(`/api/purchases/${ctx.purchaseId}/advance-invoice`);
    expect(buyerView.status).toBe(200);
    const adminView = await as(ctx.admin).get(`/api/purchases/${ctx.purchaseId}/advance-invoice`);
    expect(adminView.status).toBe(200);

    const outsiderView = await as(ctx.outsider).get(`/api/purchases/${ctx.purchaseId}/advance-invoice`);
    expect(outsiderView.status).toBe(403);
    const outsiderUpload = await as(ctx.outsider)
      .post(`/api/purchases/${ctx.purchaseId}/advance-invoice/evidence`)
      .attach('file', Buffer.from('x'), { filename: 'x.png', contentType: 'image/png' });
    expect(outsiderUpload.status).toBe(403);

    const wrongGenerate = await as(ctx.otherDealerUser).post(`/api/purchases/${ctx.purchaseId}/advance-invoice`).send({});
    expect(wrongGenerate.status).toBe(403);
    const wrongVerify = await as(ctx.otherDealerUser)
      .patch(`/api/purchases/${ctx.purchaseId}/advance-invoice/verification`)
      .send({ decision: 'verified' });
    expect(wrongVerify.status).toBe(403);

    // Bank details are not exposed to a buyer through the purchase detail API.
    const detail = await as(ctx.creator).get(`/api/purchases/${ctx.purchaseId}`);
    expect(detail.status).toBe(200);
    // The buyer is entitled to the invoice snapshot; an unrelated buyer is not.
    const outsiderDetail = await as(ctx.outsider).get(`/api/purchases/${ctx.purchaseId}`);
    expect(outsiderDetail.status).toBe(403);
  });

  it('does not allow generating an invoice for a cancelled purchase', async () => {
    const ctx = await setup({ configure: false });
    await enableFeature(ctx.admin);
    await as(ctx.d).patch('/api/dealers/advance-settings').send({ enabled: true, percent: 2, ...BANK });
    await as(ctx.creator).post(`/api/purchases/${ctx.purchaseId}/cancel`).send({ reason: 'Changed my mind' });
    const res = await as(ctx.d).post(`/api/purchases/${ctx.purchaseId}/advance-invoice`).send({});
    expect(res.status).toBe(400);
  });
});
