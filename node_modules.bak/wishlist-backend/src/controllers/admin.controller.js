const User = require('../models/User');
const Dealer = require('../models/Dealer');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const DealerBilling = require('../models/DealerBilling');
const ApiError = require('../utils/ApiError');
const { ok, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { audit } = require('../utils/audit');
const { getSettings, setSettings } = require('../services/settings.service');
const { adminOverview } = require('../services/analytics.service');
const { runLifecycle } = require('../services/group.service');
const { markBillStatus } = require('../services/billing.service');
const { notify } = require('../services/notification.service');

const overview = asyncHandler(async (req, res) => ok(res, { overview: await adminOverview() }));

const listUsers = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = {};
  if (q.role) filter.role = q.role;
  else filter.role = 'buyer';
  if (q.isActive !== undefined) filter.isActive = q.isActive === true || q.isActive === 'true';
  const conditions = [];
  if (q.search) {
    const regex = new RegExp(String(q.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    conditions.push({ $or: [{ name: regex }, { email: regex }] });
  }
  if (q.status) {
    if (q.status === 'unverified') {
      conditions.push({ $or: [{ verificationStatus: 'unverified' }, { verificationStatus: { $exists: false } }, { verificationStatus: null }] });
    } else {
      conditions.push({ verificationStatus: q.status });
    }
  }
  if (conditions.length) filter.$and = conditions;
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  const dealerUserIds = items.filter((u) => u.role === 'dealer').map((u) => u._id);
  if (dealerUserIds.length) {
    const dealers = await Dealer.find({ user: { $in: dealerUserIds } }).select('user verificationStatus').lean();
    const byUser = new Map(dealers.map((d) => [String(d.user), d.verificationStatus]));
    for (const u of items) {
      if (u.role === 'dealer' && byUser.has(String(u._id))) {
        u.verificationStatus = byUser.get(String(u._id));
      }
    }
  }
  return paginated(res, { items, page, limit, total });
});

const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  if (user.role === 'admin' && req.body.isActive === false) throw ApiError.badRequest('Cannot deactivate another admin');
  if (user.role === 'buyer' && req.body.role !== undefined) throw ApiError.badRequest('Cannot change a buyer role');
  if (req.body.role !== undefined && user.role !== 'buyer') user.role = req.body.role;
  if (req.body.isActive !== undefined) user.isActive = req.body.isActive;
  if (req.body.name !== undefined) user.name = req.body.name;
  if (req.body.phone !== undefined) user.phone = req.body.phone;
  if (req.body.city !== undefined) user.city = req.body.city;
  if (req.body.state !== undefined) user.state = req.body.state;
  if (req.body.verificationStatus !== undefined) {
    const prev = user.verificationStatus;
    user.verificationStatus = req.body.verificationStatus;
    user.reviewedBy = req.user._id;
    user.reviewedAt = new Date();
    if (req.body.verificationStatus === 'rejected') {
      const r = typeof req.body.rejectionReason === 'string' ? req.body.rejectionReason.trim() : '';
      if (!r) throw ApiError.badRequest('Rejection reason is required');
      user.rejectionReason = r;
    } else {
      user.rejectionReason = '';
    }
    if (user.role === 'dealer') {
      const dealer = await Dealer.findOne({ user: user._id });
      if (dealer) {
        dealer.verificationStatus = req.body.verificationStatus;
        dealer.reviewedBy = req.user._id;
        dealer.reviewedAt = new Date();
        await dealer.save();
      }
    }
    if (prev !== user.verificationStatus) {
      await user.save();
      const verified = user.verificationStatus === 'verified';
      const rejected = user.verificationStatus === 'rejected';
      const isBuyer = user.role === 'buyer';
      await notify(user._id, {
        type: verified ? (isBuyer ? 'buyer_verified' : 'dealer_verified') : (rejected ? (isBuyer ? 'buyer_rejected' : 'dealer_rejected') : 'system'),
        title: verified ? 'Account verified' : (rejected ? 'Verification rejected' : 'Verification updated'),
        message: verified
          ? (isBuyer ? 'Your buyer account has been verified by an administrator.' : 'Your dealership has been verified.')
          : (rejected ? `Your verification was rejected. Reason: ${user.rejectionReason}` : `Your verification status is now ${user.verificationStatus}.`),
        data: { user: String(user._id) },
        link: isBuyer ? '/app' : '/dealer/verification',
        email: true,
        dedupeKey: `verification:${user._id}:${Date.now()}`,
      });
      await audit({ actor: req.user._id, action: `user.${user.verificationStatus}`, targetType: 'User', targetId: String(user._id), metadata: { verificationStatus: user.verificationStatus }, ip: req.ip });
      return ok(res, { user }, 'User updated');
    }
  }
  await user.save();
  await audit({ actor: req.user._id, action: 'user.update', targetType: 'User', targetId: String(user._id), metadata: req.body, ip: req.ip });
  return ok(res, { user }, 'User updated');
});

