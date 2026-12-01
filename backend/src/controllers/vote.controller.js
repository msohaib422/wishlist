const Vote = require('../models/Vote');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const GroupMessage = require('../models/GroupMessage');
const ApiError = require('../utils/ApiError');
const { ok, created } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { isActiveMember } = require('../services/group.service');
const { progress, activeMemberIds } = require('../services/voting.service');

const cast = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.groupId, isDeleted: { $ne: true } });
  if (!group) throw ApiError.notFound('Group not found');
  if (group.status !== 'voting') throw ApiError.badRequest('Voting is not open for this group');
  if (!group.voteDeadline || group.voteDeadline.getTime() <= Date.now()) {
    throw ApiError.badRequest('The voting deadline has passed');
  }
  if (!(await isActiveMember(group._id, req.user._id))) {
    throw ApiError.forbidden('Only active group members can vote');
  }
  const offer = await DealerOffer.findOne({ _id: req.body.offer, group: group._id, status: 'active' });
  if (!offer) throw ApiError.badRequest('This offer is not available for voting');

  // Explicit check (in addition to the unique index) for a clear duplicate response.
  if (await Vote.exists({ group: group._id, voter: req.user._id, round: group.votingRound })) {
    throw ApiError.conflict('You have already voted in this round');
  }

  try {
    await Vote.create({
      group: group._id,
      offer: offer._id,
      voter: req.user._id,
      round: group.votingRound,
    });
  } catch (err) {
    if (err.code === 11000) throw ApiError.conflict('You have already voted in this round');
    throw err;
  }
  await GroupMessage.create({
    group: group._id,
    author: req.user._id,
    type: 'system',
    text: `${req.user.name} cast a vote in round ${group.votingRound}.`,
  });
  return created(res, { progress: await progress(group._id, group.votingRound) }, 'Vote recorded');
});

const getProgress = asyncHandler(async (req, res) => {
  const group = await Group.findById(req.params.groupId);
  if (!group) throw ApiError.notFound('Group not found');
  const data = await progress(group._id, group.votingRound);
  const myVote = await Vote.findOne({ group: group._id, voter: req.user._id, round: group.votingRound }).lean();
  return ok(res, { ...data, myVote: myVote ? String(myVote.offer) : null });
});

const myVote = asyncHandler(async (req, res) => {
  const group = await Group.findById(req.params.groupId);
  if (!group) throw ApiError.notFound('Group not found');
  const vote = await Vote.findOne({ group: group._id, voter: req.user._id, round: group.votingRound }).lean();
  return ok(res, { offer: vote ? String(vote.offer) : null, round: group.votingRound });
});

const eligibleVoters = asyncHandler(async (req, res) => {
  const group = await Group.findById(req.params.groupId);
  if (!group) throw ApiError.notFound('Group not found');
  const ids = await activeMemberIds(group._id);
  return ok(res, { count: ids.length });
});

module.exports = { cast, getProgress, myVote, eligibleVoters };
