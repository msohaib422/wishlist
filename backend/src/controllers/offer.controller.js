const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const DealerOffer = require('../models/DealerOffer');
const SavedGroup = require('../models/SavedGroup');
const OfferRevision = require('../models/OfferRevision');
const ApiError = require('../utils/ApiError');
const { ok, created, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { submitOffer, reviseOffer, compareOffers, notifyAdmins } = require('../services/offer.service');
const { listOpportunities, opportunityDetail } = require('../services/eligibleGroups.service');
const { activeMemberIds } = require('../services/voting.service');
const { notifyMany } = require('../services/notification.service');

/**
 * Dealer opportunity discovery. Only locked groups with target reached and an
 * open quotation window are returned in the default (active) view.
 * Search, filters and sorting are applied against real database records.
 */
const eligibleGroups = asyncHandler(async (req, res) => {
  const result = await listOpportunities({ dealer: req.dealer, query: req.query || {} });
  return ok(res, result);
});

/**
 * Read-only discovery for dealers whose verification is still pending.
 * Same marketplace data, but no submission action is possible until verified.
 */
const eligiblePreview = asyncHandler(async (req, res) => {
  const result = await listOpportunities({ dealer: req.dealer, query: req.query || {} });
  return ok(res, { ...result, preview: true });
});

/** Group-level detail for the opportunity marketplace (no member privacy data). */
const eligibleGroupDetail = asyncHandler(async (req, res) => {
  const detail = await opportunityDetail({ groupId: req.params.groupId, dealer: req.dealer });
  if (!detail) throw ApiError.notFound('This opportunity is no longer available for quotations');
  return ok(res, { opportunity: detail });
});

/** Bookmarked opportunities, persisted in the database. */
const savedGroups = asyncHandler(async (req, res) => {
  const result = await listOpportunities({ dealer: req.dealer, query: { view: 'saved', sort: 'newest' } });
  return ok(res, { items: result.items, summary: result.summary });
});

const saveGroup = asyncHandler(async (req, res) => {
  const exists = await Group.exists({ _id: req.params.groupId, isDeleted: { $ne: true } });
  if (!exists) throw ApiError.notFound('Group not found');
  await SavedGroup.findOneAndUpdate(
    { dealer: req.dealer._id, group: req.params.groupId },
    { $setOnInsert: { dealer: req.dealer._id, group: req.params.groupId } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return ok(res, { saved: true }, 'Opportunity saved');
});

const unsaveGroup = asyncHandler(async (req, res) => {
  await SavedGroup.deleteOne({ dealer: req.dealer._id, group: req.params.groupId });
  return ok(res, { saved: false }, 'Opportunity removed from saved');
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
  const offerIds = (await DealerOffer.find({ dealer: req.dealer._id }).select('_id').lean()).map((o) => o._id);
  const items = await Group.find({ selectedOffer: { $in: offerIds } })
    .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } })
    .sort({ selectedAt: -1 })
    .lean();
  return ok(res, { items });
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

module.exports = {
  eligibleGroups, eligiblePreview, eligibleGroupDetail, savedGroups, saveGroup, unsaveGroup,
  submit, myOffers, getOffer, revise, withdraw, compare, selectedDeals,
};
