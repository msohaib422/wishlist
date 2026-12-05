const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const DealerOffer = require('../models/DealerOffer');
const SavedGroup = require('../models/SavedGroup');
const OfferRevision = require('../models/OfferRevision');
const ApiError = require('../utils/ApiError');
const { ok, created, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { submitOffer, reviseOffer, compareOffers, notifyAdmins, expireOffers } = require('../services/offer.service');
const { listOpportunities, opportunityDetail, reference } = require('../services/eligibleGroups.service');
const { listDealerDeals, getDealerDealDetail } = require('../services/deal.service');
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

/** Dealer-owned quotations with real metrics, search, filters and sorting. */
const myOffers = asyncHandler(async (req, res) => {
  // Keep stored statuses in sync with their validity window, using the
  // established offer lifecycle service (same logic used by admin reads).
  await expireOffers();
  const q = req.query || {};
  const all = await DealerOffer.find({ dealer: req.dealer._id, archived: { $ne: true } })
    .populate({ path: 'group', populate: { path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } } })
    .lean();

  const revisions = await OfferRevision.find({ offer: { $in: all.map((o) => o._id) } })
    .sort({ revisionNumber: 1 }).lean();
  const lastRevisionAt = new Map();
  for (const r of revisions) lastRevisionAt.set(String(r.offer), r.createdAt);

  const summary = { total: all.length, active: 0, selected: 0, not_selected: 0, withdrawn: 0, expired: 0 };
  for (const o of all) if (Object.prototype.hasOwnProperty.call(summary, o.status)) summary[o.status] += 1;
  summary.withdrawnOrExpired = summary.withdrawn + summary.expired;

  let items = all.map((o) => ({
    ...o,
    reference: `Q-${String(o._id).slice(-6).toUpperCase()}`,
    groupReference: o.group ? reference(o.group._id) : '',
    lastRevisionAt: lastRevisionAt.get(String(o._id)) || o.createdAt,
  }));

  if (q.status === 'closed') items = items.filter((o) => ['withdrawn', 'expired'].includes(o.status));
  else if (q.status && q.status !== 'all') items = items.filter((o) => o.status === q.status);
  if (q.search) {
    const needle = String(q.search).toLowerCase();
    items = items.filter((o) => [
      o.group?.title,
      o.group?.description,
      o.groupReference,
      o.group?.vehicle?.manufacturer?.name,
      o.group?.vehicle?.model,
      o.group?.vehicle?.variant,
    ].some((field) => String(field || '').toLowerCase().includes(needle)));
  }

  const sorters = {
    newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    oldest: (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
    price_high: (a, b) => b.finalPrice - a.finalPrice,
    price_low: (a, b) => a.finalPrice - b.finalPrice,
    revised: (a, b) => new Date(b.lastRevisionAt || b.createdAt) - new Date(a.lastRevisionAt || a.createdAt),
  };
  items.sort(sorters[q.sort] || sorters.newest);

  const page = Number(q.page) || 1;
  const limit = Number(q.limit) || 12;
  const total = items.length;
  return paginated(res, {
    items: items.slice((page - 1) * limit, page * limit),
    page, limit, total, summary,
  });
});

const getOffer = asyncHandler(async (req, res) => {
  const offer = await DealerOffer.findById(req.params.id)
    .populate({ path: 'group', populate: { path: 'vehicle', populate: { path: 'manufacturer', select: 'name' } } })
    .populate('dealer')
    .lean();
  if (!offer) throw ApiError.notFound('Offer not found');
  if (String(offer.dealer?._id || offer.dealer) !== String(req.dealer._id)) {
    throw ApiError.forbidden('This quotation does not belong to your dealership');
  }
  const revisions = await OfferRevision.find({ offer: offer._id }).sort({ revisionNumber: 1 }).lean();
  // Stable, explicitly serialised brand for dealer-facing detail views: the
  // populated manufacturer may be an object while older records hold a string.
  const brand = offer.group?.vehicle?.manufacturer?.name
    || (typeof offer.group?.vehicle?.manufacturer === 'string' ? offer.group.vehicle.manufacturer : '');
  return ok(res, { offer, revisions, brand });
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

/**
 * Dealer "Delete" action: safe archival of one quotation. No revision history,
 * votes or downstream records are removed; the quotation simply leaves the
 * dealer's operational list.
 */
const archive = asyncHandler(async (req, res) => {
  const offer = await DealerOffer.findById(req.params.id);
  if (!offer) throw ApiError.notFound('Quotation not found');
  if (String(offer.dealer) !== String(req.dealer._id)) throw ApiError.forbidden('This quotation does not belong to your dealership');
  if (offer.archived) throw ApiError.conflict('This quotation has already been archived');
  if (offer.status === 'selected') throw ApiError.badRequest('A selected quotation cannot be deleted; withdraw or revise rules still apply');
  const { audit } = require('../utils/audit');
  offer.archived = true;
  offer.archivedBy = req.user._id;
  offer.archivedAt = new Date();
  await offer.save();
  await audit({
    actor: req.user._id,
    action: 'quotation.archived',
    targetType: 'DealerOffer',
    targetId: String(offer._id),
    metadata: { group: String(offer.group), previousStatus: offer.status, reason: req.body?.reason || '' },
    ip: req.ip,
  });
  return ok(res, { offer: { _id: offer._id, archived: true } }, 'Quotation archived. Version history and votes are preserved.');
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

module.exports = {
  eligibleGroups, eligiblePreview, eligibleGroupDetail, savedGroups, saveGroup, unsaveGroup,
  submit, myOffers, getOffer, revise, withdraw, archive, compare, selectedDeals, getDeal,
};
