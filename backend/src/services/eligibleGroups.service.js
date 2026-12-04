const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const DealerOffer = require('../models/DealerOffer');
const SavedGroup = require('../models/SavedGroup');
const { effectiveTarget } = require('../utils/membership');

/**
 * Dealer-facing sales opportunity marketplace.
 *
 * Eligibility is deliberately aligned with `offer.controller.submit`:
 *   - group is not deleted
 *   - group is locked (the only state that accepts new quotations)
 *   - a real quotation deadline exists and is still in the future
 *   - the target membership has actually been reached
 *   - group has not been cancelled / closed
 * Forming groups are NOT quoted against and are therefore not opportunities.
 * Closed groups are exposed only in a separate read-only "closed" view.
 */

const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const CLOSING_SOON_MS = 48 * 60 * 60 * 1000;
const CLOSED_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function reference(id) {
  return `EG-${String(id).slice(-6).toUpperCase()}`;
}

/** Vehicle model years are the only condition-like data the catalog stores. */
function conditionOf(year) {
  const y = Number(year);
  if (!Number.isFinite(y) || y < 1990) return { key: 'unspecified', label: 'Not specified' };
  const currentYear = new Date().getFullYear();
  return {
    key: y >= currentYear ? 'current_year' : 'older',
    label: y >= currentYear ? `${y} · current model year` : `${y} model`,
  };
}

function locationOf(group) {
  return [group.city, group.state].filter(Boolean).join(', ') || 'Location not specified';
}

function matches(value, needle) {
  return String(value || '').toLowerCase().includes(String(needle).toLowerCase());
}

async function loadContext(groups, dealer, now) {
  const ids = groups.map((g) => g._id);
  const [memberRows, offerRows, offerCounts, savedRows] = await Promise.all([
    GroupMember.aggregate([
      { $match: { group: { $in: ids }, status: 'active' } },
      { $group: { _id: '$group', count: { $sum: 1 } } },
    ]),
    dealer
      ? DealerOffer.find({ dealer: dealer._id, group: { $in: ids } }).lean()
      : Promise.resolve([]),
    DealerOffer.aggregate([
      { $match: { group: { $in: ids }, status: { $in: ['active', 'selected', 'not_selected'] } } },
      { $group: { _id: '$group', count: { $sum: 1 } } },
    ]),
    dealer
      ? SavedGroup.find({ dealer: dealer._id, group: { $in: ids } }).lean()
      : Promise.resolve([]),
  ]);

  return {
    members: new Map(memberRows.map((r) => [String(r._id), r.count])),
    offers: new Map(offerRows.map((o) => [String(o.group), o])),
    offerCounts: new Map(offerCounts.map((r) => [String(r._id), r.count])),
    saved: new Set(savedRows.map((s) => String(s.group))),
    now,
  };
}

