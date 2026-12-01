const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const DealerOffer = require('../models/DealerOffer');
const Purchase = require('../models/Purchase');
const GroupMessage = require('../models/GroupMessage');
const { getSetting } = require('./settings.service');
const { effectiveMinMembers } = require('../utils/membership');
const { notifyMany, notify, notifyAdmins } = require('./notification.service');
const { expireOffers } = require('./offer.service');
const { activeMemberIds, finalizeVoting } = require('./voting.service');
const logger = require('../utils/logger');

async function isActiveMember(groupId, userId) {
  const m = await GroupMember.findOne({ group: groupId, user: userId, status: 'active' }).lean();
  return Boolean(m);
}

async function hasEverBeenMember(groupId, userId) {
  const m = await GroupMember.findOne({ group: groupId, user: userId }).lean();
  return Boolean(m);
}

/** Location compatibility: mismatch only when both sides specify the field. */
function compatibility(user, group) {
  const reasons = [];
  if (group.state && user.state && String(group.state).toLowerCase() !== String(user.state).toLowerCase()) {
    reasons.push('Different state');
  }
  if (group.city && user.city && String(group.city).toLowerCase() !== String(user.city).toLowerCase()) {
    reasons.push('Different city');
  }
  return { compatible: reasons.length === 0, reasons };
}

async function lockGroup(group) {
  const quoteWindowDays = Number(await getSetting('quoteWindowDays')) || 3;
  const now = new Date();
  const res = await Group.updateOne(
    { _id: group._id, status: 'forming' },
    {
      $set: {
        status: 'locked',
        lockedAt: now,
        quoteDeadline: new Date(now.getTime() + quoteWindowDays * 24 * 60 * 60 * 1000),
      },
    }
  );
  if (!res.modifiedCount) return false;
  await GroupMessage.create({
    group: group._id,
    author: group.createdBy,
    type: 'system',
    text: `Target reached — this group is now locked and accepting dealer quotations until ${new Date(
      now.getTime() + quoteWindowDays * 24 * 60 * 60 * 1000
    ).toLocaleDateString('en-IN')}.`,
  });
  await notifyMany(await activeMemberIds(group._id), {
    type: 'group_locked',
    title: 'Group is now locked',
    message: `"${group.title}" reached its target. Dealers can now submit quotations.`,
    data: { group: String(group._id) },
    link: `/groups/${group._id}`,
  });
  await notifyAdmins({
    type: 'group_status',
    title: 'Group locked — quotation window open',
    message: `"${group.title}" reached its target and is now accepting dealer quotations.`,
    data: { group: String(group._id), status: 'locked' },
    link: '/admin/groups',
    dedupeKey: `group-locked:${group._id}`,
  });
  return true;
}

async function expireGroup(group) {
  const res = await Group.updateOne(
    { _id: group._id, status: 'forming' },
    { $set: { status: 'expired', closeReason: 'join_deadline_missed', closedAt: new Date() } }
  );
  if (!res.modifiedCount) return false;
  await notifyMany(await activeMemberIds(group._id), {
    type: 'group_expired',
    title: 'Group expired',
    message: `"${group.title}" did not reach its target before the joining deadline.`,
    data: { group: String(group._id) },
    link: `/groups/${group._id}`,
  });
  await notifyAdmins({
    type: 'group_status',
    title: 'Group expired',
    message: `"${group.title}" closed because the joining deadline passed.`,
    data: { group: String(group._id), status: 'expired' },
    link: '/admin/groups',
    dedupeKey: `group-expired:${group._id}`,
  });
  return true;
}

async function openVoting(group) {
  const voteWindowDays = Number(await getSetting('voteWindowDays')) || 3;
  const now = new Date();
  const res = await Group.updateOne(
    { _id: group._id, status: 'locked' },
    {
      $set: {
        status: 'voting',
        votingRound: 1,
        votingOpenedAt: now,
        voteDeadline: new Date(now.getTime() + voteWindowDays * 24 * 60 * 60 * 1000),
      },
    }
  );
  if (!res.modifiedCount) return false;
  await GroupMessage.create({
    group: group._id,
    author: group.createdBy,
    type: 'system',
    text: 'Quotation window closed. Voting is now open — review the offers and cast your vote.',
  });
  await notifyMany(await activeMemberIds(group._id), {
    type: 'voting_opened',
    title: 'Voting is open',
    message: `Review the quotations for "${group.title}" and cast your vote.`,
    data: { group: String(group._id), round: 1 },
    link: `/groups/${group._id}/vote`,
  });
  await notifyAdmins({
    type: 'group_status',
    title: 'Group voting opened',
    message: `Voting is now open for "${group.title}".`,
    data: { group: String(group._id), status: 'voting' },
    link: '/admin/groups',
    dedupeKey: `group-voting:${group._id}:1`,
  });
  return true;
}

async function closeNoDeal(group, reason) {
  const res = await Group.updateOne(
    { _id: group._id, status: 'locked' },
    { $set: { status: 'no_deal', closeReason: reason || 'no_offers', closedAt: new Date() } }
  );
  if (!res.modifiedCount) return false;
  await notifyMany(await activeMemberIds(group._id), {
    type: 'no_deal',
    title: 'No deal for this group',
    message: `"${group.title}" closed without any valid dealer quotation.`,
    data: { group: String(group._id) },
    link: `/groups/${group._id}`,
  });
  await notifyAdmins({
    type: 'group_status',
    title: 'Group closed without a deal',
    message: `"${group.title}" was closed because no valid quotation was available.`,
    data: { group: String(group._id), status: 'no_deal' },
    link: '/admin/groups',
    dedupeKey: `group-no-deal:${group._id}`,
  });
  return true;
}

