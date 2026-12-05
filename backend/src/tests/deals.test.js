const { request, app, register, createAdmin, as } = require('./helpers');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const GroupMessage = require('../models/GroupMessage');
const DealerOffer = require('../models/DealerOffer');
const Purchase = require('../models/Purchase');

let admin, vehicle, buyer1, buyer2, dealer, otherDealer;
let dealGroup1, dealGroup2, offer1, offer2;

beforeEach(async () => {
  admin = await createAdmin();
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Deal Motors' });
  const v = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'Dealster',
    variant: 'Pro',
    year: 2025,
    bodyType: 'SUV',
    fuelType: 'Hybrid',
    transmission: 'Automatic',
    exShowroomPrice: 4000000,
  });
  vehicle = v.body.data;

  buyer1 = await register('buyer', { name: 'Ali Khan', city: 'Lahore', state: 'Punjab' });
  buyer2 = await register('buyer', { name: 'Sara Ahmed', city: 'Lahore', state: 'Punjab' });

  dealer = await register('dealer');
  await as(admin).patch(`/api/admin/dealers/${dealer.user.dealer._id}/decision`).send({ decision: 'verified' });

  otherDealer = await register('dealer', { businessName: 'Rival Motors' });
  await as(admin).patch(`/api/admin/dealers/${otherDealer.user.dealer._id}/decision`).send({ decision: 'verified' });

  const g1Res = await as(buyer1).post('/api/groups').send({
    vehicle: vehicle._id,
    title: 'Lahore Dealster Group',
    targetSize: 5,
    joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    city: 'Lahore',
    state: 'Punjab',
  });
  const g1Id = g1Res.body.data.group._id;
  await as(buyer2).post(`/api/groups/${g1Id}/join`);

  dealGroup1 = await Group.findByIdAndUpdate(
    g1Id,
    { status: 'locked', lockedAt: new Date(), quoteDeadline: new Date(Date.now() + 2 * 86400000) },
    { new: true }
  );

  const o1Res = await as(dealer).post(`/api/offers/groups/${g1Id}`).send({
    pricePerUnit: 4000000,
    discount: 200000,
    finalPrice: 3800000,
    onRoadPrice: 4100000,
    deliveryDays: 14,
    validityDays: 10,
    warranty: '3 years',
    message: 'Best fleet offer for Lahore buyers',
  });
  offer1 = o1Res.body.data.offer;

  await as(dealer).patch(`/api/offers/${offer1._id}/revise`).send({
    pricePerUnit: 4000000,
    discount: 250000,
    finalPrice: 3750000,
    onRoadPrice: 4050000,
    deliveryDays: 12,
    validityDays: 10,
    changeReason: 'Extra group discount',
  });

  await as(buyer1).post(`/api/groups/${g1Id}/select-deal`).send({ offer: offer1._id });
  dealGroup1 = await Group.findById(g1Id);

  const g2Res = await as(buyer1).post('/api/groups').send({
    vehicle: vehicle._id,
    title: 'Karachi Completed Deal',
    targetSize: 5,
    joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    city: 'Karachi',
    state: 'Sindh',
  });
  const g2Id = g2Res.body.data.group._id;
  dealGroup2 = await Group.findByIdAndUpdate(
    g2Id,
    { status: 'locked', lockedAt: new Date(), quoteDeadline: new Date(Date.now() + 2 * 86400000) },
    { new: true }
  );

  const o2Res = await as(dealer).post(`/api/offers/groups/${g2Id}`).send({
    pricePerUnit: 4000000,
    discount: 100000,
    finalPrice: 3900000,
    deliveryDays: 20,
    validityDays: 10,
  });
  offer2 = o2Res.body.data.offer;
  await Group.findByIdAndUpdate(g2Id, {
    status: 'completed',
    selectedOffer: offer2._id,
    selectedAt: new Date(Date.now() - 5 * 86400000),
    completedAt: new Date(),
    purchaseDeadline: new Date(Date.now() + 5 * 86400000),
  });
  await DealerOffer.findByIdAndUpdate(offer2._id, { status: 'selected', selectedAt: new Date(Date.now() - 5 * 86400000) });
});

