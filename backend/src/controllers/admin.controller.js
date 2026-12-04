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
const { assertValidAdminSettings } = require('../services/advancePayment.service');
const { adminOverview } = require('../services/analytics.service');
const { runLifecycle } = require('../services/group.service');
const { markBillStatus } = require('../services/billing.service');
const { notify, notifyMany, notifyAdmins } = require('../services/notification.service');
const { activeMemberIds } = require('../services/voting.service');
const Purchase = require('../models/Purchase');
const GroupMember = require('../models/GroupMember');
const GroupMessage = require('../models/GroupMessage');
const adminGroups = require('../services/adminGroups.service');
const { groupStatuses, isTerminal, FILTER_SYNONYMS } = require('../utils/groupStatus');
const { membershipInfo } = require('../utils/membership');
const { adminDecide } = require('../services/dealerVerification.service');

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
    Dealer.find(filter).select('-advancePayment.bank').populate('user', 'name email phone createdAt isActive').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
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
  const { decision, reason = '', section = '' } = req.body;
  if (['rejected', 'action_required'].includes(decision) && !String(reason).trim()) {
    throw ApiError.badRequest('A reason is required for this decision');
  }

  const application = await adminDecide(dealer, decision, { reason, section }, req.user._id);
  // Keep the user record in step with the canonical dealership status.
  await User.updateOne(
    { _id: dealer.user._id || dealer.user },
    {
      $set: {
        verificationStatus: dealer.verificationStatus,
        rejectionReason: dealer.rejectionReason,
        reviewedBy: req.user._id,
        reviewedAt: dealer.reviewedAt,
      },
    }
  );

  const messages = {
    verified: 'Your dealership has been verified. Restricted dealership activities are now unlocked.',
    rejected: `Your verification was not approved. ${reason || 'Please review your application and resubmit.'}`,
    action_required: `An administrator needs clarification: ${reason}${section ? ` (section: ${section})` : ''}`,
    suspended: 'Your dealership has been suspended. Please contact support.',
    expired: 'Your verification has expired. Please resubmit your application.',
    under_review: 'Your verification application is now under review.',
    pending: 'Your verification is under review.',
    unverified: 'Your verification was reset. Please complete the application again.',
  };
  await notify(dealer.user._id, {
    type: decision === 'verified' ? 'dealer_verified' : (decision === 'rejected' ? 'dealer_rejected' : 'system'),
    title: `Verification: ${decision.replace(/_/g, ' ')}`,
    message: messages[decision] || 'Your verification status changed.',
    data: { dealer: String(dealer._id), section: section || undefined },
    link: '/dealer/verification',
    email: true,
    dedupeKey: `dealer-verification:${dealer._id}:${dealer.reviewedAt.getTime()}:${decision}`,
  });
  await audit({
    actor: req.user._id,
    action: `dealer.${decision}`,
    targetType: 'Dealer',
    targetId: String(dealer._id),
    metadata: { reason, section, revision: application.revision },
    ip: req.ip,
  });
  await notifyAdmins({
    type: 'system',
    title: 'Dealer verification updated',
    message: `Dealer verification status is now ${decision}.`,
    data: { dealer: String(dealer._id) },
    link: '/admin/dealers',
    dedupeKey: `dealer-verification-admin:${dealer._id}:${dealer.reviewedAt.getTime()}:${decision}`,
  });
  return ok(res, { dealer, verification: application }, 'Dealer verification updated');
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
  const page = q.page || 1;
  const limit = q.limit || 12;
  const filter = await adminGroups.buildAdminGroupFilter({ status: q.status, search: q.search });

  const [items, total] = await Promise.all([
    Group.find(filter)
      .populate(adminGroups.GROUP_POPULATE)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Group.countDocuments(filter),
  ]);

  const ids = items.map((g) => g._id);
  const [activeCounts, totalCounts] = await Promise.all([
    adminGroups.activeMemberCounts(ids),
    adminGroups.totalMemberCounts(ids),
  ]);

  const enriched = items.map((g) => {
    const activeMemberCount = activeCounts.get(String(g._id)) ?? 0;
    return {
      ...g,
      // accurate member information computed from GroupMember records
      actualMemberCount: activeMemberCount,
      activeMemberCount,
      totalMemberCount: totalCounts.get(String(g._id)) ?? 0,
      // stored field kept for reference; display uses activeMemberCount
      storedMemberCount: g.memberCount ?? 0,
      memberCount: activeMemberCount,
      progressPercent: membershipInfo(g, activeMemberCount).progressPercent,
      ...membershipInfo(g, activeMemberCount),
      statusTerminal: isTerminal(g.status),
      editable: adminGroups.editableFields(g, activeMemberCount),
    };
  });

  return paginated(res, { items: enriched, page, limit, total });
});

