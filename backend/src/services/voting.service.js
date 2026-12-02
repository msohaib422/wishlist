const Vote = require('../models/Vote');
const GroupMember = require('../models/GroupMember');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const { getSetting } = require('./settings.service');
const { notifyMany, notifyAdmins } = require('./notification.service');
const logger = require('../utils/logger');

async function activeMemberIds(groupId) {
  const members = await GroupMember.find({ group: groupId, status: 'active' }).select('user').lean();
  return members.map((m) => String(m.user));
}

async function tally(groupId, round) {
  const rows = await Vote.aggregate([
    { $match: { group: groupId, round } },
    { $group: { _id: '$offer', count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
  ]);
  return rows.map((r) => ({ offer: String(r._id), count: r.count }));
}

async function progress(groupId, round) {
  const group = await Group.findById(groupId).lean();
  if (!group) return null;
  const eligible = (await activeMemberIds(groupId)).length;
  const results = await tally(groupId, round || group.votingRound);
  const votesCast = results.reduce((s, r) => s + r.count, 0);
  const quorum = Math.ceil(eligible / 2);
  return {
    round: group.votingRound,
    eligible,
    votesCast,
    quorum,
    quorumMet: votesCast >= quorum && votesCast > 0,
    results,
    voteDeadline: group.voteDeadline,
    status: group.status,
  };
}

/**
 * Tally a finished round and apply the outcome. Safe to call repeatedly:
 * every write is conditional on the group still being in the expected state.
 */
async function finalizeVoting(group) {
  if (group.status !== 'voting') return { outcome: 'ignored' };

  const eligible = (await activeMemberIds(group._id)).length;
  let results = await tally(group._id, group.votingRound);
  // withdrawn / expired / not-selected offers are not active voting options
  if (results.length) {
    const offerIds = results.map((r) => r.offer).filter(Boolean);
    const activeOffers = await DealerOffer.find({ _id: { $in: offerIds }, group: group._id, status: 'active' }).select('_id').lean();
    const activeSet = new Set(activeOffers.map((o) => String(o._id)));
    results = results.filter((r) => activeSet.has(String(r.offer)));
  }
  const votesCast = results.reduce((s, r) => s + r.count, 0);
  const quorum = Math.ceil(eligible / 2);

  const noQuorum = votesCast === 0 || votesCast < quorum;
  let tied = false;
  let winner = null;
  if (!noQuorum) {
    const top = results[0];
    const second = results[1];
    tied = Boolean(second && second.count === top.count);
    const strictMajorityOfCast = top.count > votesCast / 2;
    const strictMajorityOfEligible = top.count > eligible / 2;
    if (!tied && strictMajorityOfCast && strictMajorityOfEligible) {
      winner = top;
    }
  }

  const maxRounds = Number(await getSetting('maxVotingRounds')) || 5;

  if (noQuorum) {
    const res = await Group.updateOne(
      { _id: group._id, status: 'voting' },
      { $set: { status: 'no_deal', closeReason: 'quorum_not_met', closedAt: new Date() } }
    );
    if (!res.modifiedCount) return { outcome: 'ignored' };
    await notifyMany(await activeMemberIds(group._id), {
      type: 'no_deal',
      title: 'Group closed — quorum not met',
      message: `Not enough members voted in "${group.title}", so no deal was selected.`,
      data: { group: String(group._id) },
      link: `/groups/${group._id}`,
    });
    await notifyAdmins({
      type: 'group_status',
      title: 'Group closed — quorum not met',
      message: `Not enough members voted in "${group.title}", so no deal was selected.`,
      data: { group: String(group._id), status: 'no_deal', reason: 'quorum_not_met' },
      link: '/admin/groups',
      dedupeKey: `voting-no-quorum:${group._id}:${group.votingRound}`,
    });
    return { outcome: 'no_deal', reason: 'quorum_not_met' };
  }

  if (!winner) {
    const reason = tied ? 'tie_unresolved' : 'no_majority';
    if (group.votingRound < maxRounds) {
      const nextRound = group.votingRound + 1;
      const voteWindowDays = Number(await getSetting('voteWindowDays')) || 3;
      const voteDeadline = new Date(Date.now() + voteWindowDays * 24 * 60 * 60 * 1000);
      const res = await Group.updateOne(
        { _id: group._id, status: 'voting', votingRound: group.votingRound },
        { $set: { votingRound: nextRound, voteDeadline, votingOpenedAt: new Date() } }
      );
      if (!res.modifiedCount) return { outcome: 'ignored' };
      await notifyMany(await activeMemberIds(group._id), {
        type: 'voting_opened',
        title: `Voting round ${nextRound} is open`,
        message: `Round ${group.votingRound} ended without a decision. Please vote again in "${group.title}".`,
        data: { group: String(group._id), round: nextRound },
        link: `/groups/${group._id}/vote`,
      });
      await notifyAdmins({
        type: 'group_status',
        title: `Voting round ${nextRound} opened`,
        message: `Round ${group.votingRound} of "${group.title}" ended without a decision.`,
        data: { group: String(group._id), status: 'voting', round: nextRound },
        link: '/admin/groups',
        dedupeKey: `voting-new-round:${group._id}:${nextRound}`,
      });
      return { outcome: 'new_round', round: nextRound, reason };
    }
    const res = await Group.updateOne(
      { _id: group._id, status: 'voting' },
      { $set: { status: 'no_deal', closeReason: 'tie_unresolved', closedAt: new Date() } }
    );
    if (!res.modifiedCount) return { outcome: 'ignored' };
    await notifyMany(await activeMemberIds(group._id), {
      type: 'no_deal',
      title: 'Group closed — no consensus',
      message: `Members could not agree on an offer in "${group.title}".`,
      data: { group: String(group._id) },
      link: `/groups/${group._id}`,
    });
    await notifyAdmins({
      type: 'group_status',
      title: 'Group closed — no consensus',
      message: `Members could not agree on an offer in "${group.title}".`,
      data: { group: String(group._id), status: 'no_deal', reason },
      link: '/admin/groups',
      dedupeKey: `voting-no-consensus:${group._id}:${group.votingRound}`,
    });
    return { outcome: 'no_deal', reason };
  }

  // Winner selected.
  const purchaseWindowDays = Number(await getSetting('purchaseWindowDays')) || 7;
  const selectedAt = new Date();
  const res = await Group.updateOne(
    { _id: group._id, status: 'voting' },
    {
      $set: {
        status: 'deal_selected',
        selectedOffer: winner.offer,
        selectedAt,
        purchaseDeadline: new Date(selectedAt.getTime() + purchaseWindowDays * 24 * 60 * 60 * 1000),
      },
    }
  );
  if (!res.modifiedCount) {
    logger.warn(`Concurrent finalize detected for group ${group._id}`);
    return { outcome: 'ignored' };
  }
  await DealerOffer.updateOne(
    { _id: winner.offer },
    { $set: { status: 'selected', selectedAt } }
  );
  await DealerOffer.updateMany(
    { group: group._id, _id: { $ne: winner.offer }, status: 'active' },
    { $set: { status: 'not_selected' } }
  );
  await notifyMany(await activeMemberIds(group._id), {
    type: 'deal_selected',
    title: 'A deal was selected!',
    message: `Your group "${group.title}" selected a winning offer. Complete your purchase to confirm.`,
    data: { group: String(group._id), offer: winner.offer },
    link: `/groups/${group._id}/purchase`,
  });
  // Notify the winning dealer.
  const winningOffer = await DealerOffer.findById(winner.offer).populate('dealer', 'user').lean();
  if (winningOffer && winningOffer.dealer) {
    await notifyMany([winningOffer.dealer.user], {
      type: 'deal_selected',
      title: 'Your offer was selected',
      message: `Congratulations — your quotation for "${group.title}" was selected by the group.`,
      data: { group: String(group._id), offer: winner.offer },
      link: `/dealer/deals`,
    });
  }
  await notifyAdmins({
    type: 'deal_selected',
    title: 'Deal selected by voting',
    message: `"${group.title}" selected a winning offer in round ${group.votingRound}.`,
    data: { group: String(group._id), offer: winner.offer, status: 'deal_selected' },
    link: '/admin/groups',
    dedupeKey: `voting-deal-selected:${group._id}:${group.votingRound}`,
  });
  return { outcome: 'deal_selected', offer: winner.offer };
}

module.exports = { activeMemberIds, tally, progress, finalizeVoting };
