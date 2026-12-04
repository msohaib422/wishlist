const mongoose = require('mongoose');
const User = require('../models/User');
const Dealer = require('../models/Dealer');
const Vehicle = require('../models/Vehicle');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');
const Purchase = require('../models/Purchase');
const Report = require('../models/Report');
const Review = require('../models/Review');
const DealerBilling = require('../models/DealerBilling');
const { revenueStats } = require('./billing.service');
const { getSettings } = require('./settings.service');
const { expireOffers } = require('./offer.service');
const { round2 } = require('../utils/money');

const countBy = (model, field, match = {}) =>
  model.aggregate([{ $match: match }, { $group: { _id: `$${field}`, count: { $sum: 1 } } }]);

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDateBound(raw, endOfDay = false) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  if (endOfDay && DATE_ONLY_RE.test(s)) d.setUTCHours(23, 59, 59, 999);
  return d;
}

function parseAnalyticsQuery(query = {}) {
  const from = parseDateBound(query.from, false);
  const to = parseDateBound(query.to, true);
  let granularity = query.granularity === 'day' || query.granularity === 'month' ? query.granularity : 'auto';
  if (granularity === 'auto') {
    if (from && to) {
      const spanDays = (to.getTime() - from.getTime()) / 86400000;
      granularity = spanDays <= 45 ? 'day' : 'month';
    } else if (from && Date.now() - from.getTime() <= 45 * 86400000) {
      granularity = 'day';
    } else {
      granularity = 'month';
    }
  }
  return { from, to, granularity, hasDateFilter: Boolean(from || to) };
}

function buildDateFilter(field, from, to) {
  if (!from && !to) return {};
  const range = {};
  if (from) range.$gte = from;
  if (to) range.$lte = to;
  return { [field]: range };
}

function periodKey(dateValue, granularity) {
  if (!dateValue) return null;
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  if (granularity === 'day') {
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return `${y}-${m}`;
}

function formatPeriodLabel(key, granularity) {
  const parts = key.split('-').map(Number);
  if (granularity === 'day') {
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return d.toLocaleDateString('en-US', { day: '2-digit', month: 'short', timeZone: 'UTC' });
  }
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, 1));
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function vehicleLabel(v) {
  if (!v) return 'Unknown vehicle';
  const parts = [v.manufacturer?.name, v.model, v.variant].filter(Boolean);
  return parts.length ? parts.join(' ') : 'Unknown vehicle';
}

function emptyTimelineBucket(key, granularity) {
  return {
    period: key,
    label: formatPeriodLabel(key, granularity),
    quotations: 0,
    dealsWon: 0,
    purchasesInitiated: 0,
    verifiedSales: 0,
    salesVolume: 0,
    feesBilled: 0,
    feesPaid: 0,
  };
}

async function adminOverview() {
  const [usersByRole, dealersByStatus, groupsByStatus, purchasesByStatus, revenue, settings] = await Promise.all([
    countBy(User, 'role', { isActive: true }),
    countBy(Dealer, 'verificationStatus'),
    countBy(Group, 'status'),
    countBy(Purchase, 'status'),
    revenueStats(),
    getSettings(),
  ]);
  const [totalVehicles, openReports, pendingReviews, verifiedSales] = await Promise.all([
    Vehicle.countDocuments({}),
    Report.countDocuments({ status: { $in: ['open', 'investigating'] } }),
    Review.countDocuments({ status: 'pending' }),
    Purchase.countDocuments({ status: 'verified' }),
  ]);
  return {
    users: Object.fromEntries(usersByRole.map((r) => [r._id, r.count])),
    dealers: Object.fromEntries(dealersByStatus.map((r) => [r._id, r.count])),
    groups: Object.fromEntries(groupsByStatus.map((r) => [r._id, r.count])),
    purchases: Object.fromEntries(purchasesByStatus.map((r) => [r._id, r.count])),
    totals: {
      vehicles: totalVehicles,
      openReports,
      pendingReviews,
      verifiedSales,
      successFeePercent: settings.successFeePercent,
    },
    revenue,
  };
}

const avg = (nums, decimals = 0) => {
  if (!nums.length) return null;
  const val = nums.reduce((a, b) => a + b, 0) / nums.length;
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
};