const listGroupStatuses = asyncHandler(async (_req, res) => ok(res, {
  statuses: groupStatuses(),
  filters: FILTER_SYNONYMS.map((f) => ({ key: f.value, value: f.value, label: f.label, canonicalKey: f.canonicalKey })),
  canonicalStatuses: groupStatuses().map((s) => ({ key: s.key, value: s.key, label: s.label, canonicalKey: s.key, terminal: s.terminal })),
  filterSynonyms: FILTER_SYNONYMS,
}));

const getGroup = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.id, isDeleted: { $ne: true } })
    .populate(adminGroups.GROUP_POPULATE)
    .lean();
  if (!group) throw ApiError.notFound('Group not found');

  const { members, overview, activeMemberCount } = await adminGroups.listMembers(group._id, group.createdBy?._id || group.createdBy);
  const storedActive = group.memberCount ?? 0;
  const counts = await adminGroups.associatedRecordCounts(group._id);

  return ok(res, {
    group: {
      ...group,
      actualMemberCount: activeMemberCount,
      activeMemberCount,
      memberCount: activeMemberCount,
      storedMemberCount: storedActive,
      progressPercent: membershipInfo(group, activeMemberCount).progressPercent,
      ...membershipInfo(group, activeMemberCount),
      statusTerminal: isTerminal(group.status),
      editable: adminGroups.editableFields(group, activeMemberCount),
      associatedRecords: counts,
      // soft-deleted groups are excluded from listings; deletion is safe archival
    },
    members,
    memberOverview: overview,
    activeMemberCount,
  });
});

const listGroupMembers = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).select('createdBy').lean();
  if (!group) throw ApiError.notFound('Group not found');
  const { members, overview, activeMemberCount } = await adminGroups.listMembers(req.params.id, group.createdBy);
  return ok(res, { members, overview, activeMemberCount });
});

const listGroupActivity = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).lean();
  if (!group) throw ApiError.notFound('Group not found');
  const activity = await adminGroups.buildActivity(group);
  return ok(res, { activity });
});

const GROUP_UPDATE_FIELDS = [
  'title',
  'description',
  'city',
  'state',
  'joinDeadline',
  'expectedPurchaseTimeframe',
  'targetSize',
  'minMembers',
  'maxCapacity',
  'maxCapacityUnlimited',
  'additionalRequirements',
];

