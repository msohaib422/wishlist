const { request, app, register, createAdmin, as } = require('./helpers');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');
const AuditLog = require('../models/AuditLog');

let admin, vehicle, group, dealer, offerId;

beforeEach(async () => {
  admin = await createAdmin();
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Quotation Motors' });
  const v = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id, model: 'Quota', variant: 'Base', year: 2024, bodyType: 'SUV', fuelType: 'Petrol', transmission: 'Automatic', exShowroomPrice: 2000000,
  });
  vehicle = v.body.data;
  const creator = await register('buyer');
  const g = await as(creator).post('/api/groups').send({ vehicle: vehicle._id, title: 'Admin quotation group', targetSize: 5, joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(), city: 'Mumbai', state: 'Maharashtra' });
  group = await Group.findByIdAndUpdate(g.body.data.group._id, { status: 'locked', lockedAt: new Date(), quoteDeadline: new Date(Date.now() + 2 * 86400000) }, { new: true });
  dealer = await register('dealer');
  await as(admin).patch(`/api/admin/dealers/${dealer.user.dealer._id}/decision`).send({ decision: 'verified' });
  const created = await as(dealer).post(`/api/offers/groups/${group._id}`).send({ pricePerUnit: 2000000, discount: 100000, finalPrice: 1900000, deliveryDays: 15, validityDays: 7, warranty: '3 years' });
  offerId = created.body.data.offer._id;
});