function summarizeOffers(offers, selectedDeals, revisionsCount) {
  const offersMap = {};
  for (const o of offers) offersMap[o.status] = (offersMap[o.status] || 0) + 1;
  const currencies = [...new Set(offers.map((o) => o.currency || 'PKR'))];
  const singleCurrency = currencies.length === 1 ? currencies[0] : null;
  const pricedOffers = singleCurrency ? offers : [];
  return {
    offersMap,
    singleCurrency,
    quotations: {
      total: offers.length,
      revisions: revisionsCount,
      winRate: offers.length ? Math.round((selectedDeals / offers.length) * 1000) / 10 : 0,
      currency: singleCurrency,
      currencies,
      averageFinalPrice: avg(pricedOffers.map((o) => Number(o.finalPrice)).filter(Number.isFinite)),
      averageDiscount: avg(pricedOffers.map((o) => Number(o.discount || 0)).filter(Number.isFinite)),
      averageDeliveryDays: avg(offers.map((o) => Number(o.deliveryDays)).filter(Number.isFinite), 1),
      averageValidityDays: avg(offers.map((o) => Number(o.validityDays)).filter(Number.isFinite), 1),
    },
  };
}

function summarizePurchases(purchases, dealer, hasDateFilter) {
  const purchasesMap = {};
  let salesVolume = 0;
  let pipelineVolume = 0;
  let totalUnitsSold = 0;
  let pendingPurchaseActions = 0;
  for (const p of purchases) {
    purchasesMap[p.status] = (purchasesMap[p.status] || 0) + 1;
    if (p.status === 'verified') {
      salesVolume += Number(p.totalAmount || 0);
      totalUnitsSold += Number(p.quantity || 1);
    } else if (p.status !== 'cancelled') {
      pipelineVolume += Number(p.totalAmount || 0);
    }
    if (p.status === 'pending_dealer_confirmation' || p.status === 'confirmed') {
      pendingPurchaseActions += 1;
    }
  }
  const verifiedCount = purchasesMap.verified || 0;
  const activePurchases = purchases.length - (purchasesMap.cancelled || 0);
  return {
    purchasesMap,
    pendingPurchaseActions,
    verifiedSales: hasDateFilter ? verifiedCount : (dealer?.totalVerifiedSales ?? verifiedCount),
    sales: {
      totalPurchases: purchases.length,
      activePurchases,
      verifiedCount,
      totalUnitsSold,
      salesVolume: round2(salesVolume),
      pipelineVolume: round2(pipelineVolume),
      averageSaleValue: verifiedCount ? round2(salesVolume / verifiedCount) : 0,
    },
  };
}

function summarizeBilling(bills) {
  let totalBilled = 0;
  let totalPaid = 0;
  let outstanding = 0;
  let saleVolume = 0;
  let count = 0;
  let pendingCount = 0;
  let paidCount = 0;
  let cancelledCount = 0;
  for (const b of bills) {
    if (b.status === 'cancelled') {
      cancelledCount += 1;
      continue;
    }
    count += 1;
    const fee = Number(b.successFee || 0);
    totalBilled += fee;
    saleVolume += Number(b.saleAmount || 0);
    if (b.status === 'paid') {
      totalPaid += fee;
      paidCount += 1;
    } else if (b.status === 'pending') {
      outstanding += fee;
      pendingCount += 1;
    }
  }
  return {
    totalBilled: round2(totalBilled),
    totalPaid: round2(totalPaid),
    outstanding: round2(outstanding),
    saleVolume: round2(saleVolume),
    count,
    pendingCount,
    paidCount,
    cancelledCount,
  };
}

function summarizeRatings(approvedReviews, pendingCount, dealer, hasDateFilter) {
  const dist = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;
  let verifiedCount = 0;
  for (const r of approvedReviews) {
    const stars = Math.min(5, Math.max(1, Math.round(Number(r.rating || 0))));
    dist[stars] += 1;
    sum += Number(r.rating || 0);
    if (r.verifiedPurchase) verifiedCount += 1;
  }
  const filteredAvg = approvedReviews.length ? round2(sum / approvedReviews.length) : 0;
  return {
    average: hasDateFilter ? filteredAvg : dealer?.rating?.average || 0,
    count: hasDateFilter ? approvedReviews.length : dealer?.rating?.count || 0,
    verifiedCount,
    pendingCount,
    distribution: [5, 4, 3, 2, 1].map((stars) => ({
      stars,
      count: dist[stars],
      percent: approvedReviews.length ? Math.round((dist[stars] / approvedReviews.length) * 100) : 0,
    })),
  };
}

