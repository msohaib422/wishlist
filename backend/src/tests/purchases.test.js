const { register, createAdmin, as, uid } = require('./helpers');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const Dealer = require('../models/Dealer');
const DealerOffer = require('../models/DealerOffer');
const Purchase = require('../models/Purchase');
const DealerBilling = require('../models/DealerBilling');
const DealerInvoice = require('../models/DealerInvoice');

async function setup() {
  const admin = await createAdmin();
  const creator = await register('buyer');
  const d = await register('dealer');
  const dealer = await Dealer.findByIdAndUpdate(d.user.dealer._id, { verificationStatus: 'verified' }, { new: true });
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: `Purchase Motors ${uid()}` });
  const v = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'Purchaser',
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
    title: 'Purchase test group',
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
  return { admin, creator, d, dealer, group, offer };
}

describe('Purchase and revenue engine', () => {
  it('runs the full purchase lifecycle, billing and group completion', async () => {
    const { admin, creator, d, group, offer } = await setup();
    const init = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    expect(init.status).toBe(201);
    expect(init.body.data.purchase.status).toBe('pending_dealer_confirmation');
    const purchaseId = init.body.data.purchase._id;

    const dup = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    expect(dup.status).toBe(409);

    const confirm = await as(d).patch(`/api/purchases/${purchaseId}/confirm`).send({ note: 'Confirmed' });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.purchase.status).toBe('confirmed');

    const evidence = await as(creator)
      .post(`/api/purchases/${purchaseId}/evidence`)
      .field('note', 'Booking receipt')
      .attach('file', Buffer.from('fake-image'), { filename: 'receipt.png', contentType: 'image/png' });
    expect(evidence.status).toBe(201);
    expect(evidence.body.data.purchase.status).toBe('evidence_submitted');

    const verify = await as(admin).patch(`/api/purchases/${purchaseId}/verification`).send({ status: 'verified', note: 'Looks good' });
    expect(verify.status).toBe(200);
    expect(verify.body.data.purchase.status).toBe('verified');

    const bill = await DealerBilling.findOne({ purchase: purchaseId });
    expect(bill).toBeTruthy();
    expect(bill.saleAmount).toBe(950000);
    expect(bill.successFee).toBe(47500); // 5% default
    expect(bill.status).toBe('pending');

    const g = await Group.findById(group._id);
    expect(g.status).toBe('completed');
  });

  it('only allows the selected offer and blocks non-members', async () => {
    const { creator, group, offer } = await setup();
    const outsider = await register('buyer');
    const notMember = await as(outsider).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    expect(notMember.status).toBe(403);

    const otherDealerUser = await register('dealer');
    const otherDealer = await Dealer.findById(otherDealerUser.user.dealer._id);
    const otherOffer = await DealerOffer.create({
      group: group._id,
      dealer: otherDealer._id,
      pricePerUnit: 1000000,
      finalPrice: 900000,
      deliveryDays: 10,
      expiresAt: new Date(Date.now() + 86400000),
    });
    const wrongOffer = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(otherOffer._id) });
    expect(wrongOffer.status).toBe(400);
  });

  it('supports buyer cancellation before verification', async () => {
    const { creator, group, offer } = await setup();
    const init = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    const id = init.body.data.purchase._id;
    const cancelled = await as(creator).post(`/api/purchases/${id}/cancel`).send({ reason: 'Changed my mind' });
    expect(cancelled.status).toBe(200);
    expect((await Purchase.findById(id)).status).toBe('cancelled');
  });

  it('dealer billing is generated exactly once (idempotent)', async () => {
    const { admin, creator, d, group, offer } = await setup();
    const init = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    const id = init.body.data.purchase._id;
    await as(d).patch(`/api/purchases/${id}/confirm`).send({});
    await as(creator)
      .post(`/api/purchases/${id}/evidence`)
      .field('note', 'Receipt')
      .attach('file', Buffer.from('fake-image'), { filename: 'receipt.png', contentType: 'image/png' });
    const first = await as(admin).patch(`/api/purchases/${id}/verification`).send({ status: 'verified' });
    expect(first.status).toBe(200);
    const retry = await as(admin).patch(`/api/purchases/${id}/verification`).send({ status: 'verified' });
    expect(retry.status).toBe(400); // already verified — retry must not raise a second invoice
    expect(await DealerBilling.countDocuments({ purchase: id })).toBe(1);
    expect(await DealerInvoice.countDocuments({ purchase: id })).toBe(1);
  });
});

