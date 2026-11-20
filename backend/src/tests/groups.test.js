const { request, app, register, createAdmin, as } = require('./helpers');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');

let admin, vehicle;

beforeEach(async () => {
  admin = await createAdmin();
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Group Motors' });
  const v = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'Grouper',
    variant: 'Base',
    year: 2024,
    bodyType: 'Sedan',
    fuelType: 'Petrol',
    transmission: 'Manual',
    exShowroomPrice: 1000000,
  });
  vehicle = v.body.data;
});

function groupPayload(overrides = {}) {
  return {
    vehicle: vehicle._id,
    title: 'Group buy test title',
    targetSize: 5,
    joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    city: 'Mumbai',
    state: 'Maharashtra',
    ...overrides,
  };
}

describe('Groups engine', () => {
  it('creates a group and enrolls the creator', async () => {
    const creator = await register('buyer');
    const res = await as(creator).post('/api/groups').send(groupPayload());
    expect(res.status).toBe(201);
    expect(res.body.data.group.memberCount).toBe(1);
    expect(res.body.data.group.isMember).toBe(true);
    const detail = await as(creator).get(`/api/groups/${res.body.data.group._id}`);
    expect(detail.body.data.members[0].role).toBe('creator');
  });

  it('joins, blocks duplicate membership, and respects capacity', async () => {
    const creator = await register('buyer');
    const group = (await as(creator).post('/api/groups').send(groupPayload())).body.data.group;

    const members = [];
    for (let i = 0; i < 4; i++) {
      const m = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
      const res = await as(m).post(`/api/groups/${group._id}/join`);
      expect(res.status).toBe(200);
      members.push(m);
    }
    // Target reached -> locked automatically.
    const locked = await Group.findById(group._id);
    expect(locked.status).toBe('locked');
    expect(locked.memberCount).toBe(5);
    expect(locked.quoteDeadline).toBeTruthy();

    const extra = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    const full = await as(extra).post(`/api/groups/${group._id}/join`);
    expect(full.status).toBe(400);

    const again = await as(members[0]).post(`/api/groups/${group._id}/join`);
    expect(again.status).toBe(400); // no longer forming
  });

  it('prevents incompatible and duplicate members while forming', async () => {
    const creator = await register('buyer');
    const group = (await as(creator).post('/api/groups').send(groupPayload({ targetSize: 10 }))).body.data.group;
    const outsider = await register('buyer', { city: 'Delhi', state: 'Delhi' });
    const res = await as(outsider).post(`/api/groups/${group._id}/join`);
    expect(res.status).toBe(403);

    const member = await register('buyer');
    expect((await as(member).post(`/api/groups/${group._id}/join`)).status).toBe(200);
    const duplicate = await as(member).post(`/api/groups/${group._id}/join`);
    expect(duplicate.status).toBe(409);
  });

  it('lets a member leave but not the creator', async () => {
    const creator = await register('buyer');
    const group = (await as(creator).post('/api/groups').send(groupPayload({ targetSize: 10 }))).body.data.group;
    const member = await register('buyer');
    await as(member).post(`/api/groups/${group._id}/join`);
    const left = await as(member).post(`/api/groups/${group._id}/leave`);
    expect(left.status).toBe(200);
    expect(left.body.data.memberCount).toBe(1);
    expect((await GroupMember.findOne({ group: group._id, user: member.user._id })).status).toBe('left');
    const creatorLeave = await as(creator).post(`/api/groups/${group._id}/leave`);
    expect(creatorLeave.status).toBe(400);
  });

  it('restricts announcements to the creator and expires overdue groups', async () => {
    const creator = await register('buyer');
    const group = (await as(creator).post('/api/groups').send(groupPayload({ targetSize: 10 }))).body.data.group;
    const member = await register('buyer');
    await as(member).post(`/api/groups/${group._id}/join`);

    const memberAnnounce = await as(member).post(`/api/groups/${group._id}/messages`).send({ text: 'Hello', type: 'announcement' });
    expect(memberAnnounce.status).toBe(403);
    const creatorAnnounce = await as(creator).post(`/api/groups/${group._id}/messages`).send({ text: 'Welcome', type: 'announcement' });
    expect(creatorAnnounce.status).toBe(201);

    await Group.updateOne({ _id: group._id }, { $set: { joinDeadline: new Date(Date.now() - 1000) } });
    const run = await as(admin).post('/api/admin/lifecycle');
    expect(run.status).toBe(200);
    const expired = await Group.findById(group._id);
    expect(expired.status).toBe('expired');
    expect(expired.closeReason).toBe('join_deadline_missed');
  });

  it('never marks a group completed just because an offer was selected', async () => {
    const creator = await register('buyer');
    const group = (await as(creator).post('/api/groups').send(groupPayload({ targetSize: 10 }))).body.data.group;
    await Group.updateOne({ _id: group._id }, { $set: { status: 'deal_selected', selectedOffer: new (require('mongoose').Types.ObjectId)(), purchaseDeadline: new Date(Date.now() + 86400000) } });
    const run = await as(admin).post('/api/admin/lifecycle');
    expect(run.status).toBe(200);
    const g = await Group.findById(group._id);
    expect(g.status).toBe('deal_selected');
  });
});
