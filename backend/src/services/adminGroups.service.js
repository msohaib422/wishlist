/**
 * Admin Groups management — data access + activity aggregation.
 *
 * Everything here reads REAL MongoDB records. No synthetic activity is
 * fabricated: lifecycle events are derived only from persisted timestamps /
 * fields on Group + real GroupMember / GroupMessage / OfferRevision / Vote /
 * Purchase / AuditLog documents.
 */
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const GroupMessage = require('../models/GroupMessage');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const Manufacturer = require('../models/Manufacturer');
const Dealer = require('../models/Dealer');
const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');
const Vote = require('../models/Vote');
const Purchase = require('../models/Purchase');
const DealerBilling = require('../models/DealerBilling');
const AuditLog = require('../models/AuditLog');
const { TERMINAL_GROUP_STATUSES } = require('../utils/groupStatus');

/** Fields safe to expose to admins. Never password / tokens / cnic. */
const SAFE_USER_FIELDS = 'name email phone avatar city state verificationStatus isActive createdAt';

const GROUP_POPULATE = [
  { path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } },
  { path: 'createdBy', select: SAFE_USER_FIELDS },
];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* ------------------------------ listing ------------------------------ */

/**
 * Build a Mongo filter combining status + free-text search.
 * Search is case-insensitive + partial, matching:
 *   group title | creator name | vehicle model | vehicle variant | manufacturer name
 */
async function buildAdminGroupFilter({ status, search }) {
  const filter = { isDeleted: { $ne: true } };
  if (status) filter.status = status;

  const term = (search || '').trim();
  if (term) {
    const rx = new RegExp(escapeRegex(term), 'i');

    const [creatorIds, manufacturerIds] = await Promise.all([
      // match creator by name OR email
      User.find({ $or: [{ name: rx }, { email: rx }] }).distinct('_id'),
      Manufacturer.find({ name: rx }).distinct('_id'),
    ]);

    const vehicleOr = [{ model: rx }, { variant: rx }];
    if (manufacturerIds.length) vehicleOr.push({ manufacturer: { $in: manufacturerIds } });
    const vehicleIds = await Vehicle.find({ $or: vehicleOr }).distinct('_id');

    const or = [{ title: rx }];
    if (creatorIds.length) or.push({ createdBy: { $in: creatorIds } });
    if (vehicleIds.length) or.push({ vehicle: { $in: vehicleIds } });
    filter.$or = or;
  }

  return filter;
}

