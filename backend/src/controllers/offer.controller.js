const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');
const ApiError = require('../utils/ApiError');
const { ok, created, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { submitOffer, reviseOffer, compareOffers, notifyAdmins } = require('../services/offer.service');
const { listDealerDeals, getDealerDealDetail } = require('../services/deal.service');
const { activeMemberIds } = require('../services/voting.service');
const { notifyMany } = require('../services/notification.service');

const eligibleGroups = asyncHandler(async (req, res) => {
  const now = new Date();
  // Buyer-created groups start as 'forming' (no quoteDeadline yet) and only get a
  // quoteDeadline when they lock. Return both phases so new groups are visible to
  // dealers immediately, while still hiding closed/expired quotation windows.
  const groups = await Group.find({
    isDeleted: { $ne: true },
    $or: [
      { status: 'forming', joinDeadline: { $gt: now } },
      { status: 'locked', quoteDeadline: { $gt: now } },
    ],
  })
    .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } })
    .sort({ quoteDeadline: 1 })
    .lean();

  const mine = await DealerOffer.find({ dealer: req.dealer._id }).select('group').lean();
  const offered = new Set(mine.map((o) => String(o.group)));
  const items = await Promise.all(groups.map(async (g) => {
    const memberCount = await GroupMember.countDocuments({ group: g._id, status: 'active' });
    const deadline = g.quoteDeadline || g.joinDeadline;
    return {
      ...g,
      memberCount,
      alreadyOffered: offered.has(String(g._id)),
      progressPercent: g.targetSize ? Math.min(100, Math.round((memberCount / g.targetSize) * 100)) : 0,
      timeLeftHours: deadline ? Math.max(0, Math.round((deadline.getTime() - now.getTime()) / 3600000)) : 0,
    };
  }));
  return ok(res, { items });
});

const submit = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.groupId, isDeleted: { $ne: true } });
  if (!group) throw ApiError.notFound('Group not found');
  if (group.status !== 'locked') throw ApiError.badRequest('Quotations are only accepted for locked groups');
  if (!group.quoteDeadline || group.quoteDeadline.getTime() <= Date.now()) {
    throw ApiError.badRequest('The quotation window for this group has closed');
  }
  const offer = await submitOffer({ group, dealer: req.dealer, user: req.user, data: req.body });
  return created(res, { offer }, 'Quotation submitted successfully');
});

const myOffers = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = { dealer: req.dealer._id };
  if (q.status) filter.status = q.status;
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    DealerOffer.find(filter)
      .populate({ path: 'group', populate: { path: 'vehicle', populate: { path: 'manufacturer', select: 'name' } } })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    DealerOffer.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
});

const getOffer = asyncHandler(async (req, res) => {
  const offer = await DealerOffer.findById(req.params.id)
    .populate({ path: 'group', populate: { path: 'vehicle', populate: { path: 'manufacturer', select: 'name' } } })
    .populate('dealer')
    .lean();
  if (!offer) throw ApiError.notFound('Offer not found');
  const revisions = await OfferRevision.find({ offer: offer._id }).sort({ revisionNumber: 1 }).lean();
  return ok(res, { offer, revisions });
});

const revise = asyncHandler(async (req, res) => {
  const offer = await DealerOffer.findById(req.params.id).populate('group');
  if (!offer) throw ApiError.notFound('Offer not found');
  if (String(offer.dealer) !== String(req.dealer._id)) throw ApiError.forbidden('This offer does not belong to your dealership');
  if (!['active', 'expired'].includes(offer.status)) throw ApiError.badRequest('A selected or withdrawn offer cannot be revised');
  if (offer.group.isDeleted) throw ApiError.badRequest('This group is no longer active');
  if (offer.group.status !== 'locked') throw ApiError.badRequest('The quotation window is closed for this group');
  if (!offer.group.quoteDeadline || offer.group.quoteDeadline.getTime() <= Date.now()) {
    throw ApiError.badRequest('The quotation window has closed');
  }
  const { changeReason, ...data } = req.body;
  const updated = await reviseOffer({ offer, group: offer.group, user: req.user, data: { ...data, changeReason } });
  return ok(res, { offer: updated }, 'Quotation revised');
});

const withdraw = asyncHandler(async (req, res) => {
  const offer = await DealerOffer.findById(req.params.id).populate('group', 'status isDeleted');
  if (!offer) throw ApiError.notFound('Offer not found');
  if (String(offer.dealer) !== String(req.dealer._id)) throw ApiError.forbidden('This offer does not belong to your dealership');
  if (!['active', 'expired'].includes(offer.status)) throw ApiError.badRequest('This offer cannot be withdrawn');
  if (offer.group?.isDeleted || ['cancelled', 'completed', 'no_deal', 'expired'].includes(offer.group?.status)) {
    throw ApiError.badRequest('This group is closed; quotations cannot be modified');
  }
  const previousStatus = offer.status;
  offer.status = 'withdrawn';
  offer.withdrawnByType = 'dealer';
  offer.withdrawnBy = req.user._id;
  offer.withdrawnReason = req.body?.reason || '';
  offer.withdrawnAt = new Date();
  await offer.save();
  const groupId = offer.group?._id || offer.group;
  const payload = { type: 'offer_withdrawn', title: 'Quotation withdrawn', message: `A dealer withdrew a quotation for "${offer.group?.title || 'a group'}".`, data: { group: String(groupId), offer: String(offer._id), withdrawnByType: 'dealer' }, link: `/groups/${groupId}/offers` };
  await notifyMany(await activeMemberIds(groupId), payload);
  await notifyAdmins({ ...payload, type: 'offer_withdrawn', message: `A dealer withdrew a quotation. Previous status: ${previousStatus}.`, link: '/admin/offers' });
  return ok(res, null, 'Offer withdrawn');
});

/** Groups where this dealership's quotation was selected. */
const selectedDeals = asyncHandler(async (req, res) => {
  const result = await listDealerDeals(req.dealer._id, req.query || {});
  return ok(res, result);
});

/** Detailed deal workspace for a single group won by this dealership. */
const getDeal = asyncHandler(async (req, res) => {
  const deal = await getDealerDealDetail(req.dealer._id, req.params.groupId);
  return ok(res, { deal });
});

const compare = asyncHandler(async (req, res) => {
  const group = await Group.findById(req.params.groupId);
  if (!group) throw ApiError.notFound('Group not found');
  if (!['locked', 'voting', 'deal_selected', 'completed'].includes(group.status)) {
    throw ApiError.badRequest('Offers are not available for comparison yet');
  }
  const result = await compareOffers(group._id, req.user?.role === 'dealer');
  return ok(res, { ...result, selectedOffer: group.selectedOffer || null, groupStatus: group.status });
});

module.exports = { eligibleGroups, submit, myOffers, getOffer, revise, withdraw, compare, selectedDeals, getDeal };
