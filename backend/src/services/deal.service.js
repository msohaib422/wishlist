const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const GroupMessage = require('../models/GroupMessage');
const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');
const Purchase = require('../models/Purchase');
const ApiError = require('../utils/ApiError');
const { round2 } = require('../utils/money');

function emptySummary() {
  return {
    totalDeals: 0,
    activeDeals: 0,
    completedDeals: 0,
    closedDeals: 0,
    needsActionDeals: 0,
    pendingConfirmations: 0,
    awaitingEvidence: 0,
    underReview: 0,
    verifiedPurchases: 0,
    totalContractValue: 0,
    verifiedRevenue: 0,
  };
}

function buildPurchaseStats(purchases, memberCount, selectedOffer) {
  let active = 0;
  let pendingConfirmation = 0;
  let awaitingEvidence = 0;
  let underReview = 0;
  let verified = 0;
  let cancelled = 0;
  let totalValue = 0;
  let verifiedValue = 0;

  for (const p of purchases) {
    const amt = Number(p.totalAmount || 0);
    if (p.status === 'cancelled') {
      cancelled += 1;
      continue;
    }
    active += 1;
    totalValue += amt;
    if (p.status === 'pending_dealer_confirmation') pendingConfirmation += 1;
    else if (p.status === 'confirmed') awaitingEvidence += 1;
    else if (p.status === 'evidence_submitted' || p.status === 'under_verification') underReview += 1;
    else if (p.status === 'verified') {
      verified += 1;
      verifiedValue += amt;
    }
  }

  const members = Number(memberCount || 0);
  const notInitiated = Math.max(0, members - active);
  const needsDealerAction = pendingConfirmation + awaitingEvidence;
  const unitPrice = Number(selectedOffer?.finalPrice || 0);
  const potentialValue = round2(unitPrice * members);

  return {
    total: purchases.length,
    active,
    pendingConfirmation,
    awaitingEvidence,
    underReview,
    verified,
    cancelled,
    notInitiated,
    needsDealerAction,
    totalValue: round2(totalValue),
    verifiedValue: round2(verifiedValue),
    potentialValue,
    fulfillmentPercent: members > 0 ? Math.min(100, Math.round((verified / members) * 100)) : 0,
    initiatedPercent: members > 0 ? Math.min(100, Math.round((active / members) * 100)) : 0,
  };
}

function matchesSearch(deal, rawSearch) {
  const term = String(rawSearch || '').trim().toLowerCase();
  if (!term) return true;
  const haystacks = [
    deal.title,
    deal.city,
    deal.state,
    deal.vehicle?.model,
    deal.vehicle?.variant,
    deal.vehicle?.manufacturer?.name,
    deal.createdBy?.name,
  ];
  return haystacks.some((h) => h && String(h).toLowerCase().includes(term));
}

function matchesStatus(deal, status) {
  if (!status || status === 'all') return true;
  if (status === 'needs_action') return (deal.purchaseStats?.needsDealerAction || 0) > 0;
  if (status === 'closed') return ['cancelled', 'no_deal', 'expired'].includes(deal.status);
  return deal.status === status;
}

function sortDeals(items, sort) {
  const copy = [...items];
  if (sort === 'deadline') {
    copy.sort((a, b) => {
      const da = a.purchaseDeadline ? new Date(a.purchaseDeadline).getTime() : Number.MAX_SAFE_INTEGER;
      const db = b.purchaseDeadline ? new Date(b.purchaseDeadline).getTime() : Number.MAX_SAFE_INTEGER;
      return da - db;
    });
  } else if (sort === 'value_desc') {
    copy.sort((a, b) => (b.purchaseStats?.potentialValue || 0) - (a.purchaseStats?.potentialValue || 0));
  } else if (sort === 'needs_action') {
    copy.sort(
      (a, b) =>
        (b.purchaseStats?.needsDealerAction || 0) - (a.purchaseStats?.needsDealerAction || 0) ||
        new Date(b.selectedAt || b.createdAt).getTime() - new Date(a.selectedAt || a.createdAt).getTime()
    );
  } else {
    copy.sort(
      (a, b) =>
        new Date(b.selectedAt || b.createdAt).getTime() - new Date(a.selectedAt || a.createdAt).getTime()
    );
  }
  return copy;
}