function buildDealerTimeline(offers, purchases, bills, granularity) {
  const timelineMap = new Map();
  const ensureBucket = (dateVal) => {
    const key = periodKey(dateVal, granularity);
    if (!key) return null;
    if (!timelineMap.has(key)) timelineMap.set(key, emptyTimelineBucket(key, granularity));
    return timelineMap.get(key);
  };
  for (const o of offers) {
    const bucket = ensureBucket(o.createdAt);
    if (!bucket) continue;
    bucket.quotations += 1;
    if (o.status === 'selected') bucket.dealsWon += 1;
  }
  for (const p of purchases) {
    const initBucket = ensureBucket(p.createdAt);
    if (initBucket && p.status !== 'cancelled') initBucket.purchasesInitiated += 1;
    if (p.status === 'verified') {
      const verBucket = ensureBucket(p.verifiedAt || p.createdAt);
      if (verBucket) {
        verBucket.verifiedSales += 1;
        verBucket.salesVolume += Number(p.totalAmount || 0);
      }
    }
  }
  for (const b of bills) {
    if (b.status === 'cancelled') continue;
    const bucket = ensureBucket(b.billedAt || b.createdAt);
    if (!bucket) continue;
    bucket.feesBilled += Number(b.successFee || 0);
    if (b.status === 'paid') bucket.feesPaid += Number(b.successFee || 0);
  }
  return [...timelineMap.values()].sort((a, b) => a.period.localeCompare(b.period));
}

function buildVehicleBreakdown(offers, purchases, singleCurrency) {
  const vehicleMap = new Map();
  const ensureVehicle = (v) => {
    if (!v?._id) return null;
    const id = String(v._id);
    if (!vehicleMap.has(id)) {
      vehicleMap.set(id, {
        vehicleId: id,
        name: vehicleLabel(v),
        quotesCount: 0,
        wonCount: 0,
        priceSum: 0,
        priceCount: 0,
        verifiedSalesCount: 0,
        salesVolume: 0,
      });
    }
    return vehicleMap.get(id);
  };
  for (const o of offers) {
    const row = ensureVehicle(o.group?.vehicle);
    if (!row) continue;
    row.quotesCount += 1;
    if (o.status === 'selected') row.wonCount += 1;
    if (singleCurrency && Number.isFinite(Number(o.finalPrice))) {
      row.priceSum += Number(o.finalPrice);
      row.priceCount += 1;
    }
  }
  for (const p of purchases) {
    if (p.status !== 'verified') continue;
    const row = ensureVehicle(p.vehicle);
    if (!row) continue;
    row.verifiedSalesCount += 1;
    row.salesVolume += Number(p.totalAmount || 0);
  }
  return [...vehicleMap.values()]
    .map((r) => ({
      vehicleId: r.vehicleId,
      name: r.name,
      quotesCount: r.quotesCount,
      wonCount: r.wonCount,
      winRate: r.quotesCount ? Math.round((r.wonCount / r.quotesCount) * 1000) / 10 : 0,
      avgQuotedPrice: r.priceCount ? Math.round(r.priceSum / r.priceCount) : null,
      verifiedSalesCount: r.verifiedSalesCount,
      salesVolume: round2(r.salesVolume),
    }))
    .sort((a, b) => b.verifiedSalesCount - a.verifiedSalesCount || b.quotesCount - a.quotesCount)
    .slice(0, 8);
}