/** Active member counts for a page of groups, in one aggregation. */
async function activeMemberCounts(groupIds) {
  if (!groupIds.length) return new Map();
  const rows = await GroupMember.aggregate([
    { $match: { group: { $in: groupIds }, status: 'active' } },
    { $group: { _id: '$group', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.count]));
}

/** Total membership counts (any status) for a page of groups. */
async function totalMemberCounts(groupIds) {
  if (!groupIds.length) return new Map();
  const rows = await GroupMember.aggregate([
    { $match: { group: { $in: groupIds } } },
    { $group: { _id: '$group', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.count]));
}

function toPlain(doc) {
  return doc && doc.toObject ? doc.toObject() : doc;
}

/* ------------------------------ members ------------------------------ */

function shapeMember(m, createdById) {
  const user = m.user
    ? {
        _id: m.user._id,
        name: m.user.name || '',
        email: m.user.email || '',
        phone: m.user.phone || '',
        avatar: m.user.avatar || { url: '', publicId: '' },
        city: m.user.city || '',
        state: m.user.state || '',
        verificationStatus: m.user.verificationStatus || 'unverified',
        isActive: m.user.isActive !== false,
        createdAt: m.user.createdAt || null,
      }
    : null; // user deleted / unavailable — still surface the membership row

  const isCreator = m.role === 'creator' || (user && createdById && String(user._id) === String(createdById));
  return {
    _id: m._id,
    user,
    role: m.role,
    status: m.status,
    joinedAt: m.joinedAt,
    leftAt: m.leftAt || null,
    isCreator: Boolean(isCreator),
    // Membership itself remains even if the user record is missing.
    userAvailable: Boolean(user),
  };
}

async function listMembers(groupId, createdById) {
  const members = await GroupMember.find({ group: groupId })
    .populate('user', SAFE_USER_FIELDS)
    .sort({ joinedAt: 1, createdAt: 1 })
    .lean();

  const shaped = members.map((m) => shapeMember(m, createdById));
  const overview = {
    total: shaped.length,
    active: shaped.filter((m) => m.status === 'active').length,
    left: shaped.filter((m) => m.status === 'left').length,
    removed: shaped.filter((m) => m.status === 'removed').length,
    creators: shaped.filter((m) => m.isCreator).length,
  };
  return { members: shaped, overview, activeMemberCount: overview.active };
}

/* ------------------------------ activity ------------------------------ */

function pushEvent(events, ev) {
  if (!ev.at) return;
  events.push({
    id: ev.id || `${ev.kind}-${events.length}-${new Date(ev.at).getTime()}`,
    kind: ev.kind,
    at: new Date(ev.at).toISOString(),
    title: ev.title,
    description: ev.description || '',
    actorName: ev.actorName || '',
    actorType: ev.actorType || 'system',
    meta: ev.meta || {},
  });
}

async function namesForUserIds(ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const users = await User.find({ _id: { $in: unique } }).select('name').lean();
  return new Map(users.map((u) => [String(u._id), u.name]));
}

/**
 * Chronological (ascending) activity built from persisted records only.
 */
async function buildActivity(groupInput) {
  const group = toPlain(groupInput);
  const groupId = group._id;
  const events = [];

  const [messages, offers, members, purchases, audits, creatorNames] = await Promise.all([
    GroupMessage.find({ group: groupId }).sort({ createdAt: 1 }).lean(),
    DealerOffer.find({ group: groupId }).lean(),
    GroupMember.find({ group: groupId }).populate('user', 'name').sort({ joinedAt: 1 }).lean(),
    Purchase.find({ group: groupId }).sort({ createdAt: 1 }).lean(),
    AuditLog.find({ targetType: 'Group', targetId: String(groupId) }).sort({ createdAt: 1 }).lean(),
    namesForUserIds([group.createdBy]),
  ]);

  const creatorName = creatorNames.get(String(group.createdBy)) || '';

  /* group creation (persisted timestamp) */
  pushEvent(events, {
    id: `created-${groupId}`,
    kind: 'group_created',
    at: group.createdAt,
    title: 'Group created',
    description: `"${group.title}" was created.`,
    actorName: creatorName,
    actorType: 'creator',
  });

  /* membership events from real GroupMember records */
  for (const m of members) {
    const userName = m.user?.name || 'Unknown user';
    pushEvent(events, {
      id: `member-joined-${m._id}`,
      kind: 'member_joined',
      at: m.joinedAt,
      title: 'Member joined',
      description: `${userName} joined the group${m.role === 'creator' ? ' as creator' : ''}.`,
      actorName: userName,
      actorType: 'member',
      meta: { role: m.role, status: m.status },
    });
    if (m.leftAt) {
      pushEvent(events, {
        id: `member-left-${m._id}`,
        kind: m.status === 'removed' ? 'member_removed' : 'member_left',
        at: m.leftAt,
        title: m.status === 'removed' ? 'Member removed' : 'Member left',
        description: `${userName} ${m.status === 'removed' ? 'was removed from' : 'left'} the group.`,
        actorName: userName,
        actorType: 'member',
      });
    }
  }

  /* persisted group activity feed (user messages + announcements). System
   * events are already covered by persisted timestamps synthesized above;
   * we drop only app-generated system echoes to avoid duplicates. */
  for (const msg of messages) {
    if (msg.type === 'system') continue;
    pushEvent(events, {
      id: `message-${msg._id}`,
      kind: msg.type === 'announcement' ? 'announcement' : 'message',
      at: msg.createdAt,
      title: msg.type === 'announcement' ? 'Announcement' : 'Group message',
      description: msg.text,
      actorName: msg.authorName || '',
      actorType: 'member',
    });
  }

  /* status transitions from persisted timestamps */
  if (group.lockedAt) {
    pushEvent(events, { id: `locked-${groupId}`, kind: 'status_change', at: group.lockedAt, title: 'Target reached', description: 'Group target met; dealer negotiations opened.', meta: { status: 'locked' } });
  }
  if (group.votingOpenedAt) {
    pushEvent(events, { id: `voting-${groupId}`, kind: 'status_change', at: group.votingOpenedAt, title: 'Voting opened', description: `Members can vote on quotations (round ${group.votingRound}).`, meta: { status: 'voting', round: group.votingRound } });
  }
  if (group.selectedAt) {
    pushEvent(events, { id: `selected-${groupId}`, kind: 'status_change', at: group.selectedAt, title: 'Deal selected', description: 'A winning quotation was selected; purchases are in progress.', meta: { status: 'deal_selected', offer: group.selectedOffer ? String(group.selectedOffer) : null } });
  }
  if (group.completedAt) {
    pushEvent(events, { id: `completed-${groupId}`, kind: 'status_change', at: group.completedAt, title: 'Group completed', description: 'All member purchases verified.', meta: { status: 'completed' } });
  }
  if (group.cancelledAt || (group.closedAt && group.status === 'cancelled')) {
    pushEvent(events, {
      id: `cancelled-${groupId}`,
      kind: 'status_change',
      at: group.cancelledAt || group.closedAt,
      title: 'Group cancelled',
      description: group.cancellationReason ? `Cancellation reason: ${group.cancellationReason}` : 'Group was cancelled.',
      actorType: group.cancelledBy ? 'admin' : 'system',
      meta: { status: 'cancelled', closeReason: group.closeReason || '', cancellationReason: group.cancellationReason || '' },
    });
  } else if (group.closedAt) {
    pushEvent(events, {
      id: `closed-${groupId}`,
      kind: 'status_change',
      at: group.closedAt,
      title: 'Group closed',
      description: `Final status: ${group.status}${group.closeReason ? ` (${group.closeReason})` : ''}.`,
      meta: { status: group.status, closeReason: group.closeReason || '' },
    });
  }

  /* dealer quotation activity + immutable revisions */
  const offerIds = offers.map((o) => o._id);
  const dealerIds = offers.map((o) => o.dealer).filter(Boolean);
  const [revisions, dealers, votes, cancellers] = await Promise.all([
    offerIds.length ? OfferRevision.find({ offer: { $in: offerIds } }).sort({ createdAt: 1 }).lean() : [],
    dealerIds.length ? Dealer.find({ _id: { $in: dealerIds } }).select('businessName').lean() : [],
    offerIds.length ? Vote.find({ group: groupId }).sort({ createdAt: 1 }).lean() : [],
    group.cancelledBy ? namesForUserIds([group.cancelledBy]) : new Map(),
  ]);

  const dealerName = new Map(dealers.map((d) => [String(d._id), d.businessName]));
  const offerById = new Map(offers.map((o) => [String(o._id), o]));

  const revisionAuthorNames = await namesForUserIds(revisions.map((r) => r.submittedBy));
  const voterNameMap = await namesForUserIds(votes.map((v) => v.voter));

  for (const rev of revisions) {
    const offer = offerById.get(String(rev.offer));
    const dn = offer ? dealerName.get(String(offer.dealer)) || 'Dealer' : 'Dealer';
    pushEvent(events, {
      id: `revision-${rev._id}`,
      kind: rev.isInitial ? 'quotation_submitted' : 'quotation_revised',
      at: rev.createdAt,
      title: rev.isInitial ? 'Dealer quotation submitted' : `Quotation revised (v${rev.revisionNumber})`,
      description: rev.isInitial
        ? `${dn} submitted a quotation${offer ? ` — final price ${offer.finalPrice}` : ''}.`
        : `${dn} revised quotation to v${rev.revisionNumber}${rev.changeReason ? `: ${rev.changeReason}` : ''}.`,
      actorName: dn || revisionAuthorNames.get(String(rev.submittedBy)) || '',
      actorType: 'dealer',
      meta: { offer: String(rev.offer), revisionNumber: rev.revisionNumber, isInitial: rev.isInitial, finalPrice: rev.snapshot?.finalPrice ?? null },
    });
  }

  /* voting activity */
  for (const v of votes) {
    const offer = offerById.get(String(v.offer));
    const dn = offer ? dealerName.get(String(offer.dealer)) || '' : '';
    pushEvent(events, {
      id: `vote-${v._id}`,
      kind: 'vote_cast',
      at: v.createdAt,
      title: `Vote cast (round ${v.round})`,
      description: `${voterNameMap.get(String(v.voter)) || 'Member'} voted${dn ? ` for ${dn}` : ''}.`,
      actorName: voterNameMap.get(String(v.voter)) || '',
      actorType: 'member',
      meta: { round: v.round, offer: String(v.offer) },
    });
  }

  /* purchase activity (real records + persisted verification timestamps) */
  for (const p of purchases) {
    pushEvent(events, {
      id: `purchase-${p._id}`,
      kind: 'purchase_initiated',
      at: p.createdAt,
      title: 'Purchase initiated',
      description: `A member purchase was created (status: ${p.status}).`,
      actorType: 'member',
      meta: { purchase: String(p._id), status: p.status, totalAmount: p.totalAmount },
    });
    if (p.verifiedAt) {
      pushEvent(events, { id: `purchase-verified-${p._id}`, kind: 'purchase_verified', at: p.verifiedAt, title: 'Purchase verified', description: 'Purchase verified by administrator.', meta: { purchase: String(p._id) } });
    }
    if (p.cancelledAt) {
      pushEvent(events, { id: `purchase-cancelled-${p._id}`, kind: 'purchase_cancelled', at: p.cancelledAt, title: 'Purchase cancelled', description: p.cancelReason || 'Purchase cancelled.', meta: { purchase: String(p._id) } });
    }
  }

  /* administrative activity history (AuditLog) */
  const cancelNames = await cancellers;
  const auditActorNames = await namesForUserIds(audits.map((a) => a.actor));
  for (const a of audits) {
    pushEvent(events, {
      id: `audit-${a._id}`,
      kind: 'admin_action',
      at: a.createdAt,
      title: a.action,
      description: a.metadata?.reason ? `Reason: ${a.metadata.reason}` : '',
      actorName: auditActorNames.get(String(a.actor)) || cancelNames.get(String(a.actor)) || '',
      actorType: 'admin',
      meta: a.metadata || {},
    });
  }

  events.sort((x, y) => new Date(x.at) - new Date(y.at));
  return events;
}

/* ----------------------- associated-record counts ----------------------- */

async function associatedRecordCounts(groupId) {
  const [members, offers, votes, purchases, revisions, billing, messages] = await Promise.all([
    GroupMember.countDocuments({ group: groupId }),
    DealerOffer.countDocuments({ group: groupId }),
    Vote.countDocuments({ group: groupId }),
    Purchase.countDocuments({ group: groupId }),
    OfferRevision.countDocuments({ offer: { $in: await DealerOffer.distinct('_id', { group: groupId }) } }),
    DealerBilling.countDocuments({ group: groupId }),
    GroupMessage.countDocuments({ group: groupId }),
  ]);
  return { members, offers, votes, purchases, revisions, billing, messages };
}

/* --------------------------- editable policy --------------------------- */

/** Server-computed editability so the UI can disable + explain. */
function editableFields(group, activeMemberCount) {
  const notDeleted = !group.isDeleted;
  const status = group.status;
  const recruiting = status === 'forming';
  return {
    title: notDeleted,
    description: notDeleted,
    city: notDeleted,
    state: notDeleted,
    expectedPurchaseTimeframe: notDeleted,
    additionalRequirements: notDeleted,
    joinDeadline: notDeleted && recruiting,
    targetSize: notDeleted && !TERMINAL_GROUP_STATUSES.includes(status),
    minMembers: notDeleted && !TERMINAL_GROUP_STATUSES.includes(status),
    maxCapacity: notDeleted && !TERMINAL_GROUP_STATUSES.includes(status),
    maxCapacityUnlimited: notDeleted && !TERMINAL_GROUP_STATUSES.includes(status),
    // immutable + never editable through this API:
    vehicle: false,
    status: false,
    activeMemberCount,
  };
}

module.exports = {
  SAFE_USER_FIELDS,
  GROUP_POPULATE,
  TERMINAL_GROUP_STATUSES,
  escapeRegex,
  buildAdminGroupFilter,
  activeMemberCounts,
  totalMemberCounts,
  listMembers,
  buildActivity,
  associatedRecordCounts,
  editableFields,
};
