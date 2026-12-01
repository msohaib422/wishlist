const User = require('../models/User');
const Dealer = require('../models/Dealer');
const Vehicle = require('../models/Vehicle');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const Purchase = require('../models/Purchase');
const Report = require('../models/Report');
const Review = require('../models/Review');
const DealerBilling = require('../models/DealerBilling');
const { revenueStats } = require('./billing.service');
const { getSettings } = require('./settings.service');

const countBy = (model, field, match = {}) =>
  model.aggregate([{ $match: match }, { $group: { _id: `$${field}`, count: { $sum: 1 } } }]);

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

async function dealerOverview(dealerId) {
  const [offersByStatus, purchasesByStatus, bills] = await Promise.all([
    DealerOffer.aggregate([{ $match: { dealer: dealerId } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Purchase.aggregate([{ $match: { dealer: dealerId } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    DealerBilling.aggregate([
      { $match: { dealer: dealerId } },
      {
        $group: {
          _id: null,
          totalBilled: { $sum: '$successFee' },
          totalPaid: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, '$successFee', 0] } },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);
  const dealer = await Dealer.findById(dealerId).select('rating totalVerifiedSales verificationStatus').lean();
  const offerIds = (await DealerOffer.find({ dealer: dealerId }).select('_id').lean()).map((o) => o._id);
  const selectedDeals = await Group.countDocuments({ selectedOffer: { $in: offerIds } });
  return {
    offers: Object.fromEntries(offersByStatus.map((r) => [r._id, r.count])),
    purchases: Object.fromEntries(purchasesByStatus.map((r) => [r._id, r.count])),
    billing: bills[0] || { totalBilled: 0, totalPaid: 0, count: 0 },
    selectedDeals,
    rating: dealer?.rating || { average: 0, count: 0 },
    verifiedSales: dealer?.totalVerifiedSales || 0,
    verificationStatus: dealer?.verificationStatus || 'unverified',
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
