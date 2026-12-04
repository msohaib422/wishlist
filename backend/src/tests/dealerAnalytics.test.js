const { request, app, register, createAdmin, as } = require('./helpers');
const Group = require('../models/Group');
const Purchase = require('../models/Purchase');
const DealerBilling = require('../models/DealerBilling');
const Review = require('../models/Review');
const Dealer = require('../models/Dealer');

let admin, buyer, dealer, vehicle, lockedGroup1, lockedGroup2;

beforeEach(async () => {
  admin = await createAdmin();
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Analytics Motors' });
  const v = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'Analytica',
    variant: 'GT',
    year: 2025,
    bodyType: 'SUV',
    fuelType: 'Hybrid',
    transmission: 'Automatic',
    exShowroomPrice: 3000000,
  });
  vehicle = v.body.data;

  buyer = await register('buyer');
  const g1 = await as(buyer).post('/api/groups').send({
    vehicle: vehicle._id,
    title: 'Analytics group one',
    targetSize: 5,
    joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    city: 'Lahore',
    state: 'Punjab',
  });
  lockedGroup1 = await Group.findByIdAndUpdate(
    g1.body.data.group._id,
    { status: 'locked', lockedAt: new Date(), quoteDeadline: new Date(Date.now() + 2 * 86400000) },
    { new: true }
  );

  const g2 = await as(buyer).post('/api/groups').send({
    vehicle: vehicle._id,
    title: 'Analytics group two',
    targetSize: 5,
    joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    city: 'Karachi',
    state: 'Sindh',
  });
  lockedGroup2 = await Group.findByIdAndUpdate(
    g2.body.data.group._id,
    { status: 'locked', lockedAt: new Date(), quoteDeadline: new Date(Date.now() + 2 * 86400000) },
    { new: true }
  );

  dealer = await register('dealer');
  await as(admin).patch(`/api/admin/dealers/${dealer.user.dealer._id}/decision`).send({ decision: 'verified' });
});