const listDealers = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = {};
  if (q.status) {
    if (q.status === 'unverified') {
      filter.$or = [{ verificationStatus: 'unverified' }, { verificationStatus: { $exists: false } }, { verificationStatus: null }];
    } else {
      filter.verificationStatus = q.status;
    }
  }
  const conditions = [];
  if (q.search) {
    const regex = new RegExp(String(q.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    conditions.push({ businessName: regex });
    const users = await User.find({ role: 'dealer', $or: [{ name: regex }, { email: regex }] }).select('_id').lean();
    const ids = users.map((u) => u._id);
    if (ids.length) conditions.push({ user: { $in: ids } });
  }
  if (conditions.length) filter.$and = (filter.$and || []).concat([{ $or: conditions }]);
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    Dealer.find(filter).populate('user', 'name email phone createdAt isActive').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Dealer.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
});

const updateDealer = asyncHandler(async (req, res) => {
  const dealer = await Dealer.findById(req.params.id);
  if (!dealer) throw ApiError.notFound('Dealer not found');
  if (req.body.businessName !== undefined) dealer.businessName = req.body.businessName;
  await dealer.save();
  await audit({ actor: req.user._id, action: 'dealer.update', targetType: 'Dealer', targetId: String(dealer._id), metadata: req.body, ip: req.ip });
  return ok(res, { dealer }, 'Dealer updated');
});

const dealerDecision = asyncHandler(async (req, res) => {
  const dealer = await Dealer.findById(req.params.id).populate('user', '_id name');
  if (!dealer) throw ApiError.notFound('Dealer not found');
  const { decision, reason } = req.body;
  dealer.verificationStatus = decision;
  dealer.reviewedBy = req.user._id;
  dealer.reviewedAt = new Date();
  dealer.rejectionReason = decision === 'rejected' ? reason || '' : '';
  await dealer.save();

  const messages = {
    verified: 'Your dealership has been verified. You can now submit quotations for eligible groups.',
    rejected: `Your verification was not approved. ${reason || 'Please review your documents and resubmit.'}`,
    suspended: 'Your dealership has been suspended. Please contact support.',
    pending: 'Your verification is under review.',
    unverified: 'Your verification was reset. Please submit your documents.',
  };
  await notify(dealer.user._id, {
    type: decision === 'verified' ? 'dealer_verified' : 'dealer_rejected',
    title: `Verification: ${decision}`,
    message: messages[decision] || 'Your verification status changed.',
    data: { dealer: String(dealer._id) },
    link: '/dealer/verification',
    email: true,
    dedupeKey: `dealer-verification:${dealer._id}:${dealer.reviewedAt.getTime()}`,
  });
  await audit({ actor: req.user._id, action: `dealer.${decision}`, targetType: 'Dealer', targetId: String(dealer._id), metadata: { reason }, ip: req.ip });
  return ok(res, { dealer }, 'Dealer verification updated');
});