describe('Dealer selected deals endpoints', () => {
  it('enforces authentication and verified dealer access', async () => {
    const unauth = await request(app).get('/api/offers/deals');
    expect(unauth.status).toBe(401);

    const asBuyer = await as(buyer1).get('/api/offers/deals');
    expect(asBuyer.status).toBe(403);

    const unverifiedDealer = await register('dealer', { businessName: 'Pending Autos' });
    const asUnverified = await as(unverifiedDealer).get('/api/offers/deals');
    expect(asUnverified.status).toBe(403);
  });

  it('lists won deals with populated offer, purchase stats, summary KPIs, filters, and pagination', async () => {
    // Initiate 1 purchase in dealGroup1 (pending_dealer_confirmation); buyer2 has not initiated yet
    const p1 = await as(buyer1).post(`/api/purchases/groups/${dealGroup1._id}`).send({ offer: offer1._id });
    expect(p1.status).toBe(201);

    // Create 1 verified purchase in dealGroup2
    await Purchase.create({
      group: dealGroup2._id,
      offer: offer2._id,
      dealer: dealer.user.dealer._id,
      buyer: buyer1.user._id,
      vehicle: vehicle._id,
      quantity: 1,
      unitPrice: 3900000,
      totalAmount: 3900000,
      status: 'verified',
      verifiedAt: new Date(),
    });

    const res = await as(dealer).get('/api/offers/deals');
    expect(res.status).toBe(200);
    const { items, summary, meta } = res.body.data;

    expect(items.length).toBe(2);
    expect(meta.total).toBe(2);
    expect(summary.totalDeals).toBe(2);
    expect(summary.activeDeals).toBe(1);
    expect(summary.completedDeals).toBe(1);
    expect(summary.needsActionDeals).toBe(1);
    expect(summary.pendingConfirmations).toBe(1);
    expect(summary.verifiedPurchases).toBe(1);
    expect(summary.verifiedRevenue).toBe(3900000);
    // group1 has 2 members * 3,750,000 + group2 has 1 member * 3,900,000 = 11,400,000
    expect(summary.totalContractValue).toBe(11400000);

    const g1Item = items.find((i) => String(i._id) === String(dealGroup1._id));
    expect(g1Item.selectedOffer.finalPrice).toBe(3750000);
    expect(g1Item.selectedOffer.revisionCount).toBe(1);
    expect(g1Item.memberCount).toBe(2);
    expect(g1Item.purchaseStats.pendingConfirmation).toBe(1);
    expect(g1Item.purchaseStats.notInitiated).toBe(1);
    expect(g1Item.purchaseStats.needsDealerAction).toBe(1);

    // Filter by status=needs_action
    const actionRes = await as(dealer).get('/api/offers/deals?status=needs_action');
    expect(actionRes.status).toBe(200);
    expect(actionRes.body.data.items.length).toBe(1);
    expect(String(actionRes.body.data.items[0]._id)).toBe(String(dealGroup1._id));

    // Search by city
    const searchRes = await as(dealer).get('/api/offers/deals?search=Karachi');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.items.length).toBe(1);
    expect(String(searchRes.body.data.items[0]._id)).toBe(String(dealGroup2._id));

    // Pagination
    const pagedRes = await as(dealer).get('/api/offers/deals?page=2&limit=1');
    expect(pagedRes.status).toBe(200);
    expect(pagedRes.body.data.items.length).toBe(1);
    expect(pagedRes.body.data.meta.totalPages).toBe(2);
    expect(pagedRes.body.data.meta.hasPrev).toBe(true);
  });

  it('returns detailed deal workspace and blocks unauthorized dealers', async () => {
    await as(buyer1).post(`/api/purchases/groups/${dealGroup1._id}`).send({ offer: offer1._id });
    await GroupMessage.create({
      group: dealGroup1._id,
      author: buyer1.user._id,
      authorName: 'Ali Khan',
      type: 'announcement',
      text: 'Please finalize bookings this week.',
    });

    const detailRes = await as(dealer).get(`/api/offers/deals/${dealGroup1._id}`);
    expect(detailRes.status).toBe(200);
    const { deal } = detailRes.body.data;

    expect(deal.group.title).toBe('Lahore Dealster Group');
    expect(deal.selectedOffer.finalPrice).toBe(3750000);
    expect(deal.revisions.length).toBe(2);
    expect(deal.purchases.length).toBe(1);
    expect(deal.purchases[0].buyer.name).toBe('Ali Khan');
    expect(deal.members.length).toBe(2);
    expect(deal.notInitiatedMembers.length).toBe(1);
    expect(deal.notInitiatedMembers[0].user.name).toBe('Sara Ahmed');
    expect(deal.messages.length).toBeGreaterThanOrEqual(1);

    // Other dealer cannot inspect this deal
    const forbidden = await as(otherDealer).get(`/api/offers/deals/${dealGroup1._id}`);
    expect(forbidden.status).toBe(403);
  });
});