async function readyPurchase() {
  const ctx = await setup();
  const init = await as(ctx.creator).post(`/api/purchases/groups/${ctx.group._id}`).send({ offer: String(ctx.offer._id) });
  const id = init.body.data.purchase._id;
  await as(ctx.d).patch(`/api/purchases/${id}/confirm`).send({ note: 'Confirmed' });
  await as(ctx.creator)
    .post(`/api/purchases/${id}/evidence`)
    .field('note', 'Receipt')
    .attach('file', Buffer.from('fake-image'), { filename: 'receipt.png', contentType: 'image/png' });
  return { ...ctx, id };
}

describe('Purchase finance operations', () => {
  it('dashboard overview uses real records and total verified value', async () => {
    const { admin } = await setup();
    const empty = await as(admin).get('/api/admin/purchases/overview');
    expect(empty.status).toBe(200);
    expect(empty.body.data.overview.total).toBe(0);
    expect(empty.body.data.overview.totalVerifiedValue).toBe(0);

    const { id } = await readyPurchase();
    const partial = await as(admin).get('/api/admin/purchases/overview');
    expect(partial.body.data.overview.total).toBe(1);
    expect(partial.body.data.overview.evidence_submitted).toBe(1);

    await as(admin).patch(`/api/purchases/${id}/verification`).send({ status: 'verified', note: 'Approved' });
    const done = await as(admin).get('/api/admin/purchases/overview');
    expect(done.body.data.overview.verified).toBe(1);
    expect(done.body.data.overview.totalVerifiedValue).toBe(950000);
  });

  it('admin can initiate only from eligible selected quotations', async () => {
    const { admin, creator, group, offer } = await setup();
    const eligible = await as(admin).get('/api/admin/purchases/eligible');
    expect(eligible.status).toBe(200);
    expect(eligible.body.data.items.some((r) => String(r.offer) === String(offer._id) && String(r.buyer) === String(creator.user._id))).toBe(true);

    const created = await as(admin).post('/api/admin/purchases/initiate').send({
      groupId: String(group._id),
      offerId: String(offer._id),
      buyerId: String(creator.user._id),
      note: 'Admin initiated',
    });
    expect(created.status).toBe(201);
    expect(created.body.data.purchase.status).toBe('pending_dealer_confirmation');
    expect(created.body.data.purchase.quotationSnapshot.finalPrice).toBe(950000);
    expect(created.body.data.purchase.agreedTerms.totalAmount).toBe(950000);

    const duplicate = await as(admin).post('/api/admin/purchases/initiate').send({
      groupId: String(group._id),
      offerId: String(offer._id),
      buyerId: String(creator.user._id),
    });
    expect(duplicate.status).toBe(409);
  });

  it('dealer declines with a mandatory reason and records history', async () => {
    const ctx = await setup();
    const p = await as(ctx.creator).post(`/api/purchases/groups/${ctx.group._id}`).send({ offer: String(ctx.offer._id) });
    const id = p.body.data.purchase._id;
    const noReason = await as(ctx.d).post(`/api/purchases/${id}/decline`).send({ reason: '' });
    expect(noReason.status).toBe(400);
    const declined = await as(ctx.d).post(`/api/purchases/${id}/decline`).send({ reason: 'Vehicle no longer available' });
    expect(declined.status).toBe(200);
    expect(declined.body.data.purchase.status).toBe('cancelled');
    expect(declined.body.data.purchase.declineReason).toBe('Vehicle no longer available');
    expect(declined.body.data.purchase.history.some((e) => e.action === 'dealer_declined')).toBe(true);
    expect(await Purchase.countDocuments({ _id: id })).toBe(1); // not deleted
  });

  it('supports typed multi-document evidence, info requests and resubmission', async () => {
    const { admin, creator, d, id } = await readyPurchase();
    await as(admin).patch(`/api/purchases/${id}/verification`).send({ status: 'under_verification' });
    expect((await Purchase.findById(id)).status).toBe('under_verification');

    const request = await as(admin).post(`/api/purchases/${id}/verification/request-info`).send({ reason: 'Bank transfer proof is unreadable' });
    expect(request.status).toBe(200);
    expect(request.body.data.purchase.status).toBe('confirmed');
    expect(request.body.data.purchase.verification.resubmissionCount).toBe(1);

    const batch = await as(creator)
      .post(`/api/purchases/${id}/evidence/batch`)
      .field('documentType', 'bank_transfer')
      .field('description', 'Cleared transfer screenshot')
      .attach('files', Buffer.from('fake-pdf'), { filename: 'proof.pdf', contentType: 'application/pdf' })
      .attach('files', Buffer.from('fake-image'), { filename: 'agreement.png', contentType: 'image/png' });
    expect(batch.status).toBe(201);
    expect(batch.body.data.purchase.evidence.length).toBe(3); // original + 2 new; nothing deleted
    const types = batch.body.data.purchase.evidence.map((e) => e.documentType);
    expect(types).toContain('bank_transfer');

    const details = await as(creator).get(`/api/purchases/${id}`);
    expect(details.body.data.purchase.activity.some((e) => e.source === 'verification')).toBe(true);
    expect(details.body.data.purchase.activity.some((e) => e.action === 'evidence_submitted')).toBe(true);

    const rejected = await as(admin).post(`/api/purchases/${id}/verification/reject`).send({ reason: 'Documents do not match the sale' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.purchase.status).toBe('confirmed'); // returned for resubmission
    expect(rejected.body.data.purchase.verification.decision).toBe('rejected');
    expect(await Purchase.findById(id)).toBeTruthy();
    void d;
  });

  it('generates exactly one immutable dealer invoice with a downloadable PDF and credit note', async () => {
    const { admin, creator, d, id, offer } = await readyPurchase();
    // Pricing must snapshot the quotation version, not change with later revisions.
    await as(d).patch(`/api/offers/${offer._id}/revise`).send({ pricePerUnit: 1000000, finalPrice: 500000, deliveryDays: 5, validityDays: 7 });

    const verified = await as(admin).patch(`/api/purchases/${id}/verification`).send({ status: 'verified', note: 'All documents verified' });
    expect(verified.status).toBe(200);
    expect(verified.body.data.purchase.quotationSnapshot.finalPrice).toBe(950000);

    const invoice = await DealerInvoice.findOne({ purchase: id });
    expect(invoice).toBeTruthy();
    expect(invoice.unitPrice).toBe(950000);
    expect(invoice.totalPayable).toBe(950000);
    expect(invoice.verifiedBy).toBeTruthy();
    expect(invoice.adjustments.length).toBe(0);

    const view = await as(admin).get(`/api/purchases/${id}/invoice`);
    expect(view.status).toBe(200);
    expect(view.body.data.invoice.invoiceNumber).toBe(invoice.invoiceNumber);

    const pdf = await as(creator).get(`/api/purchases/${id}/invoice/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toMatch(/application\/pdf/);
    expect(String(pdf.body).includes('%PDF-1.4') || String(pdf.text).includes('%PDF-1.4')).toBe(true);

    // Other dealers cannot see this invoice.
    const outsider = await register('dealer');
    const forbidden = await as(outsider).get(`/api/purchases/${id}/invoice`);
    expect(forbidden.status).toBe(403);

    const adjustment = await as(admin).post(`/api/admin/purchases/${id}/invoice/adjustment`).send({ amount: 5000, reason: 'Post-issue price correction' });
    expect(adjustment.status).toBe(200);
    const after = await DealerInvoice.findById(invoice._id);
    expect(after.totalPayable).toBe(950000); // original amounts never change
    expect(after.adjustments[0].amount).toBe(5000);
  });

  it('rejects verification without evidence and unauthorized dealer actions', async () => {
    const { admin } = await setup();
    const buyerCtx = await setup();
    const p = await as(buyerCtx.creator).post(`/api/purchases/groups/${buyerCtx.group._id}`).send({ offer: String(buyerCtx.offer._id) });
    const id = p.body.data.purchase._id;
    const noEvidence = await as(admin).patch(`/api/purchases/${id}/verification`).send({ status: 'verified' });
    expect(noEvidence.status).toBe(400);

    const otherDealer = await register('dealer');
    const wrongConfirm = await as(otherDealer).patch(`/api/purchases/${id}/confirm`).send({});
    expect(wrongConfirm.status).toBe(403);
  });

  it('supports admin list search, status filters, sorting and pagination', async () => {
    const { admin } = await setup();
    await readyPurchase();
    const list = await as(admin).get('/api/admin/purchases?search=Purchase%20test&status=evidence_submitted&sort=totalAmount&order=desc&page=1&limit=10');
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0].group.title).toBe('Purchase test group');

    const wrong = await as(admin).get('/api/admin/purchases?status=verified');
    expect(wrong.body.meta.total).toBe(0);
  });
});

describe('PKR financial standard', () => {
  it('quotation, purchase and invoice all carry PKR with formatted amounts', async () => {
    const { admin, creator, d, id, offer } = await readyPurchase();
    const quotation = await DealerOffer.findById(offer._id).lean();
    expect(quotation.currency).toBe('PKR');

    const initiated = await Purchase.findById(id).lean();
    expect(initiated.quotationSnapshot.currency).toBe('PKR');
    expect(initiated.agreedTerms.currency).toBe('PKR');

    const verified = await as(admin).patch(`/api/purchases/${id}/verification`).send({ status: 'verified' });
    expect(verified.status).toBe(200);
    const invoice = await DealerInvoice.findOne({ purchase: id }).lean();
    expect(invoice.currency).toBe('PKR');
    expect(invoice.totalPayable).toBe(950000);

    const pdf = await as(creator).get(`/api/purchases/${id}/invoice/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toMatch(/application\/pdf/);
    expect(String(pdf.body).includes('%PDF-1.4')).toBe(true);
    void d;
  });

  it('never relabels a non-PKR quotation as a PKR purchase', async () => {
    const { creator, group, offer } = await setup();
    await DealerOffer.findByIdAndUpdate(offer._id, { currency: 'USD' });
    const res = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/PKR/i);
    expect(await Purchase.countDocuments({ group: group._id })).toBe(0);
  });

  it('rejected evidence returns for resubmission and creates no invoice', async () => {
    const { admin, creator, id } = await readyPurchase();
    const rejected = await as(admin).post(`/api/purchases/${id}/verification/reject`).send({ reason: 'Illegible document' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.purchase.status).toBe('confirmed');
    expect(await DealerInvoice.countDocuments({ purchase: id })).toBe(0);

    const corrected = await as(creator)
      .post(`/api/purchases/${id}/evidence/batch`)
      .field('documentType', 'bank_transfer')
      .attach('files', Buffer.from('corrected'), { filename: 'proof.pdf', contentType: 'application/pdf' });
    expect(corrected.status).toBe(201);
    expect(corrected.body.data.purchase.evidence.length).toBe(2); // old + new, nothing deleted
    const approve = await as(admin).patch(`/api/purchases/${id}/verification`).send({ status: 'verified' });
    expect(approve.status).toBe(200);
    expect(await DealerInvoice.countDocuments({ purchase: id })).toBe(1);
  });

  it('dashboard verified value uses issued invoice totals including charges', async () => {
    const { admin, creator, d, group, offer } = await setup();
    await DealerOffer.findByIdAndUpdate(offer._id, { deliveryCharges: 5000, taxes: 1000 });
    const init = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    const id = init.body.data.purchase._id;
    expect(init.body.data.purchase.quotationSnapshot.totalPayable).toBe(956000);
    await as(d).patch(`/api/purchases/${id}/confirm`).send({});
    await as(creator)
      .post(`/api/purchases/${id}/evidence`)
      .attach('file', Buffer.from('x'), { filename: 'r.png', contentType: 'image/png' });
    await as(admin).patch(`/api/purchases/${id}/verification`).send({ status: 'verified' });
    const ov = await as(admin).get('/api/admin/purchases/overview');
    expect(ov.body.data.overview.totalVerifiedValue).toBe(956000);
  });
});