const userDecision = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  if (user.role !== 'buyer') throw ApiError.badRequest('Verification applies to buyer accounts only');

  let decision = req.body.decision || req.body.verificationStatus;
  if (req.body.verified === true) decision = 'verified';
  if (req.body.verified === false) decision = 'unverified';
  if (!decision) throw ApiError.badRequest('Decision is required');

  const allowed = ['unverified', 'pending', 'verified', 'rejected', 'suspended'];
  if (!allowed.includes(decision)) throw ApiError.badRequest('Invalid verification decision');

  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  if (decision === 'rejected' && !reason) throw ApiError.badRequest('Rejection reason is required');

  const prev = user.verificationStatus;
  user.verificationStatus = decision;
  user.reviewedBy = req.user._id;
  user.reviewedAt = new Date();
  user.rejectionReason = decision === 'rejected' ? reason : '';
  await user.save();

  if (prev !== decision) {
    const verified = decision === 'verified';
    const rejected = decision === 'rejected';
    await notify(user._id, {
      type: verified ? 'buyer_verified' : (rejected ? 'buyer_rejected' : 'system'),
      title: verified ? 'Account verified' : (rejected ? 'Verification rejected' : 'Verification updated'),
      message: verified
        ? 'Your buyer account has been verified by an administrator.'
        : (rejected ? `Your buyer verification was rejected. Reason: ${reason}` : `Your buyer verification status is now ${decision}.`),
      data: { user: String(user._id), reason },
      link: '/app',
      email: true,
      dedupeKey: `buyer-verification:${user._id}:${Date.now()}`,
    });
  }
  await audit({ actor: req.user._id, action: `user.${decision}`, targetType: 'User', targetId: String(user._id), metadata: { reason: req.body.reason }, ip: req.ip });
  return ok(res, { user }, 'Buyer verification updated');
});

const deleteUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  if (String(user._id) === String(req.user._id)) throw ApiError.badRequest('You cannot delete your own account');
  if (user.role !== 'buyer' && user.role !== 'dealer') throw ApiError.badRequest('Only buyer or dealer accounts can be deleted from this page');
  if (user.role === 'dealer') await Dealer.deleteOne({ user: user._id });
  await User.deleteOne({ _id: user._id });
  await audit({ actor: req.user._id, action: 'user.delete', targetType: 'User', targetId: String(user._id), metadata: { email: user.email, role: user.role }, ip: req.ip });
  return ok(res, null, user.role === 'dealer' ? 'Dealer deleted' : 'Buyer deleted');
});

const listGroups = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = {};
  if (q.status) filter.status = q.status;
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    Group.find(filter)
      .populate('vehicle', 'model variant year')
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Group.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
});

const forceCancelGroup = asyncHandler(async (req, res) => {
  const group = await Group.findById(req.params.id);
  if (!group) throw ApiError.notFound('Group not found');
  if (['completed', 'cancelled', 'no_deal', 'expired'].includes(group.status)) {
    throw ApiError.badRequest('This group is already closed');
  }
  group.status = 'cancelled';
  group.closeReason = 'admin_cancelled';
  group.closedAt = new Date();
  await group.save();
  await audit({ actor: req.user._id, action: 'group.force_cancel', targetType: 'Group', targetId: String(group._id), metadata: { reason: req.body.reason }, ip: req.ip });
  return ok(res, null, 'Group cancelled');
});

const triggerLifecycle = asyncHandler(async (req, res) => {
  const results = await runLifecycle();
  await audit({ actor: req.user._id, action: 'lifecycle.run', targetType: 'System', ip: req.ip });
  return ok(res, { results }, 'Lifecycle check completed');
});

const listOffers = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = {};
  if (q.status) filter.status = q.status;
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    DealerOffer.find(filter)
      .populate('group', 'title status')
      .populate('dealer', 'businessName verificationStatus')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    DealerOffer.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
});

const getSettingsCtrl = asyncHandler(async (_req, res) => ok(res, { settings: await getSettings() }));
const updateSettings = asyncHandler(async (req, res) => {
  const settings = await setSettings(req.body.settings, req.user._id);
  await audit({ actor: req.user._id, action: 'settings.update', targetType: 'System', metadata: req.body.settings, ip: req.ip });
  return ok(res, { settings }, 'Settings updated');
});

const listBills = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.dealer) filter.dealer = q.dealer;
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    DealerBilling.find(filter)
      .populate('dealer', 'businessName')
      .populate('group', 'title')
      .populate('purchase', 'totalAmount status')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    DealerBilling.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
});

const updateBill = asyncHandler(async (req, res) => {
  const bill = await markBillStatus(req.params.id, req.body.status);
  if (!bill) throw ApiError.notFound('Invoice not found');
  await audit({ actor: req.user._id, action: `billing.${req.body.status}`, targetType: 'DealerBilling', targetId: String(bill._id), ip: req.ip });
  return ok(res, { bill }, 'Invoice updated');
});

module.exports = {
  overview,
  listUsers,
  updateUser,
  deleteUser,
  userDecision,
  listDealers,
  updateDealer,
  dealerDecision,
  listGroups,
  forceCancelGroup,
  triggerLifecycle,
  listOffers,
  getSettingsCtrl,
  updateSettings,
  listBills,
  updateBill,
};