function buildItem(group, ctx, { enforceEligibility = false } = {}) {
  const id = String(group._id);
  const memberCount = ctx.members.get(id) ?? Number(group.memberCount) ?? 0;
  const targetSize = effectiveTarget(group);
  const reachedTarget = memberCount >= targetSize;
  const deadline = group.quoteDeadline || null;
  const deadlineMs = deadline ? new Date(deadline).getTime() : null;
  const nowMs = ctx.now.getTime();
  const windowOpen = Boolean(deadlineMs && deadlineMs > nowMs && group.status === 'locked' && !group.isDeleted);
  const eligible = windowOpen && reachedTarget && Boolean(group.lockedAt);
  if (enforceEligibility && !eligible) return null;

  const offer = ctx.offers.get(id) || null;
  const alreadyOffered = Boolean(offer);
  const closingSoon = windowOpen && deadlineMs - nowMs <= CLOSING_SOON_MS;
  const isNew = Boolean(group.lockedAt && nowMs - new Date(group.lockedAt).getTime() <= NEW_WINDOW_MS);
  const closed = !windowOpen;

  let opportunityStatus = 'open';
  if (closed) opportunityStatus = group.status === 'cancelled' ? 'cancelled' : 'closed';
  else if (alreadyOffered) opportunityStatus = 'quoted';
  else if (closingSoon) opportunityStatus = 'closing_soon';

  const vehicle = group.vehicle || {};
  const specs = [
    vehicle.bodyType ? `${vehicle.bodyType}` : null,
    vehicle.fuelType ? `${vehicle.fuelType}` : null,
    vehicle.transmission ? `${vehicle.transmission}` : null,
    vehicle.seats ? `${vehicle.seats} seats` : null,
    vehicle.engine ? `${vehicle.engine}` : null,
    vehicle.mileage ? `${vehicle.mileage}` : null,
    vehicle.power ? `${vehicle.power}` : null,
  ].filter(Boolean);

  return {
    _id: id,
    reference: reference(id),
    title: group.title,
    groupStatus: group.status,
    status: opportunityStatus, // dealer-facing opportunity status
    isEligible: eligible,
    isNew,
    closingSoon,
    alreadyOffered,
    saved: ctx.saved.has(id),
    createdAt: group.createdAt,
    lockedAt: group.lockedAt || null,
    quoteDeadline: deadline,
    timeLeftHours: deadlineMs ? Math.max(0, Math.round((deadlineMs - nowMs) / 3600000)) : 0,
    closeReason: group.closeReason || '',
    city: group.city || '',
    state: group.state || '',
    location: locationOf(group),
    memberCount,
    targetSize,
    progressPercent: targetSize ? Math.min(100, Math.round((memberCount / targetSize) * 100)) : 0,
    offerCount: ctx.offerCounts.get(id) || 0,
    participation: offer
      ? {
          status: offer.status,
          offerId: String(offer._id),
          finalPrice: offer.finalPrice,
          currency: offer.currency || 'PKR',
          revisionCount: offer.revisionCount || 0,
          submittedAt: offer.createdAt,
        }
      : null,
    vehicle: {
      _id: vehicle._id ? String(vehicle._id) : null,
      manufacturer: vehicle.manufacturer?.name || '',
      manufacturerId: vehicle.manufacturer?._id ? String(vehicle.manufacturer._id) : '',
      model: vehicle.model || '',
      variant: vehicle.variant || '',
      year: vehicle.year || null,
      bodyType: vehicle.bodyType || '',
      fuelType: vehicle.fuelType || '',
      transmission: vehicle.transmission || '',
      seats: vehicle.seats || null,
      engine: vehicle.engine || '',
      mileage: vehicle.mileage || '',
      power: vehicle.power || '',
      exShowroomPrice: vehicle.exShowroomPrice || null,
      features: vehicle.features || [],
      colors: vehicle.colors || [],
      images: vehicle.images || [],
      specs,
      condition: conditionOf(vehicle.year),
    },
    condition: conditionOf(vehicle.year),
    buyerRequirements: {
      description: group.description || '',
      additionalRequirements: group.additionalRequirements || '',
      expectedPurchaseTimeframe: group.expectedPurchaseTimeframe || '',
    },
    delivery: {
      location: locationOf(group),
      city: group.city || '',
      state: group.state || '',
      expectedPurchaseTimeframe: group.expectedPurchaseTimeframe || '',
      additionalRequirements: group.additionalRequirements || '',
    },
  };
}

function baseFilter(view, now) {
  if (view === 'active') {
    return {
      isDeleted: { $ne: true },
      status: 'locked',
      quoteDeadline: { $gt: now },
    };
  }
  if (view === 'closed') {
    return {
      isDeleted: { $ne: true },
      lockedAt: { $exists: true },
      $or: [
        { status: 'locked', quoteDeadline: { $lte: now } },
        { status: { $in: ['voting', 'deal_selected', 'completed', 'no_deal', 'cancelled', 'expired'] } },
      ],
      updatedAt: { $gte: new Date(now.getTime() - CLOSED_WINDOW_MS) },
    };
  }
  // saved: every previously locked group the dealer bookmarked, including closed ones.
  return { isDeleted: { $ne: true }, lockedAt: { $exists: true } };
}

