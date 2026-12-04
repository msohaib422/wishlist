const { register, createAdmin, as } = require('./helpers');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');

let admin, dealerA, dealerB, groupA, groupB;

beforeEach(async () => {
  admin = await createAdmin();
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Quotation Workspace Motors' });
  const makeVehicle = (model) => as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id, model, variant: 'Base', year: 2024,
    bodyType: 'SUV', fuelType: 'Petrol', transmission: 'Automatic', exShowroomPrice: 2000000,
  });
  const va = (await makeVehicle('Workspace Alpha')).body.data;
  const vb = (await makeVehicle('Workspace Beta')).body.data;
  const creator = await register('buyer');
  const makeGroup = async (vehicle, title) => {
    const res = await as(creator).post('/api/groups').send({
      vehicle: vehicle._id, title, targetSize: 5,
      joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(), city: 'Lahore', state: 'Punjab',
    });
    return Group.findByIdAndUpdate(res.body.data.group._id, {
      status: 'locked', lockedAt: new Date(), quoteDeadline: new Date(Date.now() + 2 * 86400000),
    }, { new: true });
  };
  groupA = await makeGroup(va, 'Workspace alpha buying group');
  groupB = await makeGroup(vb, 'Workspace beta buying group');
  dealerA = await register('dealer');
  dealerB = await register('dealer');
  await as(admin).patch(`/api/admin/dealers/${dealerA.user.dealer._id}/decision`).send({ decision: 'verified' });
  await as(admin).patch(`/api/admin/dealers/${dealerB.user.dealer._id}/decision`).send({ decision: 'verified' });
});

const payload = (finalPrice = 1800000, extra = {}) => ({
  pricePerUnit: 2000000, finalPrice, deliveryDays: 12, validityDays: 7, ...extra,
})

const submitA = (group, price, extra) => as(dealerA).post(`/api/offers/groups/${group._id}`).send(payload(price, extra));

describe('Dealer My Quotations workspace', () => {
  it('shows only own quotations with real metrics, search and sorting', async () => {
    await submitA(groupA, 1800000, { warranty: '3 years' });
    await submitA(groupB, 1950000);
    await as(dealerB).post(`/api/offers/groups/${groupA._id}`).send(payload(1700000));

    const mine = await as(dealerA).get('/api/offers/mine');
    expect(mine.status).toBe(200);
    expect(mine.body.data).toHaveLength(2);
    expect(mine.body.meta.summary).toMatchObject({ total: 2, active: 2, selected: 0, not_selected: 0, withdrawn: 0, expired: 0, withdrawnOrExpired: 0 });
    expect(mine.body.data[0].groupReference).toMatch(/^EG-/);
    expect(mine.body.data[0].reference).toMatch(/^Q-/);

    const search = await as(dealerA).get('/api/offers/mine').query({ search: 'Workspace Beta' });
    expect(search.body.data).toHaveLength(1);
    expect(String(search.body.data[0].group._id)).toBe(String(groupB._id));
    const brandSearch = await as(dealerA).get('/api/offers/mine').query({ search: 'Quotation Workspace Motors' });
    expect(brandSearch.body.data).toHaveLength(2);

    const high = await as(dealerA).get('/api/offers/mine').query({ sort: 'price_high' });
    expect(high.body.data[0].finalPrice).toBe(1950000);
    const low = await as(dealerA).get('/api/offers/mine').query({ sort: 'price_low' });
    expect(low.body.data[0].finalPrice).toBe(1800000);
  });

  it('blocks another dealer from reading a quotation and preserves revision history', async () => {
    const created = await submitA(groupA, 1800000);
    const offerId = created.body.data.offer._id;

    const other = await as(dealerB).get(`/api/offers/${offerId}`);
    expect(other.status).toBe(403);
    const own = await as(dealerA).get(`/api/offers/${offerId}`);
    expect(own.status).toBe(200);
    expect(own.body.data.revisions).toHaveLength(1);

    const revised = await as(dealerA).patch(`/api/offers/${offerId}/revise`).send({ ...payload(1700000), changeReason: 'Better price for the group' });
    expect(revised.status).toBe(200);
    expect(revised.body.data.offer.revisionCount).toBe(1);
    const history = await OfferRevision.find({ offer: offerId }).sort({ revisionNumber: 1 });
    expect(history.map((r) => r.revisionNumber)).toEqual([1, 2]);
    expect(history[0].snapshot.finalPrice).toBe(1800000);
    expect(history[1].snapshot.finalPrice).toBe(1700000);
    const detail = await as(dealerA).get(`/api/offers/${offerId}`);
    expect(detail.body.data.revisions).toHaveLength(2);
  });

  it('enforces withdrawal restrictions and updates metrics', async () => {
    const created = await submitA(groupA, 1800000);
    const offerId = created.body.data.offer._id;

    await DealerOffer.findByIdAndUpdate(offerId, { status: 'selected' });
    const selectedWithdraw = await as(dealerA).post(`/api/offers/${offerId}/withdraw`).send({ reason: 'Changed mind' });
    expect(selectedWithdraw.status).toBe(400);

    await DealerOffer.findByIdAndUpdate(offerId, { status: 'active' });
    await Group.findByIdAndUpdate(groupA._id, { status: 'cancelled' });
    const closedWithdraw = await as(dealerA).post(`/api/offers/${offerId}/withdraw`).send({ reason: 'Changed mind' });
    expect(closedWithdraw.status).toBe(400);

    await Group.findByIdAndUpdate(groupA._id, { status: 'locked' });
    const ok = await as(dealerA).post(`/api/offers/${offerId}/withdraw`).send({ reason: 'Stock unavailable' });
    expect(ok.status).toBe(200);
    const revoked = await DealerOffer.findById(offerId);
    expect(revoked.status).toBe('withdrawn');
    expect(revoked.withdrawnReason).toBe('Stock unavailable');
    expect(await OfferRevision.countDocuments({ offer: offerId })).toBe(1);

    const summary = (await as(dealerA).get('/api/offers/mine')).body.meta.summary;
    expect(summary.withdrawn).toBe(1);
    expect(summary.withdrawnOrExpired).toBe(1);
    const closed = await as(dealerA).get('/api/offers/mine').query({ status: 'closed' });
    expect(closed.body.data).toHaveLength(1);
  });
});
