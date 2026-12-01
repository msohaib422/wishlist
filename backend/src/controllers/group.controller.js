const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const GroupMessage = require('../models/GroupMessage');
const Vehicle = require('../models/Vehicle');
const DealerOffer = require('../models/DealerOffer');
const ApiError = require('../utils/ApiError');
const { ok, created, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { compatibility, isActiveMember, hasEverBeenMember, lockGroup } = require('../services/group.service');
const { notifyAdmins } = require('../services/notification.service');
const { effectiveMaxCapacity } = require('../utils/membership');
const { progress: votingProgress } = require('../services/voting.service');

const GROUP_POPULATE = [
  { path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } },
  { path: 'createdBy', select: 'name avatar city state' },
];

async function enrich(groupDoc, viewer) {
  const group = groupDoc.toObject ? groupDoc.toObject() : { ...groupDoc };
  const memberCount = await GroupMember.countDocuments({ group: group._id, status: 'active' });
  group.actualMemberCount = memberCount;
  group.progressPercent = group.targetSize ? Math.min(100, Math.round((memberCount / group.targetSize) * 100)) : 0;
  group.offerCount = await DealerOffer.countDocuments({ group: group._id, status: { $in: ['active', 'selected', 'not_selected'] } });
  if (viewer) {
    group.membership = await GroupMember.findOne({ group: group._id, user: viewer._id }).lean();
    group.isMember = Boolean(group.membership && group.membership.status === 'active');
  }
  return group;
}

const create = asyncHandler(async (req, res) => {
  const { vehicle, title, description, targetSize, joinDeadline, city, state } = req.body;
  const exists = await Vehicle.exists({ _id: vehicle, isActive: true });
  if (!exists) throw ApiError.notFound('Vehicle not found');

  const now = new Date();
  const g = await Group.create({
    vehicle,
    createdBy: req.user._id,
    title,
    description: description || '',
    targetSize,
    memberCount: 1,
    city: city || req.user.city || '',
    state: state || req.user.state || '',
    joinDeadline,
    status: 'forming',
  });
  await GroupMember.create({ group: g._id, user: req.user._id, role: 'creator', status: 'active' });
  await GroupMessage.create({
    group: g._id,
    author: req.user._id,
    type: 'system',
    text: 'Group created. Invite other buyers to reach the target and unlock dealer quotations.',
  });
  await notifyAdmins({
    type: 'group_created',
    title: 'New buying group created',
    message: `"${title}" was created by ${req.user.name}${city ? ` in ${city}` : ''}.`,
    data: { group: String(g._id), createdBy: String(req.user._id) },
    link: '/admin/groups',
    dedupeKey: `group-created:${g._id}`,
  });
  const full = await Group.findById(g._id).populate(GROUP_POPULATE);
  return created(res, { group: await enrich(full, req.user) }, 'Group created successfully');
});

const list = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = { isDeleted: { $ne: true } };
  if (q.status) filter.status = q.status;
  else filter.status = { $in: ['forming', 'locked', 'voting', 'deal_selected'] };
  if (q.vehicle) filter.vehicle = q.vehicle;
  if (q.city) filter.city = new RegExp(String(q.city).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  if (q.state) filter.state = new RegExp(String(q.state).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  if (q.compatible === true || q.compatible === 'true') {
    const or = [];
    if (req.user?.state) or.push({ state: { $in: ['', new RegExp(`^${req.user.state}$`, 'i')] } });
    if (req.user?.city) or.push({ city: { $in: ['', new RegExp(`^${req.user.city}$`, 'i')] } });
    if (or.length) filter.$and = (filter.$and || []).concat({ $or: or });
  }

  const sort =
    q.sort === 'urgent' ? { joinDeadline: 1 } : q.sort === 'progress' ? { memberCount: -1 } : { createdAt: -1 };
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [groups, total] = await Promise.all([
    Group.find(filter).populate(GROUP_POPULATE).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
    Group.countDocuments(filter),
  ]);

  let items = [];
  for (const g of groups) {
    const doc = await enrich(g, req.user);
    if ((q.compatible === true || q.compatible === 'true') && req.user) {
      const c = compatibility(req.user, g);
      if (!c.compatible) continue;
    }
    items.push(doc);
  }
  return paginated(res, { items, page, limit, total });
});

const myGroups = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const membershipFilter = { user: req.user._id, status: 'active' };
  const memberships = await GroupMember.find(membershipFilter).select('group role').lean();
  const ids = memberships.map((m) => m.group);
  const groupFilter = { _id: { $in: ids } };
  if (q.status) groupFilter.status = q.status;
  groupFilter.isDeleted = { $ne: true };
  const groups = await Group.find(groupFilter).populate(GROUP_POPULATE).sort({ createdAt: -1 }).lean();
  const items = await Promise.all(groups.map((g) => enrich(g, req.user)));
  return ok(res, { items });
});

const getById = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).populate(GROUP_POPULATE);
  if (!group) throw ApiError.notFound('Group not found');
  const data = await enrich(group, req.user || null);
  const members = await GroupMember.find({ group: group._id, status: 'active' })
    .populate('user', 'name avatar city state')
    .sort({ joinedAt: 1 })
    .lean();
  const messages = await GroupMessage.find({ group: group._id }).sort({ createdAt: 1 }).limit(100).lean();

  let offers = [];
  if (data.isMember || (req.user && req.user.role === 'admin') || (req.user && req.user.role === 'dealer')) {
    offers = await DealerOffer.find({ group: group._id })
      .populate({ path: 'dealer', select: 'businessName rating address', populate: { path: 'user', select: 'name' } })
      .sort({ finalPrice: 1 })
      .lean();
  }
  if (group.status === 'voting') data.voting = await votingProgress(group._id, group.votingRound);

  let selectedOffer = null;
  if (group.selectedOffer) {
    selectedOffer = await DealerOffer.findById(group.selectedOffer)
      .populate({ path: 'dealer', select: 'businessName rating address', populate: { path: 'user', select: 'name' } })
      .lean();
  }

  return ok(res, { group: data, members, messages, offers, selectedOffer });
});

