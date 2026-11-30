const mongoose = require('mongoose');
const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const Dealer = require('../models/Dealer');
const ApiError = require('../utils/ApiError');
const { ok, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { audit } = require('../utils/audit');
const { notify, notifyMany } = require('../services/notification.service');
const { notifyAdmins } = require('../services/offer.service');
const adminQuotations = require('../services/adminQuotations.service');
const { activeMemberIds } = require('../services/voting.service');

const list = asyncHandler(async (req, res) => {
  const result = await adminQuotations.listQuotations(req.query || {});
  return paginated(res, { items: result.items, page: result.page, limit: result.limit, total: result.total });
});

const overview = asyncHandler(async (_req, res) => ok(res, { overview: await adminQuotations.quotationOverview() }));

const analytics = asyncHandler(async (req, res) => ok(res, { analytics: await adminQuotations.analytics(req.query || {}) }));

const get = asyncHandler(async (req, res) => {
  const data = await adminQuotations.getQuotation(req.params.id);
  if (!data) throw ApiError.notFound('Quotation not found');
  return ok(res, data);
});

const revisions = asyncHandler(async (req, res) => {
  const offer = await DealerOffer.findById(req.params.id).select('_id').lean();
  if (!offer) throw ApiError.notFound('Quotation not found');
  const items = await OfferRevision.find({ offer: offer._id }).sort({ revisionNumber: 1 }).lean();
  return ok(res, { revisions: items, currentRevision: items[items.length - 1] || null, count: items.length });
});

const compareRevisions = asyncHandler(async (req, res) => {
  const offer = await DealerOffer.findById(req.params.id).select('_id').lean();
  if (!offer) throw ApiError.notFound('Quotation not found');
  const from = Number(req.params.from);
  const to = Number(req.params.to);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < 1) throw ApiError.badRequest('Revision numbers must be positive integers');
  const result = await adminQuotations.compareRevisions(offer._id, from, to);
  if (!result.a || !result.b) throw ApiError.notFound('One or both revisions were not found');
  return ok(res, result);
});

const activity = asyncHandler(async (req, res) => {
  const events = await adminQuotations.quotationActivity(req.params.id);
  if (events == null) throw ApiError.notFound('Quotation not found');
  return ok(res, { events });
});

function validateOfferId(id) { if (!mongoose.Types.ObjectId.isValid(String(id))) throw ApiError.badRequest('Invalid quotation identifier'); }

const flag = asyncHandler(async (req, res) => {
  validateOfferId(req.params.id);
  const offer = await DealerOffer.findById(req.params.id);
  if (!offer) throw ApiError.notFound('Quotation not found');
  offer.adminFlag = {
    ...(offer.adminFlag?.toObject ? offer.adminFlag.toObject() : (offer.adminFlag || {})),
    active: true,
    category: req.body.category,
    reason: req.body.reason,
    flaggedBy: req.user._id,
    flaggedAt: new Date(),
    resolvedBy: undefined,
    resolvedAt: undefined,
    resolutionNotes: '',
  };
  // flagging NEVER changes quotation lifecycle status
  await offer.save();
  await audit({ actor: req.user._id, action: 'quotation.flagged', targetType: 'DealerOffer', targetId: String(offer._id), metadata: { category: req.body.category, reason: req.body.reason }, ip: req.ip });
  await notifyAdmins({ type: 'quotation_flagged', title: 'Quotation flagged for review', message: `A quotation was flagged: ${req.body.category}.`, data: { offer: String(offer._id), group: String(offer.group) }, link: '/admin/offers' });
  return ok(res, { offer: offer.toObject() }, 'Quotation flagged for review');
});

const resolveFlag = asyncHandler(async (req, res) => {
  validateOfferId(req.params.id);
  const offer = await DealerOffer.findById(req.params.id);
  if (!offer) throw ApiError.notFound('Quotation not found');
  if (!offer.adminFlag?.active) throw ApiError.badRequest('Quotation is not currently flagged');
  const prev = offer.adminFlag.toObject ? offer.adminFlag.toObject() : { ...offer.adminFlag };
  offer.adminFlag = { ...prev, active: false, resolvedBy: req.user._id, resolvedAt: new Date(), resolutionNotes: req.body.resolutionNotes };
  await offer.save();
  await audit({ actor: req.user._id, action: 'quotation.flag_resolved', targetType: 'DealerOffer', targetId: String(offer._id), metadata: { resolutionNotes: req.body.resolutionNotes, previous: prev }, ip: req.ip });
  await notifyAdmins({ type: 'quotation_flag_resolved', title: 'Quotation flag resolved', message: 'A flagged quotation was resolved.', data: { offer: String(offer._id) }, link: '/admin/offers' });
  return ok(res, { offer: offer.toObject() }, 'Flag resolved');
});

