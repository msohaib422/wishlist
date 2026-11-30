/**
 * End-to-end purchase verification harness.
 *
 * Drives the REAL Express app over HTTP against an isolated in-memory MongoDB.
 * All purchases, evidence, verifications and invoices are created through the
 * application's own APIs. Direct model writes are used ONLY for group deadline
 * fixtures (to avoid waiting days for lifecycle windows) and for the admin user
 * fixture — never for purchase or invoice records.
 *
 * Run: node backend/scripts/e2e-purchases.js
 */
const { once } = require('events');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { MongoMemoryServer } = require('mongodb-memory-server');

const results = [];
let failures = 0;

function check(name, condition, detail = '') {
  const passed = Boolean(condition);
  if (!passed) failures += 1;
  results.push({ name, passed, detail });
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail && !passed ? ` — ${detail}` : ''}`);
}

async function main() {
  const mongod = await MongoMemoryServer.create();
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = mongod.getUri('wishlist_e2e');
  process.env.JWT_SECRET = 'e2e-test-secret';

  const app = require('../src/app');
  const connectDB = require('../src/config/db');
  await connectDB();
  const User = require('../src/models/User');
  const Group = require('../src/models/Group');
  const Dealer = require('../src/models/Dealer');
  const DealerOffer = require('../src/models/DealerOffer');
  const Purchase = require('../src/models/Purchase');
  const DealerInvoice = require('../src/models/DealerInvoice');
  const AuditLog = require('../src/models/AuditLog');

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function call(method, urlPath, { cookie, token, body, form } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(`${base}${urlPath}`, { method, headers, body: payload });
    const raw = await res.arrayBuffer();
    const text = Buffer.from(raw).toString('utf8');
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, cookie: res.headers.get('set-cookie'), buffer: Buffer.from(raw) };
  }

  let seq = 0;
  const next = () => `${Date.now()}${seq++}`;
  const sessionOf = (res) => res.cookie;

  async function register(role, name) {
    const email = `e2e-${role}-${next()}@test.local`;
    const payload = { name: `E2E TEST ${name}`, email, password: 'Test@1234', role, city: 'Karachi', state: 'Sindh' };
    if (role === 'dealer') {
      payload.businessName = `E2E TEST Motors ${name}`;
      payload.phone = '03001234567';
      payload.address = { line1: '1 Test Road', city: 'Karachi', state: 'Sindh', pincode: '74000' };
    }
    const res = await call('POST', '/auth/register', { body: payload });
    if (res.status !== 201) throw new Error(`register ${role} failed: ${res.status} ${JSON.stringify(res.data)}`);
    return { ...res.data.data, cookie: sessionOf(res), email };
  }

  const adminEmail = `e2e-admin-${next()}@test.local`;
  await User.create({ name: 'E2E TEST Admin', email: adminEmail, password: 'Admin@1234', role: 'admin', city: 'Karachi', state: 'Sindh' });
  const adminLogin = await call('POST', '/auth/login', { body: { email: adminEmail, password: 'Admin@1234' } });
  const adminCookie = sessionOf(adminLogin);
  check('Admin fixture can authenticate', adminLogin.status === 200, JSON.stringify(adminLogin.data).slice(0, 200));

  const buyers = [];
  for (let i = 0; i < 5; i += 1) buyers.push(await register('buyer', `Buyer${i + 1}`));
  const dealer = await register('dealer', 'Dealer');
  const otherDealer = await register('dealer', 'OtherDealer');
  const outsider = await register('buyer', 'Outsider');

  // Verify both dealerships through the admin decision API.
  for (const d of [dealer, otherDealer]) {
    const res = await call('PATCH', `/admin/dealers/${d.user.dealer._id}/decision`, { cookie: adminCookie, body: { decision: 'verified' } });
    check(`Dealer ${d.user.name} verified via admin API`, res.status === 200, JSON.stringify(res.data).slice(0, 200));
  }

  const mfr = await call('POST', '/catalog/manufacturers', { cookie: adminCookie, body: { name: `E2E TEST Motors ${next()}` } });
  const vehicleRes = await call('POST', '/catalog/vehicles', { cookie: adminCookie, body: {
    manufacturer: mfr.data.data._id, model: `E2E-${next()}`, variant: 'Base', year: 2024,
    bodyType: 'Sedan', fuelType: 'Petrol', transmission: 'Automatic', exShowroomPrice: 1400000,
  } });
  const vehicleId = vehicleRes.data.data._id;
  check('Manufacturer + vehicle created through catalog APIs', mfr.status === 201 && vehicleRes.status === 201);

  async function buildGroup(label, price, deliveryCharges, taxes) {
    const groupRes = await call('POST', '/groups', { cookie: buyers[0].cookie, body: {
      vehicle: vehicleId, title: `E2E TEST ${label} group ${next()}`, targetSize: 5,
      joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(), city: 'Karachi', state: 'Sindh',
    } });
    if (groupRes.status !== 201) throw new Error(`group create failed: ${JSON.stringify(groupRes.data)}`);
    const groupId = groupRes.data.data.group._id;
    for (let i = 1; i < 5; i += 1) {
      const joined = await call('POST', `/groups/${groupId}/join`, { cookie: buyers[i].cookie, body: {} });
      if (joined.status !== 200 && joined.status !== 201) throw new Error(`join failed: ${JSON.stringify(joined.data)}`);
    }
    // Fixture: expire the join window, then let the real lifecycle API lock it.
    await Group.findByIdAndUpdate(groupId, { joinDeadline: new Date(Date.now() - 1000) });
    await call('POST', '/admin/lifecycle', { cookie: adminCookie, body: {} });

    const offerRes = await call('POST', `/offers/groups/${groupId}`, { cookie: dealer.cookie, body: {
      pricePerUnit: price + 20000, discount: 20000, finalPrice: price,
      deliveryDays: 21, validityDays: 30, deliveryCharges, taxes,
      estimatedDeliveryTimeframe: '3–4 weeks', availability: 'factory_order',
      warranty: '2 years manufacturer', message: 'E2E TEST quotation — simulated transaction',
    } });
    if (offerRes.status !== 201) throw new Error(`offer failed: ${JSON.stringify(offerRes.data)}`);
    const offerId = offerRes.data.data.offer._id;
    check(`${label}: quotation inherits PKR`, offerRes.data.data.offer.currency === 'PKR', `got ${offerRes.data.data.offer.currency}`);

    // Fixture: close quote window, then use real lifecycle to open voting.
    await Group.findByIdAndUpdate(groupId, { quoteDeadline: new Date(Date.now() - 1000) });
    await call('POST', '/admin/lifecycle', { cookie: adminCookie, body: {} });
    for (const b of buyers) {
      const vote = await call('POST', `/votes/${groupId}`, { cookie: b.cookie, body: { offer: offerId } });
      if (vote.status !== 201) throw new Error(`vote failed: ${JSON.stringify(vote.data)}`);
    }
    // Fixture: close vote window, then use real lifecycle to select the deal.
    await Group.findByIdAndUpdate(groupId, { voteDeadline: new Date(Date.now() - 1000) });
    await call('POST', '/admin/lifecycle', { cookie: adminCookie, body: {} });
    const group = await Group.findById(groupId).lean();
    check(`${label}: group reached deal_selected via lifecycle APIs`, group.status === 'deal_selected' && String(group.selectedOffer) === String(offerId), `status=${group.status}`);
    return { groupId, offerId, price, deliveryCharges, taxes, expectedTotal: price + deliveryCharges + taxes };
  }

  const A = await buildGroup('A-Success', 1250000, 5000, 0);
  const B = await buildGroup('B-Rejected', 980000, 0, 24500);
  const C = await buildGroup('C-AwaitingDealer', 750000, 0, 0);
  const D = await buildGroup('D-AwaitingVerification', 1100000, 12000, 0);
  const E = await buildGroup('E-Cancelled', 650000, 0, 0);

  async function initiate(group, buyerIndex = 0) {
    const res = await call('POST', '/admin/purchases/initiate', { cookie: adminCookie, body: {
      groupId: group.groupId, offerId: group.offerId, buyerId: buyers[buyerIndex].user._id,
      note: 'E2E TEST initiation',
    } });
    return res;
  }
  async function confirm(id) {
    return call('PATCH', `/purchases/${id}/confirm`, { cookie: dealer.cookie, body: { note: 'E2E TEST confirmation' } });
  }
  function evidenceForm(files, docType, note, description) {
    const form = new FormData();
    files.forEach(([name, content, type]) => form.append('files', new Blob([content], { type }), name));
    form.append('documentType', docType);
    if (note) form.append('note', note);
    if (description) form.append('description', description);
    return form;
  }
  async function submitEvidence(id, form) {
    return call('POST', `/purchases/${id}/evidence/batch`, { cookie: buyers[0].cookie, form });
  }

  // ---------- Scenario A: successful purchase ----------
  const aInit = await initiate(A);
  check('A: admin initiated purchase via API', aInit.status === 201, JSON.stringify(aInit.data).slice(0, 250));
  const aId = aInit.data?.data?.purchase?._id;
  check('A: snapshots agreed PKR price', aInit.data?.data?.purchase?.quotationSnapshot?.currency === 'PKR' && aInit.data?.data?.purchase?.totalAmount === A.price, JSON.stringify(aInit.data?.data?.purchase?.agreedTerms));
  const aConfirm = await confirm(aId);
  check('A: dealer confirmed', aConfirm.status === 200 && aConfirm.data.data.purchase.status === 'confirmed');
  const aEvidence = await submitEvidence(aId, evidenceForm([
    ['payment-receipt.png', 'simulated payment receipt image', 'image/png'],
    ['sales-receipt.pdf', '%PDF-1.4 simulated sales receipt', 'application/pdf'],
  ], 'payment_receipt', 'E2E TEST receipt', 'Bank transfer + sales receipt'));
  check('A: two evidence documents submitted', aEvidence.status === 201 && aEvidence.data.data.purchase.evidence.length === 2, JSON.stringify(aEvidence.data).slice(0, 300));
  const aVerify = await call('PATCH', `/purchases/${aId}/verification`, { cookie: adminCookie, body: { status: 'verified', note: 'E2E TEST approved' } });
  check('A: administrator verified', aVerify.status === 200 && aVerify.data.data.purchase.status === 'verified', JSON.stringify(aVerify.data).slice(0, 250));
  const aInvoice = await call('GET', `/purchases/${aId}/invoice`, { cookie: adminCookie });
  check('A: dealer invoice auto-generated', aInvoice.status === 200 && Boolean(aInvoice.data.data.invoice.invoiceNumber));
  check('A: invoice currency PKR', aInvoice.data?.data?.invoice?.currency === 'PKR');
  check('A: invoice unit price matches quotation', aInvoice.data?.data?.invoice?.unitPrice === A.price, `got ${aInvoice.data?.data?.invoice?.unitPrice}`);
  check('A: invoice total includes declared delivery charge', aInvoice.data?.data?.invoice?.totalPayable === A.expectedTotal, `got ${aInvoice.data?.data?.invoice?.totalPayable}, expected ${A.expectedTotal}`);
  const aPdf = await call('GET', `/purchases/${aId}/invoice/pdf`, { cookie: adminCookie });
  check('A: invoice PDF downloads', aPdf.status === 200 && aPdf.buffer.slice(0, 8).toString().includes('%PDF-1.4'));
  fs.writeFileSync('/tmp/opencode/e2e-invoice-A.pdf', aPdf.buffer);
  const pdfText = execFileSync('pdftotext', ['/tmp/opencode/e2e-invoice-A.pdf', '-'], { encoding: 'utf8' });
  check('A: PDF shows Rs. formatted amount', pdfText.includes('Rs.') && pdfText.includes('1,255,000.00'), pdfText.slice(0, 400));

  // ---------- Scenario B: rejected evidence then resubmission ----------
  const bInit = await initiate(B);
  const bId = bInit.data?.data?.purchase?._id;
  await confirm(bId);
  await submitEvidence(bId, evidenceForm([['blurry.jpg', 'x', 'image/jpeg']], 'other', 'E2E TEST incomplete', 'Unreadable screenshot'));
  const bReject = await call('POST', `/purchases/${bId}/verification/reject`, { cookie: adminCookie, body: { reason: 'E2E TEST — document unreadable and missing amount' } });
  check('B: evidence rejected with reason and returned for resubmission', bReject.status === 200 && bReject.data.data.purchase.status === 'confirmed' && bReject.data.data.purchase.verification.decision === 'rejected', JSON.stringify(bReject.data).slice(0, 250));
  const bAfterRejectInvoice = await DealerInvoice.countDocuments({ purchase: bId });
  check('B: rejection generated no invoice', bAfterRejectInvoice === 0);

  const bResubmit = await submitEvidence(bId, evidenceForm([
    ['bank-proof.png', 'clear proof', 'image/png'],
    ['agreement.pdf', '%PDF-1.4 agreement', 'application/pdf'],
  ], 'bank_transfer', 'E2E TEST corrected', 'Legible transfer proof'));
  check('B: corrected evidence added without deleting prior document', bResubmit.status === 201 && bResubmit.data.data.purchase.evidence.length === 3, `count=${bResubmit.data?.data?.purchase?.evidence?.length}`);
  const bReview = await call('PATCH', `/purchases/${bId}/verification`, { cookie: adminCookie, body: { status: 'under_verification', note: 'E2E TEST reviewing corrected proof' } });
  check('B: review started', bReview.status === 200 && bReview.data.data.purchase.status === 'under_verification');
  const bVerify = await call('PATCH', `/purchases/${bId}/verification`, { cookie: adminCookie, body: { status: 'verified', note: 'E2E TEST approved after correction' } });
  check('B: verified after resubmission', bVerify.status === 200 && bVerify.data.data.purchase.status === 'verified');
  const bDetail = await call('GET', `/purchases/${bId}`, { cookie: adminCookie });
  check('B: rejection history preserved', bDetail.data.data.purchase.verificationHistory.some((e) => e.action === 'evidence_rejected') && bDetail.data.data.purchase.verification.resubmissionCount >= 1);
  check('B: original evidence retained', bDetail.data.data.purchase.evidence.length === 3);
  const bInvoice = await call('GET', `/purchases/${bId}/invoice`, { cookie: adminCookie });
  check('B: taxes applied only when configured', bInvoice.data.data.invoice.taxes === B.taxes && bInvoice.data.data.invoice.totalPayable === B.expectedTotal, JSON.stringify(bInvoice.data.data.invoice));

  // ---------- Scenario C: awaiting dealer confirmation ----------
  const cInit = await initiate(C);
  const cId = cInit.data?.data?.purchase?._id;
  const cQueue = await call('GET', '/admin/purchases?status=pending_dealer_confirmation&limit=50', { cookie: adminCookie });
  check('C: appears under awaiting-dealer filter', cQueue.data.data.some((p) => p._id === cId));
  check('C: status is pending_dealer_confirmation', cInit.data.data.purchase.status === 'pending_dealer_confirmation');

  // ---------- Scenario D: evidence awaiting verification ----------
  const dInit = await initiate(D);
  const dId = dInit.data?.data?.purchase?._id;
  await confirm(dId);
  await submitEvidence(dId, evidenceForm([['delivery-note.png', 'note', 'image/png']], 'delivery_document', 'E2E TEST delivery note'));
  const dQueue = await call('GET', '/admin/purchases?status=evidence_submitted&limit=50', { cookie: adminCookie });
  check('D: appears in verification queue', dQueue.data.data.some((p) => p._id === dId));

  // ---------- Scenario E: cancelled purchase ----------
  const eInit = await initiate(E);
  const eId = eInit.data?.data?.purchase?._id;
  const eCancel = await call('POST', `/purchases/${eId}/cancel`, { cookie: buyers[0].cookie, body: { reason: 'E2E TEST buyer changed mind' } });
  check('E: buyer cancelled with reason', eCancel.status === 200 && eCancel.data.data.purchase.status === 'cancelled');
  const eInvoice = await call('GET', `/purchases/${eId}/invoice`, { cookie: adminCookie });
  check('E: no invoice for cancelled purchase', eInvoice.status === 404);
  const eDetail = await call('GET', `/purchases/${eId}`, { cookie: adminCookie });
  check('E: cancellation reason retained', eDetail.data.data.purchase.cancelReason === 'E2E TEST buyer changed mind');
  check('E: cancellation history preserved', eDetail.data.data.purchase.history.some((h) => h.action === 'purchase_cancelled'));

  // ---------- Financial accuracy ----------
  const overview = await call('GET', '/admin/purchases/overview', { cookie: adminCookie });
  const ov = overview.data.data.overview;
  check('Dashboard total counts all 5 purchases', ov.total === 5, JSON.stringify(ov));
  check('Dashboard verified count is 2', ov.verified === 2);
  check('Dashboard cancelled count is 1', ov.cancelled === 1);
  check('Dashboard verified value excludes cancelled', ov.totalVerifiedValue === A.expectedTotal + B.expectedTotal, `got ${ov.totalVerifiedValue}`);
  const invoiceCount = await DealerInvoice.countDocuments({});
  check('Exactly one invoice per verified purchase', invoiceCount === 2, `got ${invoiceCount}`);

  const retry = await call('PATCH', `/purchases/${aId}/verification`, { cookie: adminCookie, body: { status: 'verified', note: 'E2E TEST duplicate retry' } });
  check('Repeated verification rejected (no duplicate invoice)', retry.status === 400 && (await DealerInvoice.countDocuments({})) === 2);

  const changedOffer = await DealerOffer.findById(A.offerId);
  await DealerOffer.findByIdAndUpdate(A.offerId, { finalPrice: 1 });
  const aAfter = await call('GET', `/purchases/${aId}`, { cookie: adminCookie });
  check('Invoice terms survive later quotation revision', aAfter.data.data.purchase.quotationSnapshot.finalPrice === A.price && changedOffer.finalPrice === A.price);
  await DealerOffer.findByIdAndUpdate(A.offerId, { finalPrice: A.price });

  const adjustment = await call('POST', `/admin/purchases/${aId}/invoice/adjustment`, { cookie: adminCookie, body: { amount: 1000, reason: 'E2E TEST credit note' } });
  const aInvoiceAfter = await DealerInvoice.findOne({ purchase: aId }).lean();
  check('Credit note appended without changing issued amount', adjustment.status === 200 && aInvoiceAfter.adjustments.length === 1 && aInvoiceAfter.totalPayable === A.expectedTotal);

  // ---------- Search / sort / pagination ----------
  const search = await call('GET', `/admin/purchases?search=${encodeURIComponent('E2E TEST A-Success')}&limit=10`, { cookie: adminCookie });
  check('Search by group title works', search.status === 200 && search.data.data.some((p) => p._id === aId));
  const sorted = await call('GET', '/admin/purchases?sort=totalAmount&order=desc&limit=10', { cookie: adminCookie });
  const amounts = sorted.data.data.map((p) => p.totalAmount);
  check('Sort by price works', amounts.every((v, i) => i === 0 || amounts[i - 1] >= v), JSON.stringify(amounts));
  const paged = await call('GET', '/admin/purchases?page=1&limit=2', { cookie: adminCookie });
  check('Pagination returns correct page metadata', paged.status === 200 && paged.data.data.length === 2 && paged.data.meta.total === 5 && paged.data.meta.hasNext === true);
  const dateFiltered = await call('GET', `/admin/purchases?from=${new Date(Date.now() + 86400000).toISOString()}`, { cookie: adminCookie });
  check('Date range filter works', dateFiltered.data.meta.total === 0);

  // ---------- Role-based access ----------
  const dealerAdminList = await call('GET', '/admin/purchases', { cookie: dealer.cookie });
  check('Dealer cannot access admin purchase list', dealerAdminList.status === 403);
  const dealerVerify = await call('PATCH', `/purchases/${cId}/verification`, { cookie: dealer.cookie, body: { status: 'verified' } });
  check('Dealer cannot verify purchases', dealerVerify.status === 403);
  const buyerVerify = await call('PATCH', `/purchases/${cId}/verification`, { cookie: buyers[1].cookie, body: { status: 'verified' } });
  check('Buyer cannot verify purchases', buyerVerify.status === 403);
  const wrongDealerConfirm = await call('PATCH', `/purchases/${cId}/confirm`, { cookie: otherDealer.cookie, body: {} });
  check('Dealer cannot confirm another dealership purchase', wrongDealerConfirm.status === 403);
  const ownPurchase = await call('GET', `/purchases/${cId}`, { cookie: dealer.cookie });
  check('Dealer can view own purchase', ownPurchase.status === 200);
  const buyerView = await call('GET', `/purchases/${cId}`, { cookie: buyers[0].cookie });
  check('Buyer can view own purchase', buyerView.status === 200);
  const outsiderView = await call('GET', `/purchases/${cId}`, { cookie: outsider.cookie });
  check('Unrelated buyer cannot view purchase', outsiderView.status === 403);
  const anonView = await call('GET', `/purchases/${cId}`);
  check('Unauthenticated request rejected', anonView.status === 401);
  const dealerEvidence = await call('POST', `/purchases/${dId}/evidence/batch`, { cookie: dealer.cookie, form: evidenceForm([['dealer-proof.png', 'x', 'image/png']], 'sales_receipt', 'dealer submitted') });
  check('Dealer can submit evidence for own purchase', dealerEvidence.status === 201);

  // ---------- Admin cancellation audit ----------
  const adminCancel = await call('POST', `/purchases/${cId}/cancel`, { cookie: adminCookie, body: { reason: 'E2E TEST admin cancellation' } });
  const eAdminAudit = await AuditLog.countDocuments({ targetType: 'Purchase', targetId: String(cId), action: 'purchase.cancelled' });
  check('Admin cancellation writes audit record', adminCancel.status === 200 && eAdminAudit === 1);

  // ---------- Non-PKR quotation guard ----------
  const legacyGroup = await buildGroup('F-LegacyCurrency', 500000, 0, 0);
  await DealerOffer.findByIdAndUpdate(legacyGroup.offerId, { currency: 'USD' });
  const legacyInit = await initiate(legacyGroup);
  check('Non-PKR quotation is never relabelled as PKR', legacyInit.status === 400 && /PKR/i.test(JSON.stringify(legacyInit.data)), JSON.stringify(legacyInit.data).slice(0, 250));
  check('No purchase created for non-PKR quotation', (await Purchase.countDocuments({ group: legacyGroup.groupId })) === 0);

  console.log('\n--- SUMMARY ---');
  console.log(`Checks: ${results.length} | Passed: ${results.length - failures} | Failed: ${failures}`);
  const scenarioNames = ['A', 'B', 'C', 'D', 'E'].map((s) => results.filter((r) => r.name.startsWith(`${s}:`)));
  scenarioNames.forEach((rows, i) => console.log(`Scenario ${'ABCDE'[i]}: ${rows.every((r) => r.passed) ? 'PASS' : 'FAIL'} (${rows.filter((r) => r.passed).length}/${rows.length} checks)`));

  await new Promise((resolve) => server.close(resolve));
  await mongod.stop();
  process.exit(failures ? 1 : 0);
}

main().catch(async (err) => {
  console.error('E2E HARNESS ERROR', err);
  process.exit(1);
});