const updateGroup = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
  if (!group) throw ApiError.notFound('Group not found');

  const body = req.body || {};
  const update = {};
  for (const field of GROUP_UPDATE_FIELDS) {
    if (body[field] !== undefined) update[field] = body[field];
  }
  // No arbitrary status changes, no vehicle changes, no immutable record changes.
  delete update.status;
  delete update.vehicle;
  delete update.createdBy;

  const activeMemberCount = await GroupMember.countDocuments({ group: group._id, status: 'active' });

  // ---- business-rule validation against CURRENT database state ----
  if (update.joinDeadline !== undefined) {
    const d = new Date(update.joinDeadline);
    if (Number.isNaN(d.getTime())) throw ApiError.badRequest('Validation failed', [{ field: 'joinDeadline', messages: ['Invalid joining deadline'] }]);
    // Joining deadline can only be edited while the group is recruiting.
    if (group.status !== 'forming') {
      throw ApiError.badRequest('Validation failed', [{ field: 'joinDeadline', messages: ['Joining deadline can only be changed while the group is recruiting'] }]);
    }
    // Never set a past deadline for an actively recruiting group.
    if (d.getTime() <= Date.now()) {
      throw ApiError.badRequest('Validation failed', [{ field: 'joinDeadline', messages: ['Joining deadline must be in the future for a recruiting group'] }]);
    }
    update.joinDeadline = d;
  }

  /* ---- membership sizing rules across resulting values ----
   * Admin has full control (no arbitrary hardcoded caps) subject to:
   *   1 <= minimum <= target ; target <= maximum (finite) OR unlimited max ;
   *   maximum (finite) >= current membership ; target >= current membership ;
   *   no member is ever removed. Allowed on any non-terminal group. */
  const SIZE_FIELDS = ['targetSize', 'minMembers', 'maxCapacity', 'maxCapacityUnlimited'];
  const touchingSize = SIZE_FIELDS.some((f) => update[f] !== undefined);
  if (touchingSize) {
    if (isTerminal(group.status)) {
      const field = SIZE_FIELDS.find((f) => update[f] !== undefined);
      throw ApiError.badRequest('Validation failed', [{ field, messages: ['Membership limits cannot be changed on a closed group'] }]);
    }
    const targetSize = update.targetSize ?? group.targetSize;
    const minMembers = update.minMembers ?? group.minMembers ?? targetSize;
    const unlimited = update.maxCapacityUnlimited ?? group.maxCapacityUnlimited ?? false;
    const maxCapacity = update.maxCapacity ?? group.maxCapacity ?? targetSize; // finite value retained; ignored when unlimited

    // integer checks (only for provided numeric fields + resulting values)
    for (const [field, val] of [['targetSize', targetSize], ['minMembers', minMembers]]) {
      if (!Number.isInteger(val)) throw ApiError.badRequest('Validation failed', [{ field, messages: ['Must be a whole number'] }]);
    }
    if (targetSize < 1) throw ApiError.badRequest('Validation failed', [{ field: 'targetSize', messages: ['Target membership must be at least 1'] }]);
    if (minMembers < 1) throw ApiError.badRequest('Validation failed', [{ field: 'minMembers', messages: ['Minimum membership must be at least 1'] }]);
    if (minMembers > targetSize) throw ApiError.badRequest('Validation failed', [{ field: 'minMembers', messages: ['Minimum membership cannot exceed target membership'] }]);

    if (!unlimited) {
      if (!Number.isInteger(maxCapacity)) throw ApiError.badRequest('Validation failed', [{ field: 'maxCapacity', messages: ['Maximum capacity must be a whole number'] }]);
      if (maxCapacity < 1) throw ApiError.badRequest('Validation failed', [{ field: 'maxCapacity', messages: ['Maximum capacity must be at least 1'] }]);
      // target cannot exceed a finite maximum
      if (maxCapacity < targetSize) throw ApiError.badRequest('Validation failed', [{ field: 'maxCapacity', messages: ['Maximum capacity cannot be below target membership'] }]);
      if (maxCapacity < minMembers) throw ApiError.badRequest('Validation failed', [{ field: 'maxCapacity', messages: ['Maximum capacity cannot be below minimum membership'] }]);
    }

    // Never reduce capacity below current membership; never remove members.
    const floor = Math.max(activeMemberCount, group.memberCount ?? 0);
    if (targetSize < floor) throw ApiError.badRequest('Validation failed', [{ field: 'targetSize', messages: [`Target membership cannot be reduced below current member count (${floor})`] }]);
    if (!unlimited && maxCapacity < floor) {
      throw ApiError.badRequest('Validation failed', [{ field: 'maxCapacity', messages: [`Maximum capacity cannot be reduced below current member count (${floor})`] }]);
    }

    // $set ONLY fields actually provided (no synthesized normalization),
    // so independently editing one knob never silently rewrites the others.
    if (update.targetSize !== undefined) update.targetSize = targetSize;
    if (update.minMembers !== undefined) update.minMembers = minMembers;
    if (update.maxCapacityUnlimited !== undefined || unlimited) update.maxCapacityUnlimited = Boolean(unlimited);
    if (update.maxCapacity !== undefined && !unlimited && Number.isInteger(maxCapacity)) update.maxCapacity = maxCapacity;
  }

  // conditional atomic update guarding against concurrent modification
  const updateResult = await Group.updateOne(
    { _id: group._id, isDeleted: { $ne: true }, status: group.status },
    { $set: update },
    { runValidators: true }
  );
  if (!updateResult.matchedCount) throw ApiError.conflict('The group changed while saving. Please refresh and try again.');

  const before = Object.fromEntries(GROUP_UPDATE_FIELDS.map((f) => [f, group[f]]));
  await audit({
    actor: req.user._id,
    action: 'group.update',
    targetType: 'Group',
    targetId: String(group._id),
    metadata: { changes: update, before, title: group.title },
    ip: req.ip,
  });

  const fresh = await Group.findById(group._id).populate(adminGroups.GROUP_POPULATE).lean();
  const { overview, activeMemberCount: freshCount } = await adminGroups.listMembers(group._id, group.createdBy);
  return ok(
    res,
    {
      group: {
        ...fresh,
        actualMemberCount: freshCount,
        activeMemberCount: freshCount,
        memberCount: freshCount,
        progressPercent: membershipInfo(fresh, freshCount).progressPercent,
        ...membershipInfo(fresh, freshCount),
        editable: adminGroups.editableFields(fresh, freshCount),
      },
      memberOverview: overview,
    },
    'Group updated'
  );
});