async function dealerOverview(dealerId, query = {}) {
  await expireOffers();
  const oid = new mongoose.Types.ObjectId(String(dealerId));
  const { from, to, granularity, hasDateFilter } = parseAnalyticsQuery(query);
  const now = new Date();

  const [dealer, allDealerOffers, offers, purchases, bills, approvedReviews, pendingReviewCount] = await Promise.all([
    Dealer.findById(oid).select('rating totalVerifiedSales verificationStatus businessName').lean(),
    DealerOffer.find({ dealer: oid, archived: { $ne: true } }).select('_id group').lean(),
    DealerOffer.find({ dealer: oid, archived: { $ne: true }, ...buildDateFilter('createdAt', from, to) })
      .populate({
        path: 'group',
        select: 'title status selectedOffer selectedAt vehicle',
        populate: { path: 'vehicle', select: 'model variant year manufacturer', populate: { path: 'manufacturer', select: 'name' } },
      })
      .sort({ createdAt: -1 })
      .lean(),
    Purchase.find({ dealer: oid, ...buildDateFilter('createdAt', from, to) })
      .populate({ path: 'vehicle', select: 'model variant year manufacturer', populate: { path: 'manufacturer', select: 'name' } })
      .populate('group', 'title')
      .sort({ createdAt: -1 })
      .lean(),
    DealerBilling.find({ dealer: oid, ...buildDateFilter('billedAt', from, to) }).lean(),
    Review.find({ targetType: 'dealer', dealer: oid, status: 'approved', ...buildDateFilter('createdAt', from, to) })
      .select('rating verifiedPurchase createdAt')
      .lean(),
    Review.countDocuments({ targetType: 'dealer', dealer: oid, status: 'pending' }),
  ]);

  const allDealerOfferIds = allDealerOffers.map((o) => o._id);
  const allQuotedGroupIds = allDealerOffers.map((o) => o.group).filter(Boolean);
  const selectedDealFilter = {
    selectedOffer: { $in: allDealerOfferIds },
    isDeleted: { $ne: true },
    ...(hasDateFilter ? buildDateFilter('selectedAt', from, to) : {}),
  };

  const [selectedDeals, revisionsCount, openEligibleGroups, formingGroups] = await Promise.all([
    allDealerOfferIds.length ? Group.countDocuments(selectedDealFilter) : 0,
    allDealerOfferIds.length
      ? OfferRevision.countDocuments({ offer: { $in: allDealerOfferIds }, isInitial: { $ne: true }, ...buildDateFilter('createdAt', from, to) })
      : 0,
    Group.countDocuments({ isDeleted: { $ne: true }, status: 'locked', quoteDeadline: { $gt: now }, _id: { $nin: allQuotedGroupIds } }),
    Group.countDocuments({ isDeleted: { $ne: true }, status: 'forming', joinDeadline: { $gt: now } }),
  ]);

  const { offersMap, singleCurrency, quotations } = summarizeOffers(offers, selectedDeals, revisionsCount);
  const { purchasesMap, pendingPurchaseActions, verifiedSales, sales } = summarizePurchases(purchases, dealer, hasDateFilter);

  return {
    filters: { from: from ? from.toISOString() : null, to: to ? to.toISOString() : null, granularity },
    offers: offersMap,
    purchases: purchasesMap,
    billing: summarizeBilling(bills),
    selectedDeals,
    rating: summarizeRatings(approvedReviews, pendingReviewCount, dealer, hasDateFilter),
    verifiedSales,
    verificationStatus: dealer?.verificationStatus || 'unverified',
    quotations,
    sales,
    conversionFunnel: [
      { stage: 'Quotations submitted', count: quotations.total },
      { stage: 'Deals won', count: selectedDeals },
      { stage: 'Purchases initiated', count: sales.activePurchases },
      { stage: 'Verified sales', count: sales.verifiedCount },
    ],
    opportunities: { openEligibleGroups, formingGroups, pendingPurchaseActions },
    timeline: buildDealerTimeline(offers, purchases, bills, granularity),
    vehicleBreakdown: buildVehicleBreakdown(offers, purchases, singleCurrency),
    recentQuotations: offers.slice(0, 6).map((o) => ({
      _id: o._id,
      groupId: o.group?._id,
      groupTitle: o.group?.title || 'Group',
      vehicleName: vehicleLabel(o.group?.vehicle),
      finalPrice: o.finalPrice,
      discount: o.discount || 0,
      currency: o.currency || 'PKR',
      deliveryDays: o.deliveryDays,
      revisionCount: o.revisionCount || 0,
      status: o.status,
      createdAt: o.createdAt,
    })),
  };
}

async function buyerOverview(userId) {
  const mongoose = require('mongoose');
  const oid = new mongoose.Types.ObjectId(String(userId));
  const [groupsByStatus, purchasesByStatus] = await Promise.all([
    GroupMemberAggregate(oid),
    Purchase.aggregate([{ $match: { buyer: oid } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);
  return {
    groups: groupsByStatus,
    purchases: Object.fromEntries(purchasesByStatus.map((r) => [r._id, r.count])),
  };
}

async function GroupMemberAggregate(userId) {
  const GroupMember = require('../models/GroupMember');
  const Group = require('../models/Group');
  const memberships = await GroupMember.find({ user: userId, status: 'active' }).select('group').lean();
  const groups = await Group.find({ _id: { $in: memberships.map((m) => m.group) } }).select('status').lean();
  const counts = {};
  for (const g of groups) counts[g.status] = (counts[g.status] || 0) + 1;
  return counts;
}

module.exports = { adminOverview, dealerOverview, buyerOverview };