/** Complete a group only when every still-participating member's sale is verified. */
async function checkCompletion(group) {
  if (group.status !== 'deal_selected') return { outcome: 'ignored' };

  const members = await activeMemberIds(group._id);
  const purchases = await Purchase.find({
    group: group._id,
    status: { $in: ['verified', 'cancelled'] },
  })
    .select('buyer status')
    .lean();
  const byBuyer = Object.fromEntries(purchases.map((p) => [String(p.buyer), p.status]));

  const relevant = members.filter((id) => byBuyer[id] !== 'cancelled');
  const verified = relevant.filter((id) => byBuyer[id] === 'verified');

  if (relevant.length > 0 && verified.length === relevant.length) {
    const res = await Group.updateOne(
      { _id: group._id, status: 'deal_selected' },
      { $set: { status: 'completed', completedAt: new Date() } }
    );
    if (res.modifiedCount) {
      await notifyMany(members, {
        type: 'deal_selected',
        title: 'Group completed',
        message: `All purchases in "${group.title}" are verified. Thank you for buying together!`,
        data: { group: String(group._id) },
        link: `/groups/${group._id}`,
      });
      await notifyAdmins({
        type: 'group_status',
        title: 'Group completed',
        message: `All purchases in "${group.title}" are verified.`,
        data: { group: String(group._id), status: 'completed' },
        link: '/admin/groups',
        dedupeKey: `group-completed:${group._id}`,
      });
      return { outcome: 'completed' };
    }
    return { outcome: 'ignored' };
  }

  if (group.purchaseDeadline && group.purchaseDeadline.getTime() < Date.now()) {
    const res = await Group.updateOne(
      { _id: group._id, status: 'deal_selected' },
      { $set: { status: 'no_deal', closeReason: 'purchase_deadline_missed', closedAt: new Date() } }
    );
    if (res.modifiedCount) {
      await notifyMany(members, {
        type: 'no_deal',
        title: 'Purchase window closed',
        message: `"${group.title}" closed because not all purchases were verified in time.`,
        data: { group: String(group._id) },
        link: `/groups/${group._id}`,
      });
      await notifyAdmins({
        type: 'group_status',
        title: 'Group purchase window closed',
        message: `"${group.title}" closed because not all purchases were verified in time.`,
        data: { group: String(group._id), status: 'no_deal' },
        link: '/admin/groups',
        dedupeKey: `group-purchase-deadline:${group._id}`,
      });
      return { outcome: 'no_deal', reason: 'purchase_deadline_missed' };
    }
  }
  return { outcome: 'pending' };
}

/** Advance a single group through any due transitions. */
async function advanceGroup(group) {
  const now = Date.now();
  try {
    if (group.status === 'forming' && group.joinDeadline && group.joinDeadline.getTime() <= now) {
      if (group.memberCount >= effectiveMinMembers(group)) return { id: group._id, result: (await lockGroup(group)) ? 'locked' : 'noop' };
      return { id: group._id, result: (await expireGroup(group)) ? 'expired' : 'noop' };
    }
    if (group.status === 'locked' && group.quoteDeadline && group.quoteDeadline.getTime() <= now) {
      const offers = await DealerOffer.countDocuments({ group: group._id, status: 'active' });
      if (offers > 0) return { id: group._id, result: (await openVoting(group)) ? 'voting' : 'noop' };
      return { id: group._id, result: (await closeNoDeal(group, 'no_offers')) ? 'no_deal' : 'noop' };
    }
    if (group.status === 'voting' && group.voteDeadline && group.voteDeadline.getTime() <= now) {
      if (group.votingClosedAt) return { id: group._id, result: 'noop' };
      const result = await finalizeVoting(group);
      return { id: group._id, result: result.outcome };
    }
    if (group.status === 'deal_selected') {
      const result = await checkCompletion(group);
      return { id: group._id, result: result.outcome };
    }
    return { id: group._id, result: 'noop' };
  } catch (err) {
    logger.error(`Lifecycle error for group ${group._id}: ${err.message}`);
    return { id: group._id, result: 'error', error: err.message };
  }
}

/**
 * Run all overdue transitions. Called by the scheduled endpoint/cron and by
 * admin. Safe to run frequently — every transition is conditional.
 */
async function runLifecycle() {
  const now = new Date();
  await expireOffers();
  const groups = await Group.find({
    isDeleted: { $ne: true },
    $or: [
      { status: 'forming', joinDeadline: { $lte: now } },
      { status: 'locked', quoteDeadline: { $lte: now } },
      { status: 'voting', voteDeadline: { $lte: now } },
      { status: 'deal_selected' },
    ],
  }).lean();
  const results = [];
  for (const group of groups) results.push(await advanceGroup(group));
  return results;
}

module.exports = {
  isActiveMember,
  hasEverBeenMember,
  compatibility,
  lockGroup,
  expireGroup,
  openVoting,
  closeNoDeal,
  checkCompletion,
  advanceGroup,
  runLifecycle,
};
