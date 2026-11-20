const { request, app, register, createAdmin, as } = require('./helpers');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');
const { expireOffers } = require('../services/offer.service');

let admin, vehicle, group, dealer;

beforeEach(async () => {
  admin = await createAdmin();
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Offer Motors' });
  const v = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'Offerra',
    variant: 'Base',
    year: 2024,
    bodyType: 'SUV',
    fuelType: 'Petrol',
    transmission: 'Automatic',
    exShowroomPrice: 2000000,
  });
  vehicle = v.body.data;
  const creator = await register('buyer');
  const g = await as(creator).post('/api/groups').send({
    vehicle: vehicle._id,
    title: 'Offer test group',
    targetSize: 5,
    joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    city: 'Mumbai',
    state: 'Maharashtra',
  });
  group = await Group.findByIdAndUpdate(g.body.data.group._id, {
    status: 'locked',
    lockedAt: new Date(),
    quoteDeadline: new Date(Date.now() + 2 * 86400000),
  }, { new: true });
  dealer = await register('dealer');
});

const offerPayload = (overrides = {}) => ({
  pricePerUnit: 2000000,
  discount: 100000,
  finalPrice: 1900000,
  onRoadPrice: 2150000,
  deliveryDays: 15,
  validityDays: 7,
  ...overrides,
});

describe('Dealer quotation engine', () => {
  it('blocks unverified dealers from submitting quotations', async () => {
    const res = await as(dealer).post(`/api/offers/groups/${group._id}`).send(offerPayload());
    expect(res.status).toBe(403);
  });

  it('allows a verified dealer to quote and writes an immutable initial revision', async () => {
    await as(admin).patch(`/api/admin/dealers/${dealer.user.dealer._id}/decision`).send({ decision: 'verified' });
    const res = await as(dealer).post(`/api/offers/groups/${group._id}`).send(offerPayload());
    expect(res.status).toBe(201);
    const offer = await DealerOffer.findById(res.body.data.offer._id);
    expect(offer.revisionCount).toBe(0);
    const revisions = await OfferRevision.find({ offer: offer._id });
    expect(revisions.length).toBe(1);
    expect(revisions[0].isInitial).toBe(true);
    expect(revisions[0].snapshot.finalPrice).toBe(1900000);
  });

  it('appends a revision without overwriting history', async () => {
    await as(admin).patch(`/api/admin/dealers/${dealer.user.dealer._id}/decision`).send({ decision: 'verified' });
    const created = await as(dealer).post(`/api/offers/groups/${group._id}`).send(offerPayload());
    const offerId = created.body.data.offer._id;
    const revised = await as(dealer).patch(`/api/offers/${offerId}/revise`).send(offerPayload({ finalPrice: 1850000, changeReason: 'Better price' }));
    expect(revised.status).toBe(200);
    expect(revised.body.data.offer.revisionCount).toBe(1);
    expect(revised.body.data.offer.finalPrice).toBe(1850000);
    const revisions = await OfferRevision.find({ offer: offerId }).sort({ revisionNumber: 1 });
    expect(revisions.length).toBe(2);
    expect(revisions[0].snapshot.finalPrice).toBe(1900000);
    expect(revisions[1].snapshot.finalPrice).toBe(1850000);
  });

  it('prevents a second offer by the same dealer', async () => {
    await as(admin).patch(`/api/admin/dealers/${dealer.user.dealer._id}/decision`).send({ decision: 'verified' });
    await as(dealer).post(`/api/offers/groups/${group._id}`).send(offerPayload());
    const again = await as(dealer).post(`/api/offers/groups/${group._id}`).send(offerPayload());
    expect(again.status).toBe(409);
  });

  it('expires stale offers and supports comparison', async () => {
    await as(admin).patch(`/api/admin/dealers/${dealer.user.dealer._id}/decision`).send({ decision: 'verified' });
    const created = await as(dealer).post(`/api/offers/groups/${group._id}`).send(offerPayload());
    const buyer = await register('buyer');
    const compare = await as(buyer).get(`/api/offers/compare/${group._id}`);
    expect(compare.status).toBe(200);
    expect(compare.body.data.summary.bestPrice).toBe(1900000);

    await DealerOffer.updateOne({ _id: created.body.data.offer._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await expireOffers();
    expect((await DealerOffer.findById(created.body.data.offer._id)).status).toBe('expired');
  });
});
