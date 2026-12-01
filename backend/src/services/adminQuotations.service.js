/**
 * Admin → Quotations oversight service.
 *
 * Reads REAL MongoDB records only. Nothing is fabricated; missing commercial
 * fields are surfaced as not provided. Quotation + revision records are
 * preserved; administrative actions append AuditLog entries. No hard delete.
 */
const mongoose = require('mongoose');
const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const Vehicle = require('../models/Vehicle');
const Manufacturer = require('../models/Manufacturer');
const Dealer = require('../models/Dealer');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const Purchase = require('../models/Purchase');
const Vote = require('../models/Vote');
const { TERMINAL_GROUP_STATUSES } = require('../utils/groupStatus');
const { membershipInfo } = require('../utils/membership');
const { expireOffers } = require('./offer.service');

const OFFER_STATUS = ['active', 'expired', 'withdrawn', 'selected', 'not_selected'];
const GROUP_ACTIVE_STATUSES = ['forming', 'locked', 'voting', 'deal_selected'];

const SAFE_USER_FIELDS = 'name email phone city state isActive verificationStatus createdAt';
const SAFE_DEALER_FIELDS = 'businessName businessType gstin phone address serviceAreas yearsInBusiness website description verificationStatus verificationSubmittedAt reviewedAt rejectionReason rating totalVerifiedSales documents createdAt updatedAt';

const OFFER_POPULATE = [
  {
    path: 'group',
    select: 'title status city state isDeleted createdAt updatedAt memberCount targetSize minMembers maxCapacity maxCapacityUnlimited joinDeadline quoteDeadline voteDeadline purchaseDeadline votingRound selectedOffer selectedAt cancellationReason closedAt',
    populate: [
      { path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } },
      { path: 'createdBy', select: SAFE_USER_FIELDS },
    ],
  },
  { path: 'dealer', select: SAFE_DEALER_FIELDS, populate: { path: 'user', select: SAFE_USER_FIELDS } },
];

const SNAPSHOT_COMPARE_FIELDS = [
  'currency', 'priceType', 'pricePerUnit', 'listPrice', 'originalPrice', 'discount', 'discountPercentage', 'finalPrice', 'onRoadPrice',
  'bookingAmount', 'taxes', 'registrationCharges', 'insuranceCharges', 'deliveryCharges', 'otherMandatoryCharges', 'optionalCharges', 'totalPayable',
  'priceInclusions', 'priceExclusions', 'availability', 'deliveryDays', 'estimatedDeliveryTimeframe', 'expectedDeliveryDate', 'deliveryLocation',
  'deliveryMethod', 'availabilityConfirmationDate', 'deliveryConditions', 'validityDays', 'expiresAt', 'paymentTerms', 'paymentMilestones',
  'acceptedPaymentMethods', 'remainingPaymentRequirements', 'financingAvailability', 'financingConditions', 'warranty', 'manufacturerWarranty',
  'dealerWarranty', 'warrantyDuration', 'warrantyExclusions', 'freeServices', 'servicePackage', 'maintenanceInclusions', 'roadsideAssistance',
  'additionalBenefits', 'minimumGroupSize', 'maximumGroupSize', 'priceChangeConditions', 'cancellationConditions', 'dealerSpecificConditions',
  'extras', 'termsAndConditions', 'message',
];