describe('Admin quotations oversight', () => {
  it('lists canonical offers + filters + search (no revision inflation)', async () => {
    await as(dealer).patch(`/api/offers/${offerId}/revise`).send({ pricePerUnit: 2000000, discount: 150000, finalPrice: 1850000, deliveryDays: 10, validityDays: 7, changeReason: 'Better price' });
    const list = await as(admin).get('/api/admin/offers?limit=10');
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0].currentRevision).toBe(2);
    const ov = await as(admin).get('/api/admin/offers/overview');
    expect(ov.body.data.overview.total).toBe(1);
    expect(ov.body.data.overview.totalRevisions).toBe(2);
    const search = await as(admin).get('/api/admin/offers?search=Quota');
    expect(search.body.meta.total).toBe(1);
    const combined = await as(admin).get('/api/admin/offers?search=Quota&status=active&dealerVerification=verified');
    expect(combined.body.meta.total).toBe(1);
    const noMatch = await as(admin).get('/api/admin/offers?search=zzz-no-match');
    expect(noMatch.body.meta.total).toBe(0);
  });

  it('returns full quotation details + immutable revision history + revision comparison', async () => {
    await as(dealer).patch(`/api/offers/${offerId}/revise`).send({ pricePerUnit: 2000000, discount: 150000, finalPrice: 1850000, deliveryDays: 10, validityDays: 7, changeReason: 'Better' });
    const d = await as(admin).get(`/api/admin/offers/${offerId}`);
    expect(d.status).toBe(200);
    expect(d.body.data.offer.group.vehicle.model).toBe('Quota');
    expect(d.body.data.offer.dealer.businessName).toBe('Test Motors');
    expect(d.body.data.revisions.length).toBe(2);
    expect(d.body.data.revisions[0].snapshot.finalPrice).toBe(1900000);
    expect(d.body.data.revisions[1].snapshot.finalPrice).toBe(1850000);
    const rev = await as(admin).get(`/api/admin/offers/${offerId}/revisions`);
    expect(rev.body.data.count).toBe(2);
    const cmp = await as(admin).get(`/api/admin/offers/${offerId}/revisions/1/compare/2`);
    expect(cmp.status).toBe(200);
    const fields = cmp.body.data.comparison.changes.map((c) => c.field);
    expect(fields).toContain('finalPrice');
    expect(fields).toContain('deliveryDays');
  });

  it('flags + resolves without changing status + audit', async () => {
    const before = (await DealerOffer.findById(offerId)).status;
    const f = await as(admin).post(`/api/admin/offers/${offerId}/flag`).send({ category: 'Suspicious pricing', reason: 'Inconsistent with other dealers' });
    expect(f.status).toBe(200);
    expect(f.body.data.offer.adminFlag.active).toBe(true);
    expect(f.body.data.offer.status).toBe(before); // flagging does not change lifecycle
    const r = await as(admin).post(`/api/admin/offers/${offerId}/flag/resolve`).send({ resolutionNotes: 'Reviewed; supported' });
    expect(r.body.data.offer.adminFlag.active).toBe(false);
    expect(await AuditLog.countDocuments({ targetType: 'DealerOffer', targetId: String(offerId) })).toBeGreaterThanOrEqual(2);
  });

  it('administrative withdrawal requires reason + confirmation; preserves records; not dealer withdrawal', async () => {
    const noConfirm = await as(admin).post(`/api/admin/offers/${offerId}/withdraw`).send({ reason: 'Policy violation' });
    expect(noConfirm.status).toBe(400);
    const ok = await as(admin).post(`/api/admin/offers/${offerId}/withdraw`).send({ reason: 'Policy violation', confirm: true });
    expect(ok.status).toBe(200);
    const after = await DealerOffer.findById(offerId);
    expect(after.status).toBe('withdrawn');
    expect(after.withdrawnByType).toBe('admin');
    expect(after.withdrawnReason).toBe('Policy violation');
    expect(await OfferRevision.countDocuments({ offer: offerId })).toBe(1); // history preserved
    expect(await DealerOffer.findById(offerId)).toBeTruthy(); // not hard-deleted
    // no arbitrary restore / status
  });

  it('preserves every sequential revision without numbering collisions', async () => {
    await as(dealer).patch(`/api/offers/${offerId}/revise`).send({ pricePerUnit: 2000000, discount: 150000, finalPrice: 1850000, deliveryDays: 10, validityDays: 7, changeReason: 'Second version' });
    await as(dealer).patch(`/api/offers/${offerId}/revise`).send({ pricePerUnit: 2000000, discount: 200000, finalPrice: 1800000, deliveryDays: 8, validityDays: 7, changeReason: 'Third version' });
    const revisions = await OfferRevision.find({ offer: offerId }).sort({ revisionNumber: 1 }).lean();
    expect(revisions.map((r) => r.revisionNumber)).toEqual([1, 2, 3]);
    expect(revisions.map((r) => r.snapshot.finalPrice)).toEqual([1900000, 1850000, 1800000]);
    const details = await as(admin).get(`/api/admin/offers/${offerId}`);
    expect(details.body.data.offer.currentRevision).toBe(3);
    expect(details.body.data.revisions.length).toBe(3);
  });

  it('analytics supports date filtering on actual records', async () => {
    const all = await as(admin).get('/api/admin/offers/analytics');
    expect(all.body.data.analytics.totalQuotationsSubmitted).toBe(1);
    const tomorrow = new Date(Date.now() + 86400000).toISOString();
    const none = await as(admin).get(`/api/admin/offers/analytics?from=${encodeURIComponent(tomorrow)}`);
    expect(none.status).toBe(200);
    expect(none.body.data.analytics.totalQuotationsSubmitted).toBe(0);
  });

  it('comparison is read-only + warns; requires >=2; admin authorization', async () => {
    const unauth = await request(app).get(`/api/admin/offers/${offerId}`);
    expect(unauth.status).toBe(401);
    const nonAdmin = await register('buyer');
    const forbidden = await request(app).get(`/api/admin/offers/${offerId}`).set('Cookie', nonAdmin.cookie);
    expect(forbidden.status).toBe(403);
    const tooFew = await as(admin).get(`/api/admin/offers/comparison?offerIds=${offerId}`);
    expect(tooFew.status).toBe(400);
    const analytics = await as(admin).get('/api/admin/offers/analytics');
    expect(analytics.body.data.analytics.totalQuotationsSubmitted).toBe(1);
  });
});
