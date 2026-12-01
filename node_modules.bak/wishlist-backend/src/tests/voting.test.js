const mongoose = require('mongoose');
const { request, register, createAdmin, as } = require('./helpers');
const Group = require('../models/Group');
const Dealer = require('../models/Dealer');
const DealerOffer = require('../models/DealerOffer');
const Vote = require('../models/Vote');

async function makeVotingGroup() {
  const admin = await createAdmin();
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Vote Motors' });
  const v = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'Votora',
    variant: 'Base',
    year: 2024,
    bodyType: 'Sedan',
    fuelType: 'Petrol',
    transmission: 'Manual',
    exShowroomPrice: 1200000,
  });
  const creator = await register('buyer');
  const g = await as(creator).post('/api/groups').send({
    vehicle: v.body.data._id,
    title: 'Voting test group',
    targetSize: 5,
    joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    city: 'Mumbai',
    state: 'Maharashtra',
  });
  const members = [creator];
  for (let i = 0; i < 4; i++) {
    const m = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    await as(m).post(`/api/groups/${g.body.data.group._id}/join`);
    members.push(m);
  }
  const group = await Group.findByIdAndUpdate(g.body.data.group._id, {
    status: 'voting',
    votingRound: 1,
    votingOpenedAt: new Date(),
    voteDeadline: new Date(Date.now() + 2 * 86400000),
  }, { new: true });

  const dealers = [];
  const offers = [];
  for (const price of [1100000, 1150000]) {
    const d = await register('dealer');
    const dealer = await Dealer.findByIdAndUpdate(d.user.dealer._id, { verificationStatus: 'verified' }, { new: true });
    dealers.push(dealer);
    offers.push(await DealerOffer.create({
      group: group._id,
      dealer: dealer._id,
      pricePerUnit: 1200000,
      finalPrice: price,
      deliveryDays: 20,
      expiresAt: new Date(Date.now() + 5 * 86400000),
      status: 'active',
    }));
  }
  return { admin, group, members, dealers, offers };
}

describe('Voting engine', () => {
  it('allows one vote per eligible member and blocks duplicates', async () => {
    const { group, members, offers } = await makeVotingGroup();
    const res = await as(members[0]).post(`/api/votes/${group._id}`).send({ offer: String(offers[0]._id) });
    expect(res.status).toBe(201);
    expect(res.body.data.progress.votesCast).toBe(1);
    const dup = await as(members[0]).post(`/api/votes/${group._id}`).send({ offer: String(offers[1]._id) });
    expect(dup.status).toBe(409);

    const outsider = await register('buyer');
    const notEligible = await as(outsider).post(`/api/votes/${group._id}`).send({ offer: String(offers[0]._id) });
    expect(notEligible.status).toBe(403);
  });

  it('blocks votes for offers outside the group', async () => {
    const { group, members } = await makeVotingGroup();
    const fake = new mongoose.Types.ObjectId();
    const res = await as(members[0]).post(`/api/votes/${group._id}`).send({ offer: String(fake) });
    expect(res.status).toBe(400);
  });

  it('closes as no_deal when quorum is not met', async () => {
    const { admin, group, members, offers } = await makeVotingGroup();
    await as(members[0]).post(`/api/votes/${group._id}`).send({ offer: String(offers[0]._id) });
    await Group.updateOne({ _id: group._id }, { $set: { voteDeadline: new Date(Date.now() - 1000) } });
    await as(admin).post('/api/admin/lifecycle');
    const g = await Group.findById(group._id);
    expect(g.status).toBe('no_deal');
    expect(g.closeReason).toBe('quorum_not_met');
  });

  it('starts a new round on a tie', async () => {
    const { admin, group, members, offers } = await makeVotingGroup();
    await as(members[0]).post(`/api/votes/${group._id}`).send({ offer: String(offers[0]._id) });
    await as(members[1]).post(`/api/votes/${group._id}`).send({ offer: String(offers[1]._id) });
    await as(members[2]).post(`/api/votes/${group._id}`).send({ offer: String(offers[0]._id) });
    await as(members[3]).post(`/api/votes/${group._id}`).send({ offer: String(offers[1]._id) });
    await Group.updateOne({ _id: group._id }, { $set: { voteDeadline: new Date(Date.now() - 1000) } });
    await as(admin).post('/api/admin/lifecycle');
    const g = await Group.findById(group._id);
    expect(g.status).toBe('voting');
    expect(g.votingRound).toBe(2);
    expect(await Vote.countDocuments({ group: group._id, round: 1 })).toBe(4);
  });

  it('selects a deal on a strict majority and records votes permanently', async () => {
    const { admin, group, members, offers } = await makeVotingGroup();
    for (let i = 0; i < 3; i++) {
      await as(members[i]).post(`/api/votes/${group._id}`).send({ offer: String(offers[0]._id) });
    }
    await Group.updateOne({ _id: group._id }, { $set: { voteDeadline: new Date(Date.now() - 1000) } });
    await as(admin).post('/api/admin/lifecycle');
    const g = await Group.findById(group._id);
    expect(g.status).toBe('deal_selected');
    expect(String(g.selectedOffer)).toBe(String(offers[0]._id));
    expect(g.purchaseDeadline).toBeTruthy();
    expect((await DealerOffer.findById(offers[0]._id)).status).toBe('selected');
    expect((await DealerOffer.findById(offers[1]._id)).status).toBe('not_selected');
    expect(await Vote.countDocuments({ group: group._id })).toBe(3);
  });
});