const deleteGroup = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.id });
  if (!group) throw ApiError.notFound('Group not found');
  if (group.isDeleted) throw ApiError.conflict('This group has already been deleted');

  // Capture what is preserved BEFORE archiving — nothing is removed.
  const preserved = await adminGroups.associatedRecordCounts(group._id);
  const now = new Date();

  await Group.updateOne(
    { _id: group._id, isDeleted: { $ne: true } },
    { $set: { isDeleted: true, deletedAt: now, deletedBy: req.user._id } }
  );

  await audit({
    actor: req.user._id,
    action: 'group.delete',
    targetType: 'Group',
    targetId: String(group._id),
    metadata: { title: group.title, status: group.status, mode: 'soft_delete_archive', preserved },
    ip: req.ip,
  });
  await notifyAdmins({
    type: 'group_status',
    title: 'Group archived',
    message: `"${group.title}" was archived by an administrator. All historical records are preserved.`,
    data: { group: String(group._id), status: group.status },
    link: '/admin/groups',
    dedupeKey: `group-archived:${group._id}:${now.getTime()}`,
  });

  return ok(
    res,
    { id: String(group._id), deletedAt: now, mode: 'soft_delete', preserved },
    'Group archived. It was removed from operational listings; all historical records are preserved.'
  );
});

const forceCancelGroup = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
  if (!group) throw ApiError.notFound('Group not found');

  // Lifecycle: only non-terminal groups can be cancelled; already completed /
  // cancelled / expired / no-deal groups are ineligible.
  if (isTerminal(group.status)) {
    throw ApiError.badRequest(`This group is already closed (${group.status}); it cannot be force-cancelled`);
  }

  const reason = (req.body.reason || '').trim();
  if (reason.length < 3) throw ApiError.badRequest('Validation failed', [{ field: 'reason', messages: ['A cancellation reason of at least 3 characters is required'] }]);

  // Financial safeguard: do not terminate a group once purchases/financial
  // flow has started. Purchase + transaction records are never bypassed.
  if (group.status === 'deal_selected') {
    const activePurchases = await Purchase.countDocuments({ group: group._id, status: { $ne: 'cancelled' } });
    if (activePurchases > 0) {
      throw ApiError.conflict('This group has active or verified purchases; force cancellation would bypass purchase-record safeguards. Purchase history is preserved.');
    }
  }

  const now = new Date();
  // atomic conditional transition — group state must not have changed
  const cancelResult = await Group.updateOne(
    { _id: group._id, status: group.status, isDeleted: { $ne: true } },
    {
      $set: {
        status: 'cancelled',
        closeReason: 'admin_cancelled',
        closedAt: now,
        cancelledAt: now,
        cancellationReason: reason,
        cancelledBy: req.user._id,
      },
    }
  );
  if (!cancelResult.modifiedCount) throw ApiError.conflict('The group changed while cancelling. Please refresh and try again.');

  // persistent group-activity record
  await GroupMessage.create({
    group: group._id,
    author: req.user._id,
    authorName: req.user.name,
    type: 'system',
    text: `Group force-cancelled by administrator. Reason: ${reason}`,
  });

  // preserve memberships/quotations/votes/purchases; nothing is deleted.
  const memberIds = await activeMemberIds(group._id);
  const offerDealers = await DealerOffer.find({ group: group._id, status: { $ne: 'withdrawn' } }).populate('dealer', 'user').lean();
  const dealerUserIds = offerDealers.map((o) => o.dealer?.user).filter(Boolean).map(String);
  const recipients = [...new Set([...memberIds.map(String), ...dealerUserIds])];
  await notifyMany(recipients, {
    type: 'group_cancelled',
    title: 'Group cancelled',
    message: `"${group.title}" has been cancelled by an administrator. Reason: ${reason}`,
    data: { group: String(group._id), reason, cancelledAt: now, cancelledBy: String(req.user._id) },
    link: `/groups/${group._id}`,
  });
  await notifyAdmins({
    type: 'group_status',
    title: 'Group force-cancelled',
    message: `"${group.title}" was cancelled by an administrator. Reason: ${reason}`,
    data: { group: String(group._id), status: 'cancelled', cancelledBy: String(req.user._id) },
    link: '/admin/groups',
    dedupeKey: `group-force-cancel:${group._id}:${now.getTime()}`,
  });

  // administrative activity history
  await audit({
    actor: req.user._id,
    action: 'group.force_cancel',
    targetType: 'Group',
    targetId: String(group._id),
    metadata: {
      title: group.title,
      reason,
      previousStatus: group.status,
      cancelledAt: now,
      cancelledBy: String(req.user._id),
      notified: recipients.length,
    },
    ip: req.ip,
  });

  return ok(
    res,
    { id: String(group._id), status: 'cancelled', cancellationReason: reason, cancelledAt: now, cancelledBy: String(req.user._id) },
    'Group force-cancelled'
  );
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
  await assertValidAdminSettings(req.body.settings);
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
  listGroupStatuses,
  getGroup,
  listGroupMembers,
  listGroupActivity,
  updateGroup,
  deleteGroup,
  forceCancelGroup,
  triggerLifecycle,
  listOffers,
  getSettingsCtrl,
  updateSettings,
  listBills,
  updateBill,
};