const join = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
  if (!group) throw ApiError.notFound('Group not found');
  if (group.status !== 'forming') throw ApiError.badRequest('This group is no longer accepting members');
  if (group.joinDeadline.getTime() <= Date.now()) throw ApiError.badRequest('The joining deadline has passed');
  const capacity = effectiveMaxCapacity(group); // null = unlimited
  if (capacity != null && group.memberCount >= capacity) throw ApiError.badRequest('This group is already full');

  const c = compatibility(req.user, group);
  if (!c.compatible) throw ApiError.forbidden(`You are not compatible with this group: ${c.reasons.join(', ')}`);
  if (await hasEverBeenMember(group._id, req.user._id)) {
    throw ApiError.conflict('You have already joined or left this group');
  }

  const capMatch = capacity == null ? {} : { memberCount: { $lt: capacity } };
  const updated = await Group.findOneAndUpdate(
    { _id: group._id, status: 'forming', joinDeadline: { $gt: new Date() }, ...capMatch },
    { $inc: { memberCount: 1 } },
    { new: true }
  );
  if (!updated) throw ApiError.conflict('The group changed while joining. Please try again.');

  try {
    await GroupMember.create({ group: group._id, user: req.user._id, role: 'member', status: 'active' });
  } catch (err) {
    await Group.updateOne({ _id: group._id }, { $inc: { memberCount: -1 } });
    if (err.code === 11000) throw ApiError.conflict('You are already a member of this group');
    throw err;
  }
  await GroupMessage.create({
    group: group._id,
    author: req.user._id,
    type: 'system',
    text: `${req.user.name} joined the group. ${updated.memberCount}/${updated.targetSize} members.`,
  });

  const lockAt = effectiveMaxCapacity(updated); // null = unlimited -> no count-based lock
  if (lockAt != null && updated.memberCount >= lockAt) await lockGroup(updated);

  return ok(res, { groupId: String(group._id), memberCount: updated.memberCount }, 'Joined the group successfully');
});

const leave = asyncHandler(async (req, res) => {
  const membership = await GroupMember.findOne({ group: req.params.id, user: req.user._id, status: 'active' });
  if (!membership) throw ApiError.notFound('You are not an active member of this group');
  if (membership.role === 'creator') throw ApiError.badRequest('The group creator cannot leave. Cancel the group instead.');

  const group = await Group.findById(req.params.id);
  if (!group || group.status !== 'forming') throw ApiError.badRequest('You can only leave a group while it is forming');

  const updated = await Group.findOneAndUpdate(
    { _id: group._id, status: 'forming', memberCount: { $gt: 0 } },
    { $inc: { memberCount: -1 } },
    { new: true }
  );
  membership.status = 'left';
  membership.leftAt = new Date();
  await membership.save();
  await GroupMessage.create({
    group: group._id,
    author: req.user._id,
    type: 'system',
    text: `${req.user.name} left the group.`,
  });
  return ok(res, { memberCount: updated?.memberCount ?? 0 }, 'You left the group');
});

const listMessages = asyncHandler(async (req, res) => {
  const messages = await GroupMessage.find({ group: req.params.id }).sort({ createdAt: 1 }).limit(200).lean();
  return ok(res, { messages });
});

const TERMINAL_STATUS = ['completed', 'cancelled', 'no_deal', 'expired'];
const postMessage = asyncHandler(async (req, res) => {
  const { text, type } = req.body;
  const group = await Group.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).select('status').lean();
  if (!group) throw ApiError.notFound('Group not found');
  if (TERMINAL_STATUS.includes(group.status)) throw ApiError.badRequest('This group is closed; no further participation is allowed');
  if (!(await isActiveMember(req.params.id, req.user._id))) {
    throw ApiError.forbidden('Only active group members can post');
  }
  if (type === 'announcement') {
    const membership = await GroupMember.findOne({ group: req.params.id, user: req.user._id }).lean();
    if (membership?.role !== 'creator') throw ApiError.forbidden('Only the group creator can post announcements');
  }
  const message = await GroupMessage.create({
    group: req.params.id,
    author: req.user._id,
    authorName: req.user.name,
    type,
    text,
  });
  return created(res, { message }, 'Posted successfully');
});

const cancelByCreator = asyncHandler(async (req, res) => {
  const group = await Group.findById(req.params.id);
  if (!group) throw ApiError.notFound('Group not found');
  if (String(group.createdBy) !== String(req.user._id)) throw ApiError.forbidden('Only the creator can cancel this group');
  if (!['forming', 'locked'].includes(group.status)) throw ApiError.badRequest('This group can no longer be cancelled');
  group.status = 'cancelled';
  group.closeReason = 'cancelled_by_creator';
  group.closedAt = new Date();
  await group.save();
  return ok(res, null, 'Group cancelled');
});

module.exports = { create, list, myGroups, getById, join, leave, listMessages, postMessage, cancelByCreator };