describe('Dealer analytics endpoint (/api/dealers/analytics/me)', () => {
  it('enforces authentication and dealer role', async () => {
    const unauth = await request(app).get('/api/dealers/analytics/me');
    expect(unauth.status).toBe(401);

    const asBuyer = await as(buyer).get('/api/dealers/analytics/me');
    expect(asBuyer.status).toBe(403);
  });

  it('computes quotations, revisions, funnel, billing, ratings, timeline, and vehicle breakdown', async () => {
    const dealerId = dealer.user.dealer._id;
    // Submit an offer on lockedGroup1 and revise it once
    const offerRes = await as(dealer).post(`/api/offers/groups/${lockedGroup1._id}`).send({
      pricePerUnit: 3000000,
      discount: 150000,
      finalPrice: 2850000,
      deliveryDays: 14,
      validityDays: 10,
    });
    expect(offerRes.status).toBe(201);
    const offer = offerRes.body.data.offer;

    const revRes = await as(dealer).patch(`/api/offers/${offer._id}/revise`).send({
      pricePerUnit: 3000000,
      discount: 200000,
      finalPrice: 2800000,
      deliveryDays: 10,
      validityDays: 10,
      changeReason: 'Improved group discount',
    });
    expect(revRes.status).toBe(200);

    // Mark group1 as deal_selected with this offer
    await Group.findByIdAndUpdate(lockedGroup1._id, {
      status: 'deal_selected',
      selectedOffer: offer._id,
      selectedAt: new Date(),
    });
    await require('../models/DealerOffer').findByIdAndUpdate(offer._id, { status: 'selected', selectedAt: new Date() });

    // Create 1 verified purchase + 1 pending purchase + billing invoices + review
    const verifiedPurchase = await Purchase.create({
      group: lockedGroup1._id,
      offer: offer._id,
      dealer: dealerId,
      buyer: buyer.user._id,
      vehicle: vehicle._id,
      quantity: 2,
      unitPrice: 2800000,
      totalAmount: 5600000,
      status: 'verified',
      verifiedAt: new Date(),
    });
    const otherBuyer = await register('buyer');
    await Purchase.create({
      group: lockedGroup1._id,
      offer: offer._id,
      dealer: dealerId,
      buyer: otherBuyer.user._id,
      vehicle: vehicle._id,
      quantity: 1,
      unitPrice: 2800000,
      totalAmount: 2800000,
      status: 'pending_dealer_confirmation',
    });
    await Dealer.findByIdAndUpdate(dealerId, { totalVerifiedSales: 1, rating: { average: 4.5, count: 2 } });

    await DealerBilling.create({
      dealer: dealerId,
      purchase: verifiedPurchase._id,
      group: lockedGroup1._id,
      invoiceNumber: 'INV-2026-TST001',
      saleAmount: 5600000,
      feePercent: 1.5,
      successFee: 84000,
      status: 'pending',
    });

    await Review.create([
      {
        reviewer: buyer.user._id,
        targetType: 'dealer',
        dealer: dealerId,
        group: lockedGroup1._id,
        rating: 5,
        comment: 'Smooth group purchase experience',
        verifiedPurchase: true,
        status: 'approved',
      },
      {
        reviewer: otherBuyer.user._id,
        targetType: 'dealer',
        dealer: dealerId,
        group: lockedGroup1._id,
        rating: 4,
        comment: 'Good communication throughout',
        verifiedPurchase: false,
        status: 'approved',
      },
    ]);

    const res = await as(dealer).get('/api/dealers/analytics/me');
    expect(res.status).toBe(200);
    const a = res.body.data.analytics;

    expect(a.selectedDeals).toBe(1);
    expect(a.verifiedSales).toBe(1);
    expect(a.quotations.total).toBe(1);
    expect(a.quotations.revisions).toBe(1);
    expect(a.quotations.winRate).toBe(100);
    expect(a.quotations.averageFinalPrice).toBe(2800000);
    expect(a.quotations.averageDiscount).toBe(200000);
    expect(a.quotations.averageDeliveryDays).toBe(10);

    expect(a.sales.verifiedCount).toBe(1);
    expect(a.sales.totalUnitsSold).toBe(2);
    expect(a.sales.salesVolume).toBe(5600000);
    expect(a.sales.pipelineVolume).toBe(2800000);
    expect(a.sales.averageSaleValue).toBe(5600000);

    expect(a.billing.totalBilled).toBe(84000);
    expect(a.billing.totalPaid).toBe(0);
    expect(a.billing.outstanding).toBe(84000);
    expect(a.billing.pendingCount).toBe(1);

    expect(a.rating.average).toBe(4.5);
    expect(a.rating.count).toBe(2);
    expect(a.rating.verifiedCount).toBe(1);
    expect(a.rating.distribution.find((d) => d.stars === 5).count).toBe(1);

    // lockedGroup2 was not quoted on by this dealer yet
    expect(a.opportunities.openEligibleGroups).toBe(1);
    expect(a.opportunities.pendingPurchaseActions).toBe(1);

    expect(a.timeline.length).toBeGreaterThanOrEqual(1);
    expect(a.vehicleBreakdown.length).toBe(1);
    expect(a.vehicleBreakdown[0].name).toContain('Analytica');
    expect(a.vehicleBreakdown[0].winRate).toBe(100);
    expect(a.recentQuotations.length).toBe(1);
  });

  it('supports date-range filtering, day/month granularity, and handles invalid dates safely', async () => {
    await as(dealer).post(`/api/offers/groups/${lockedGroup1._id}`).send({
      pricePerUnit: 3000000,
      discount: 100000,
      finalPrice: 2900000,
      deliveryDays: 12,
      validityDays: 7,
    });

    const today = new Date().toISOString().slice(0, 10);
    const sameDay = await as(dealer).get(`/api/dealers/analytics/me?from=${today}&to=${today}&granularity=day`);
    expect(sameDay.status).toBe(200);
    expect(sameDay.body.data.analytics.quotations.total).toBe(1);
    expect(sameDay.body.data.analytics.filters.granularity).toBe('day');
    expect(sameDay.body.data.analytics.timeline[0].period).toBe(today);

    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const future = await as(dealer).get(`/api/dealers/analytics/me?from=${tomorrow}`);
    expect(future.status).toBe(200);
    expect(future.body.data.analytics.quotations.total).toBe(0);
    expect(future.body.data.analytics.timeline).toEqual([]);

    const badDate = await as(dealer).get('/api/dealers/analytics/me?from=not-a-date&to=invalid');
    expect(badDate.status).toBe(200);
    expect(badDate.body.data.analytics.quotations.total).toBe(1);
  });
});