function applyFilters(items, query) {
  const {
    search = '', category = '', brand = '', location = '', condition = '', status = '',
    newOnly = false, quotedOnly = false,
  } = query;
  let result = items;

  if (query.view === 'saved') result = result.filter((i) => i.saved);
  if (search) {
    result = result.filter((i) =>
      [i.reference, i.title, i.vehicle.manufacturer, i.vehicle.model, i.vehicle.variant,
        i.vehicle.year, i.city, i.state, i.location].some((f) => matches(f, search))
    );
  }
  if (category) result = result.filter((i) => matches(i.vehicle.bodyType, category));
  if (brand) result = result.filter((i) => matches(i.vehicle.manufacturer, brand) || i.vehicle.manufacturerId === brand);
  if (location) result = result.filter((i) => matches(i.location, location));
  if (condition) result = result.filter((i) => i.condition.key === condition);
  if (status === 'new') result = result.filter((i) => i.isNew);
  else if (status === 'quoted') result = result.filter((i) => i.alreadyOffered);
  else if (status === 'closing_soon') result = result.filter((i) => i.closingSoon);
  else if (status === 'open') result = result.filter((i) => i.status === 'open');
  if (newOnly) result = result.filter((i) => i.isNew);
  if (quotedOnly) result = result.filter((i) => i.alreadyOffered);

  const sorters = {
    newest: (a, b) => new Date(b.lockedAt || b.createdAt) - new Date(a.lockedAt || a.createdAt),
    oldest: (a, b) => new Date(a.lockedAt || a.createdAt) - new Date(b.lockedAt || b.createdAt),
    closing_soon: (a, b) => (a.quoteDeadline ? new Date(a.quoteDeadline) : Infinity) - (b.quoteDeadline ? new Date(b.quoteDeadline) : Infinity),
    quantity: (a, b) => b.targetSize - a.targetSize || new Date(b.lockedAt || b.createdAt) - new Date(a.lockedAt || a.createdAt),
  };
  return [...result].sort(sorters[query.sort] || sorters.newest);
}

/**
 * Main discovery query. `summary` is always computed from the full active
 * opportunity set (before search/filters) so dashboard metrics stay truthful.
 */
async function listOpportunities({ dealer, query = {} }) {
  const now = new Date();
  const view = ['active', 'closed', 'saved'].includes(query.view) ? query.view : 'active';
  const q = { ...query, view };

  const groups = await Group.find(baseFilter(view, now))
    .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } })
    .lean();

  const ctx = await loadContext(groups, dealer, now);
  const all = groups.map((g) => buildItem(g, ctx, { enforceEligibility: view === 'active' })).filter(Boolean);
  const activeEligible = view === 'active'
    ? all
    : (await loadOpportunities({ dealer, view: 'active', now })).all;

  const summary = {
    total: activeEligible.length,
    newCount: activeEligible.filter((i) => i.isNew && !i.alreadyOffered).length,
    quotedCount: activeEligible.filter((i) => i.alreadyOffered).length,
    savedCount: activeEligible.filter((i) => i.saved).length,
    closingSoonCount: activeEligible.filter((i) => i.closingSoon && !i.alreadyOffered).length,
  };

  return { items: applyFilters(all, q), summary, view };
}

async function loadOpportunities({ dealer, view, now }) {
  const groups = await Group.find(baseFilter(view, now))
    .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } })
    .lean();
  const ctx = await loadContext(groups, dealer, now);
  return {
    all: groups.map((g) => buildItem(g, ctx, { enforceEligibility: view === 'active' })).filter(Boolean),
  };
}

/** Dealer-safe detail view. Group/member private messages are never returned. */
async function opportunityDetail({ groupId, dealer }) {
  const group = await Group.findOne({ _id: groupId, isDeleted: { $ne: true } })
    .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } })
    .lean();
  if (!group) return null;
  if (!group.lockedAt || ['cancelled', 'expired', 'no_deal'].includes(group.status)) return null;

  const now = new Date();
  const ctx = await loadContext([group], dealer, now);
  const item = buildItem(group, ctx);
  return {
    ...item,
    quotation: {
      deadline: item.quoteDeadline,
      timeLeftHours: item.timeLeftHours,
      canSubmit: item.isEligible && !item.alreadyOffered,
      alreadyOffered: item.alreadyOffered,
      participation: item.participation,
      currency: 'PKR',
    },
  };
}

module.exports = {
  listOpportunities,
  opportunityDetail,
  reference,
  conditionOf,
};