const withdraw = asyncHandler(async (req, res) => {
  validateOfferId(req.params.id);
  const offer = await DealerOffer.findById(req.params.id).populate('dealer', 'user businessName').populate('group', 'title status isDeleted _id');
  if (!offer) throw ApiError.notFound('Quotation not found');
  // explicit confirmation + reason enforced by validation; no hard delete; no arbitrary status
  if (!['active', 'expired'].includes(offer.status)) throw ApiError.badRequest('Only active or expired quotations can be administratively withdrawn');
  if (offer.group?.isDeleted || ['cancelled', 'completed', 'no_deal', 'expired'].includes(offer.group?.status)) {
    throw ApiError.badRequest('This group is closed; quotations cannot be modified');
  }
  const previousStatus = offer.status;
  offer.status = 'withdrawn';
  offer.withdrawnByType = 'admin';
  offer.withdrawnBy = req.user._id;
  offer.withdrawnReason = req.body.reason;
  offer.withdrawnAt = new Date();
  await offer.save();
  await audit({ actor: req.user._id, action: 'quotation.admin_withdrawn', targetType: 'DealerOffer', targetId: String(offer._id), metadata: { reason: req.body.reason, previousStatus }, ip: req.ip });

  const groupId = offer.group?._id || offer.group;
  const dealerUser = offer.dealer?.user;
  if (dealerUser) {
    await notify(dealerUser, { type: 'quotation_admin_withdrawn', title: 'Quotation withdrawn by administrator', message: `An administrator withdrew your quotation for "${offer.group?.title || 'a group'}". Reason: ${req.body.reason}`, data: { offer: String(offer._id), group: String(groupId) }, link: '/dealer/offers' });
  }
  await notifyMany(await activeMemberIds(groupId), { type: 'offer_withdrawn', title: 'Quotation withdrawn', message: `A quotation for "${offer.group?.title || 'a group'}" was withdrawn.`, data: { offer: String(offer._id), group: String(groupId) }, link: `/groups/${groupId}/offers` });
  await notifyAdmins({ type: 'quotation_admin_withdrawn', title: 'Quotation administratively withdrawn', message: `A quotation was withdrawn. Reason: ${req.body.reason}`, data: { offer: String(offer._id), group: String(groupId) }, link: '/admin/offers' });
  return ok(res, { offer: offer.toObject() }, 'Quotation withdrawn');
});

const compareAdminQuotations = asyncHandler(async (req, res) => {
  const idsRaw = (req.query.offerIds || req.query.ids || '').toString().split(',').map((s) => s.trim()).filter(Boolean);
  const groupId = req.query.groupId ? String(req.query.groupId) : null;
  if (idsRaw.length < 2) throw ApiError.badRequest('Select at least two quotations to compare');
  for (const id of idsRaw) if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid quotation identifier');
  const offers = await DealerOffer.find({ _id: { $in: idsRaw } })
    .populate(adminQuotations.OFFER_POPULATE)
    .lean();
  if (offers.length !== idsRaw.length) throw ApiError.notFound('One or more quotations were not found');
  const enriched = offers.map((o) => ({ ...o, totalPayableInfo: adminQuotations.totalPayableInfo(o), currentRevision: (o.revisionCount || 0) + 1 }));
  // order like requested
  enriched.sort((a, b) => idsRaw.indexOf(String(a._id)) - idsRaw.indexOf(String(b._id)));

  const groups = new Set(enriched.map((o) => String(o.group?._id || o.group)));
  if (groupId) { if (groups.size !== 1 || !groups.has(String(groupId))) throw ApiError.badRequest('Quotations must belong to the requested group'); }
  const vehicleKeys = new Set(enriched.map((o) => `${o.group?.vehicle?._id || ''}|${o.group?.vehicle?.variant || ''}`));
  const currencies = new Set(enriched.map((o) => o.currency || 'PKR'));
  const warnings = [];
  if (groups.size !== 1) warnings.push('Quotations belong to different buying groups; comparison is informational only.');
  if (vehicleKeys.size !== 1) warnings.push('Quotations are not for the same vehicle variant; do not treat them as identical.');
  if (currencies.size !== 1) warnings.push('Different currencies; no conversion is applied.');
  const fields = ['finalPrice', 'discount', 'deliveryDays', 'onRoadPrice', 'totalPayable', 'warranty', 'freeServices', 'expiresAt', 'priceType', 'availability', 'financingAvailability'];
  for (const f of fields) {
    if (enriched.some((o) => o[f] === undefined || o[f] === null || o[f] === '')) { warnings.push(`Some quotations have ${f} unavailable; missing data is not treated as zero.`); }
  }
  const metrics = ['finalPrice', 'discount', 'deliveryDays', 'onRoadPrice', 'bookingAmount', 'taxes', 'registrationCharges', 'insuranceCharges', 'deliveryCharges', 'otherMandatoryCharges', 'optionalCharges', 'totalPayable'];
  const differences = metrics.map((field) => ({ field, values: enriched.map((o) => ({ offerId: String(o._id), dealer: o.dealer?.businessName || 'Dealer', value: o[field] ?? null })), differ: new Set(enriched.map((o) => JSON.stringify(o[field] ?? null))).size > 1 })).filter((d) => d.differ);

  return res.status(200).json({
    success: true,
    data: {
      offers: enriched,
      groupId: groups.size === 1 ? [...groups][0] : null,
      directlyComparable: warnings.length === 0,
      warnings,
      differences,
      readOnly: true,
      note: 'Comparison is read-only. The cheapest quotation is not automatically labelled best; delivery, mandatory charges, warranty, after-sales, validity and conditions must be considered.',
    },
  });
});

module.exports = { list, overview, analytics, get, revisions, compareRevisions, activity, flag, resolveFlag, withdraw, compareAdminQuotations };