function escapeRegex(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function isObjectId(v) { return mongoose.Types.ObjectId.isValid(String(v)); }
function hasValue(v) { return v !== undefined && v !== null && v !== ''; }

/** Explicit total payable if provided; otherwise transparent calculation; never silently drops mandatory charges. */
function totalPayableInfo(o) {
  const base = Number(o.finalPrice || 0);
  const mandatory = ['taxes', 'registrationCharges', 'insuranceCharges', 'deliveryCharges', 'otherMandatoryCharges'].reduce((s, k) => s + (Number(o[k]) || 0), 0);
  const explicit = hasValue(o.totalPayable) ? Number(o.totalPayable) : null;
  const onRoad = hasValue(o.onRoadPrice) ? Number(o.onRoadPrice) : null;
  const calculated = base + mandatory;
  // Do not add mandatory charges on top of an explicit total or on-road price.
  const value = explicit ?? onRoad ?? calculated;
  return {
    baseVehiclePrice: base,
    discount: Number(o.discount || 0),
    mandatoryCharges: mandatory,
    optionalCharges: Number(o.optionalCharges || 0),
    totalPayable: value,
    totalPayableSource: explicit != null ? 'explicit_total' : (onRoad != null ? 'on_road_price' : (mandatory ? 'calculated_with_mandatory_charges' : 'base_price_no_extra_charges')),
    currency: o.currency || 'PKR',
    note: 'Purchase workflow uses finalPrice per unit; this total is for oversight and does not create payment processing.',
  };
}

async function matchingVehicleIds(q = {}, searchRx = null) {
  const vehicleOr = [];
  if (searchRx) vehicleOr.push({ model: searchRx }, { variant: searchRx });
  if (q.model) vehicleOr.push({ model: new RegExp(escapeRegex(q.model), 'i') });
  if (q.variant) vehicleOr.push({ variant: new RegExp(escapeRegex(q.variant), 'i') });
  const manufacturerNames = [];
  if (q.manufacturer) manufacturerNames.push(new RegExp(escapeRegex(q.manufacturer), 'i'));
  if (searchRx) manufacturerNames.push(searchRx);
  let manufacturerIds = [];
  if (manufacturerNames.length) {
    manufacturerIds = await Manufacturer.find({ $or: manufacturerNames.map((name) => ({ name })) }).distinct('_id');
  }
  const filter = {};
  if (vehicleOr.length) filter.$or = vehicleOr;
  if (manufacturerIds.length) filter.manufacturer = { $in: manufacturerIds };
  // explicit manufacturer filter must match even if no vehicle-or term
  if (q.manufacturer && !vehicleOr.length && !manufacturerIds.length) return [];
  return Vehicle.find(filter).distinct('_id');
}

async function matchingDealerIds(q = {}, searchRx = null) {
  const dealerOr = [];
  if (q.dealerVerification) dealerOr.push({ verificationStatus: q.dealerVerification });
  if (q.dealer) dealerOr.push({ _id: q.dealer });
  let userIds = [];
  if (searchRx) {
    userIds = await User.find({ role: 'dealer', $or: [{ name: searchRx }, { email: searchRx }] }).distinct('_id');
  }
  const searchOr = [];
  if (searchRx) {
    searchOr.push({ businessName: searchRx });
    if (userIds.length) searchOr.push({ user: { $in: userIds } });
  }
  const filter = {};
  if (dealerOr.length && searchOr.length) filter.$and = [{ $or: dealerOr }, { $or: searchOr }];
  else if (dealerOr.length) filter.$or = dealerOr;
  else if (searchOr.length) filter.$or = searchOr;
  if (q.dealerVerification && !filter.$and) filter.verificationStatus = q.dealerVerification;
  if (q.dealer && !filter.$and) filter._id = q.dealer;
  return Dealer.find(filter).distinct('_id');
}

async function matchingGroupIds(q = {}, searchRx = null) {
  const base = { isDeleted: { $ne: true } };
  if (q.groupStatus) base.status = q.groupStatus;
  if (q.location) {
    const rx = new RegExp(escapeRegex(q.location), 'i');
    base.$or = [{ city: rx }, { state: rx }];
  }
  if (q.activeBuyingGroups === true) base.status = { $in: GROUP_ACTIVE_STATUSES };
  if (q.activeBuyingGroups === false) base.status = { $in: TERMINAL_GROUP_STATUSES };
  if (q.groupId) base._id = q.groupId;

  if (searchRx) {
    const searchOr = [{ title: searchRx }];
    // partial group id match (ObjectId can't regex; use $expr)
    searchOr.push({ $expr: { $regexMatch: { input: { $toString: '$_id' }, regex: searchRx.source, options: 'i' } } });
    const vehicleIds = await matchingVehicleIds({}, searchRx);
    if (vehicleIds.length) searchOr.push({ vehicle: { $in: vehicleIds } });
    const existing = base.$or || [];
    base.$and = [...(base.$and || []), { $or: [...existing, ...searchOr] }];
    delete base.$or;
  }
  return Group.find(base).distinct('_id');
}

async function buildAdminQuotationFilter(q = {}) {
  const filter = { archived: { $ne: true } };
  const and = [];
  if (q.status) filter.status = q.status;
  if (q.flagged === true) filter['adminFlag.active'] = true;
  if (q.flagged === false) filter['adminFlag.active'] = { $ne: true };
  if (q.groupId) and.push({ group: q.groupId });
  if (q.dealer) and.push({ dealer: q.dealer });

  if (hasValue(q.priceMin) || hasValue(q.priceMax)) {
    const fp = {};
    if (hasValue(q.priceMin)) fp.$gte = Number(q.priceMin);
    if (hasValue(q.priceMax)) fp.$lte = Number(q.priceMax);
    and.push({ finalPrice: fp });
  }
  if (hasValue(q.submittedFrom) || hasValue(q.submittedTo)) {
    const ca = {};
    if (hasValue(q.submittedFrom)) ca.$gte = q.submittedFrom;
    if (hasValue(q.submittedTo)) ca.$lte = q.submittedTo;
    and.push({ createdAt: ca });
  }
  if (hasValue(q.validityFrom) || hasValue(q.validityTo)) {
    const ea = {};
    if (hasValue(q.validityFrom)) ea.$gte = q.validityFrom;
    if (hasValue(q.validityTo)) ea.$lte = q.validityTo;
    and.push({ expiresAt: ea });
  }
  if (hasValue(q.deliveryMin) || hasValue(q.deliveryMax)) {
    const dd = {};
    if (hasValue(q.deliveryMin)) dd.$gte = Number(q.deliveryMin);
    if (hasValue(q.deliveryMax)) dd.$lte = Number(q.deliveryMax);
    and.push({ deliveryDays: dd });
  }
  if (q.deliveryTimeframe) {
    const rx = new RegExp(escapeRegex(q.deliveryTimeframe), 'i');
    and.push({ $or: [{ estimatedDeliveryTimeframe: rx }, { deliveryConditions: rx }, { deliveryMethod: rx }] });
  }

  // independent group filters
  if (q.groupStatus || q.location || q.activeBuyingGroups !== undefined || (q.groupId && false)) {
    const gIds = await matchingGroupIds({ groupStatus: q.groupStatus, location: q.location, activeBuyingGroups: q.activeBuyingGroups, groupId: undefined, isDeleted: undefined }, null);
    and.push({ group: { $in: gIds } });
  }

  // independent vehicle filters (vehicle lives on Group)
  if (q.manufacturer || q.model || q.variant) {
    const vIds = await matchingVehicleIds({ manufacturer: q.manufacturer, model: q.model, variant: q.variant });
    const vGroups = await Group.find({ vehicle: { $in: vIds }, isDeleted: { $ne: true } }).distinct('_id');
    and.push({ group: { $in: vGroups } });
  }

  // independent dealer verification filter
  if (q.dealerVerification) {
    const dIds = await Dealer.find({ verificationStatus: q.dealerVerification }).distinct('_id');
    and.push({ dealer: { $in: dIds } });
  }

  // free-text search across group + vehicle + dealer + quotation id (OR within search, AND with filters)
  const term = q.search && q.search.trim() ? q.search.trim() : null;
  const searchRx = term ? new RegExp(escapeRegex(term), 'i') : null;
  if (searchRx) {
    const pattern = escapeRegex(term);
    const searchOr = [];
    const [searchGroupIds, searchDealerIds] = await Promise.all([
      matchingGroupIds({}, searchRx),
      matchingDealerIds({}, searchRx),
    ]);
    if (searchGroupIds.length) searchOr.push({ group: { $in: searchGroupIds } });
    if (searchDealerIds.length) searchOr.push({ dealer: { $in: searchDealerIds } });
    searchOr.push({ $expr: { $regexMatch: { input: { $toString: '$_id' }, regex: pattern, options: 'i' } } });
    and.push({ $or: searchOr });
  }

  if (and.length) filter.$and = and;
  return filter;
}

async function enrich(items) {
  // no sensitive fields; membership counts from real GroupMember records
  const ids = items.map((o) => o.group?._id || o.group).filter(Boolean);
  const counts = new Map();
  if (ids.length) {
    const rows = await GroupMember.aggregate([
      { $match: { group: { $in: ids.map((id) => new mongoose.Types.ObjectId(String(id))) }, status: 'active' } },
      { $group: { _id: '$group', count: { $sum: 1 } } },
    ]);
    for (const r of rows) counts.set(String(r._id), r.count);
  }
  return items.map((o) => {
    const g = o.group || {};
    const active = counts.get(String(g._id || o.group)) ?? 0;
    const m = membershipInfo(g, active);
    return {
      ...o,
      activeMemberCount: active,
      memberCount: active,
      membership: m,
      totalPayableInfo: totalPayableInfo(o),
      flagged: Boolean(o.adminFlag?.active),
      currentRevision: (o.revisionCount || 0) + 1,
      group: g && g._id ? { ...g, activeMemberCount: active, ...membershipInfo(g, active) } : g,
    };
  });
}

async function listQuotations(q = {}) {
  await expireOffers();
  const filter = await buildAdminQuotationFilter(q);
  const page = Number(q.page) || 1;
  const limit = Number(q.limit) || 12;
  const [items, total] = await Promise.all([
    DealerOffer.find(filter)
      .populate(OFFER_POPULATE)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    DealerOffer.countDocuments(filter),
  ]);
  return { items: await enrich(items), page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

async function quotationOverview() {
  await expireOffers();
  const base = { archived: { $ne: true } };
  const [total, active, selected, expired, withdrawn, notSelected, flagged] = await Promise.all([
    DealerOffer.countDocuments(base),
    DealerOffer.countDocuments({ ...base, status: 'active' }),
    DealerOffer.countDocuments({ ...base, status: 'selected' }),
    DealerOffer.countDocuments({ ...base, status: 'expired' }),
    DealerOffer.countDocuments({ ...base, status: 'withdrawn' }),
    DealerOffer.countDocuments({ ...base, status: 'not_selected' }),
    DealerOffer.countDocuments({ ...base, 'adminFlag.active': true }),
  ]);
  return { total, active, selected, expired, withdrawn, notSelected, not_selected: notSelected, flagged, pendingReview: flagged, totalRevisions: await OfferRevision.countDocuments({}) };
}

async function analytics(q = {}) {
  await expireOffers();
  const match = { archived: { $ne: true } };
  if (hasValue(q.from) || hasValue(q.to)) {
    match.createdAt = {};
    if (hasValue(q.from)) match.createdAt.$gte = new Date(q.from);
    if (hasValue(q.to)) match.createdAt.$lte = new Date(q.to);
  }
  const offers = await DealerOffer.find(match).lean();
  const total = offers.length;
  const byStatus = {};
  for (const s of OFFER_STATUS) byStatus[s] = 0;
  for (const o of offers) byStatus[o.status] = (byStatus[o.status] || 0) + 1;

  const groups = new Set(offers.map((o) => String(o.group)));
  const dealers = new Set(offers.map((o) => String(o.dealer)));
  // Never average monetary values across incompatible currencies.
  const currencies = [...new Set(offers.map((o) => o.currency || 'PKR'))];
  const singleCurrency = currencies.length === 1 ? currencies[0] : null;
  const pricedOffers = singleCurrency ? offers : [];
  const prices = pricedOffers.map((o) => Number(o.finalPrice)).filter(Number.isFinite);
  const discounts = pricedOffers.map((o) => Number(o.discount || 0)).filter(Number.isFinite);
  const deliveries = offers.map((o) => Number(o.deliveryDays)).filter(Number.isFinite);
  const selected = byStatus.selected || 0;
  const expired = byStatus.expired || 0;
  const withdrawn = byStatus.withdrawn || 0;

  const dealerCounts = {};
  for (const o of offers) dealerCounts[String(o.dealer)] = (dealerCounts[String(o.dealer)] || 0) + 1;

  // Determine how many distinct vehicles these quotations cover so the UI can
  // warn that cross-vehicle price averages are not a normalized valuation.
  let vehicleCount = 0;
  if (groups.size) {
    const groupRows = await Group.find({ _id: { $in: [...groups].map((id) => new mongoose.Types.ObjectId(String(id))) } }).select('vehicle').lean();
    vehicleCount = new Set(groupRows.map((g) => String(g.vehicle)).filter(Boolean)).size;
  }
  const notes = ['Counts use actual quotation records; revisions are not counted as independent quotations.'];
  if (currencies.length > 1) notes.push(`Monetary averages are withheld: ${currencies.length} currencies are present and no conversion is applied.`);
  if (vehicleCount > 1) notes.push(`Averages span ${vehicleCount} different vehicles; they are not a normalized market valuation.`);

  return {
    totalQuotationsSubmitted: total,
    totalRevisions: await OfferRevision.countDocuments({}),
    averageQuotationsPerGroup: groups.size ? total / groups.size : 0,
    activeDealerParticipation: dealers.size,
    averageFinalPrice: prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null,
    averageDiscount: discounts.length ? discounts.reduce((a, b) => a + b, 0) / discounts.length : null,
    averageDeliveryDays: deliveries.length ? deliveries.reduce((a, b) => a + b, 0) / deliveries.length : null,
    selectedQuotationRate: total ? selected / total : 0,
    expiredRate: total ? expired / total : 0,
    withdrawnRate: total ? withdrawn / total : 0,
    byStatus,
    dealerActivity: Object.entries(dealerCounts).map(([dealer, count]) => ({ dealer, count })).sort((a, b) => b.count - a.count),
    currency: singleCurrency,
    currencies,
    vehicleCount,
    note: notes.join(' '),
  };
}

async function getQuotation(id) {
  await expireOffers();
  const offer = await DealerOffer.findById(id).populate(OFFER_POPULATE).lean();
  if (!offer) return null;
  const revisions = await OfferRevision.find({ offer: offer._id }).sort({ revisionNumber: 1 }).lean();
  const groupId = offer.group?._id || offer.group;
  const activeMemberCount = await GroupMember.countDocuments({ group: groupId, status: 'active' });
  const group = offer.group || {};
  const membership = membershipInfo(group, activeMemberCount);
  const [audit, purchaseCount, voteCount, selected] = await Promise.all([
    AuditLog.find({ targetType: 'DealerOffer', targetId: String(offer._id) }).sort({ createdAt: 1 }).lean(),
    Purchase.countDocuments({ offer: offer._id }),
    Vote.countDocuments({ offer: offer._id }),
    Group.findOne({ _id: groupId, selectedOffer: offer._id }).select('_id status selectedAt').lean(),
  ]);
  return {
    offer: {
      ...offer,
      activeMemberCount,
      memberCount: activeMemberCount,
      membership,
      totalPayableInfo: totalPayableInfo(offer),
      flagged: Boolean(offer.adminFlag?.active),
      currentRevision: (offer.revisionCount || 0) + 1,
      group: { ...group, activeMemberCount, ...membership },
    },
    revisions,
    currentRevision: revisions[revisions.length - 1] || null,
    latestValidRevision: revisions[revisions.length - 1] || null,
    audit,
    purchaseCount,
    voteCount,
    selectedByGroup: Boolean(selected),
    selectedGroupStatus: selected?.status || null,
    selectedAt: offer.selectedAt || selected?.selectedAt || null,
  };
}

function revisionCompare(a, b) {
  const prev = a?.snapshot || {};
  const next = b?.snapshot || {};
  const changes = SNAPSHOT_COMPARE_FIELDS.filter((f) => JSON.stringify(prev[f] ?? null) !== JSON.stringify(next[f] ?? null)).map((field) => ({
    field, previous: prev[field] ?? null, updated: next[field] ?? null,
  }));
  return {
    fromRevision: a?.revisionNumber ?? null,
    toRevision: b?.revisionNumber ?? null,
    previousSubmittedAt: a?.createdAt ?? null,
    updatedSubmittedAt: b?.createdAt ?? null,
    changes,
    changed: changes.length > 0,
  };
}

async function compareRevisions(offerId, fromRev, toRev) {
  const [a, b] = await Promise.all([
    OfferRevision.findOne({ offer: offerId, revisionNumber: Number(fromRev) }).lean(),
    OfferRevision.findOne({ offer: offerId, revisionNumber: Number(toRev) }).lean(),
  ]);
  return { a, b, comparison: revisionCompare(a, b) };
}

async function quotationActivity(offerId) {
  const offer = await DealerOffer.findById(offerId).lean();
  if (!offer) return null;
  const revisions = await OfferRevision.find({ offer: offerId }).sort({ createdAt: 1 }).lean();
  const audit = await AuditLog.find({ targetType: 'DealerOffer', targetId: String(offerId) }).sort({ createdAt: 1 }).lean();
  const actorIds = [...new Set([...revisions.map((r) => r.submittedBy), ...audit.map((a) => a.actor)].filter(Boolean).map(String))];
  const users = actorIds.length ? await User.find({ _id: { $in: actorIds } }).select('name email').lean() : [];
  const nameOf = (id) => users.find((u) => String(u._id) === String(id))?.name || 'Unknown';
  const events = [];
  for (const r of revisions) {
    events.push({
      at: r.createdAt, kind: r.isInitial ? 'quotation_submitted' : 'revision_submitted',
      title: r.isInitial ? 'Initial quotation submitted' : `Revision v${r.revisionNumber} submitted`,
      actor: nameOf(r.submittedBy), actorId: r.submittedBy ? String(r.submittedBy) : null,
      revisionNumber: r.revisionNumber, changeReason: r.changeReason || '',
      snapshot: r.snapshot,
    });
  }
  events.push({ at: offer.createdAt, kind: 'offer_activation', title: 'Offer active', actor: 'system' });
  if (offer.expiresAt) events.push({ at: offer.expiresAt, kind: offer.status === 'expired' ? 'offer_expired' : 'offer_validity_end', title: offer.status === 'expired' ? 'Offer expired' : 'Offer validity ends', actor: 'system' });
  if (offer.withdrawnAt) events.push({ at: offer.withdrawnAt, kind: 'offer_withdrawn', title: offer.withdrawnByType === 'admin' ? 'Administrative withdrawal' : 'Dealer withdrawal', actor: nameOf(offer.withdrawnBy), reason: offer.withdrawnReason || '' });
  if (offer.selectedAt) events.push({ at: offer.selectedAt, kind: 'group_selection', title: 'Quotation selected', actor: 'system' });
  if (offer.status === 'not_selected') events.push({ at: offer.updatedAt, kind: 'group_rejection', title: 'Not selected', actor: 'system' });
  for (const a of audit) events.push({ at: a.createdAt, kind: 'administrative_intervention', title: a.action, actor: nameOf(a.actor), actorId: a.actor ? String(a.actor) : null, metadata: a.metadata || {} });
  return events.sort((x, y) => new Date(x.at) - new Date(y.at));
}

module.exports = {
  OFFER_STATUS, GROUP_ACTIVE_STATUSES, SAFE_USER_FIELDS, SAFE_DEALER_FIELDS, OFFER_POPULATE,
  SNAPSHOT_COMPARE_FIELDS, escapeRegex, totalPayableInfo, buildAdminQuotationFilter,
  listQuotations, quotationOverview, analytics, getQuotation, compareRevisions, quotationActivity, revisionCompare, isObjectId,
};