/** List all won deals for a dealer with live purchase progress, summary KPIs, filtering, and pagination. */
async function listDealerDeals(dealerId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 12));

  const offerIds = (await DealerOffer.find({ dealer: dealerId }).select('_id').lean()).map((o) => o._id);
  if (!offerIds.length) {
    return {
      items: [],
      summary: emptySummary(),
      meta: { page, limit, total: 0, totalPages: 1, hasNext: false, hasPrev: false },
    };
  }

  const groups = await Group.find({ selectedOffer: { $in: offerIds }, isDeleted: { $ne: true } })
    .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } })
    .populate({ path: 'createdBy', select: 'name city state' })
    .populate({ path: 'selectedOffer' })
    .sort({ selectedAt: -1, createdAt: -1 })
    .lean();

  if (!groups.length) {
    return {
      items: [],
      summary: emptySummary(),
      meta: { page, limit, total: 0, totalPages: 1, hasNext: false, hasPrev: false },
    };
  }

  const groupIds = groups.map((g) => g._id);
  const [memberRows, purchases] = await Promise.all([
    GroupMember.aggregate([
      { $match: { group: { $in: groupIds }, status: 'active' } },
      { $group: { _id: '$group', count: { $sum: 1 } } },
    ]),
    Purchase.find({ group: { $in: groupIds }, dealer: dealerId })
      .select('group status totalAmount quantity')
      .lean(),
  ]);

  const memberCountMap = new Map(memberRows.map((r) => [String(r._id), r.count]));
  const purchasesByGroup = new Map();
  for (const p of purchases) {
    const key = String(p.group);
    if (!purchasesByGroup.has(key)) purchasesByGroup.set(key, []);
    purchasesByGroup.get(key).push(p);
  }

  const summary = emptySummary();
  const enriched = groups.map((g) => {
    const gid = String(g._id);
    const liveMemberCount = memberCountMap.has(gid) ? memberCountMap.get(gid) : g.memberCount || 0;
    const groupPurchases = purchasesByGroup.get(gid) || [];
    const purchaseStats = buildPurchaseStats(groupPurchases, liveMemberCount, g.selectedOffer);

    summary.totalDeals += 1;
    if (g.status === 'deal_selected') summary.activeDeals += 1;
    else if (g.status === 'completed') summary.completedDeals += 1;
    else if (['cancelled', 'no_deal', 'expired'].includes(g.status)) summary.closedDeals += 1;

    if (purchaseStats.needsDealerAction > 0) summary.needsActionDeals += 1;
    summary.pendingConfirmations += purchaseStats.pendingConfirmation;
    summary.awaitingEvidence += purchaseStats.awaitingEvidence;
    summary.underReview += purchaseStats.underReview;
    summary.verifiedPurchases += purchaseStats.verified;
    if (!['cancelled', 'no_deal', 'expired'].includes(g.status)) {
      summary.totalContractValue = round2(summary.totalContractValue + purchaseStats.potentialValue);
    }
    summary.verifiedRevenue = round2(summary.verifiedRevenue + purchaseStats.verifiedValue);

    return {
      ...g,
      memberCount: liveMemberCount,
      purchaseStats,
    };
  });

  const filtered = sortDeals(
    enriched.filter((d) => matchesStatus(d, query.status) && matchesSearch(d, query.search)),
    query.sort
  );

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const items = filtered.slice(start, start + limit);

  return {
    items,
    summary,
    meta: {
      page: safePage,
      limit,
      total,
      totalPages,
      hasNext: safePage * limit < total,
      hasPrev: safePage > 1,
    },
  };
}

/** Detailed deal workspace payload for a single group won by this dealer. */
async function getDealerDealDetail(dealerId, groupId) {
  const group = await Group.findOne({ _id: groupId, isDeleted: { $ne: true } })
    .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } })
    .populate({ path: 'createdBy', select: 'name city state' })
    .lean();

  if (!group) throw ApiError.notFound('Deal group not found');
  if (!group.selectedOffer) throw ApiError.notFound('No winning deal has been selected for this group');

  const selectedOffer = await DealerOffer.findById(group.selectedOffer).lean();
  if (!selectedOffer || String(selectedOffer.dealer) !== String(dealerId)) {
    throw ApiError.forbidden('This deal does not belong to your dealership');
  }

  const [revisions, activeMembers, purchases, messages] = await Promise.all([
    OfferRevision.find({ offer: selectedOffer._id })
      .populate('submittedBy', 'name')
      .sort({ revisionNumber: 1 })
      .lean(),
    GroupMember.find({ group: group._id, status: 'active' })
      .populate('user', 'name city state')
      .sort({ joinedAt: 1 })
      .lean(),
    Purchase.find({ group: group._id, dealer: dealerId })
      .populate('buyer', 'name email phone city state')
      .populate('invoice', 'invoiceNumber paymentStatus totalPayable generatedAt')
      .sort({ createdAt: -1 })
      .lean(),
    GroupMessage.find({ group: group._id }).sort({ createdAt: 1 }).limit(100).lean(),
  ]);

  const purchaseByBuyer = new Map();
  for (const p of purchases) {
    const bid = String(p.buyer?._id || p.buyer);
    const existing = purchaseByBuyer.get(bid);
    if (!existing || (existing.status === 'cancelled' && p.status !== 'cancelled')) {
      purchaseByBuyer.set(bid, p);
    }
  }

  const members = activeMembers.map((m) => {
    const uid = String(m.user?._id || m.user);
    const p = purchaseByBuyer.get(uid) || null;
    return {
      _id: m._id,
      role: m.role,
      joinedAt: m.joinedAt,
      user: m.user,
      purchaseId: p ? p._id : null,
      purchaseStatus: p ? p.status : null,
    };
  });

  const notInitiatedMembers = members.filter((m) => !m.purchaseId || m.purchaseStatus === 'cancelled');
  const memberCount = activeMembers.length;
  const purchaseStats = buildPurchaseStats(purchases, memberCount, selectedOffer);

  return {
    group: { ...group, memberCount },
    selectedOffer,
    revisions,
    purchases,
    members,
    notInitiatedMembers,
    purchaseStats,
    messages,
  };
}

module.exports = { listDealerDeals, getDealerDealDetail, buildPurchaseStats };
