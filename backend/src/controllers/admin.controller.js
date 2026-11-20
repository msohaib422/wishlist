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
  if (q.isActive !== undefined) filter.isActive = q.isActive === true || q.isActive === 'true';
  if (q.search) {
    const regex = new RegExp(String(q.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
});

const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  if (user.role === 'admin' && req.body.isActive === false) throw ApiError.badRequest('Cannot deactivate another admin');
  if (req.body.role !== undefined) user.role = req.body.role;
  if (req.body.isActive !== undefined) user.isActive = req.body.isActive;
  if (req.body.name !== undefined) user.name = req.body.name;
  await user.save();
  await audit({ actor: req.user._id, action: 'user.update', targetType: 'User', targetId: String(user._id), metadata: req.body, ip: req.ip });
  return ok(res, { user }, 'User updated');
});

const listDealers = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = {};
  if (q.status) filter.verificationStatus = q.status;
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    Dealer.find(filter).populate('user', 'name email phone').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Dealer.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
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
  listDealers,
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
