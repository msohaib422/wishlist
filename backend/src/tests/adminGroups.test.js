const { request, app, register, createAdmin, as, uid } = require('./helpers');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const GroupMessage = require('../models/GroupMessage');
const DealerOffer = require('../models/DealerOffer');
const Purchase = require('../models/Purchase');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const User = require('../models/User');
const Vote = require('../models/Vote');
const { GROUP_STATUS } = require('../models/Group');

let admin, vehicle, manufacturerId;

beforeEach(async () => {
  admin = await createAdmin();
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Maruti Suzuki' });
  manufacturerId = mfr.body.data._id;
  const v = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: manufacturerId,
    model: 'Swift',
    variant: 'VXI BS6',
    year: 2024,
    bodyType: 'Hatchback',
    fuelType: 'Petrol',
    transmission: 'Manual',
    exShowroomPrice: 800000,
  });
  vehicle = v.body.data;
});

function groupPayload(overrides = {}) {
  return {
    vehicle: vehicle._id,
    title: 'Mumbai Swift collective',
    description: 'Group buy for a Swift VXI.',
    targetSize: 5,
    joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    city: 'Mumbai',
    state: 'Maharashtra',
    ...overrides,
  };
}

async function createGroup(session, overrides = {}) {
  const res = await as(session).post('/api/groups').send(groupPayload(overrides));
  if (res.status !== 201) throw new Error(`create group failed: ${JSON.stringify(res.body)}`);
  return res.body.data.group;
}

describe('Admin groups module', () => {
  /* ----------------------------- authorization ----------------------------- */
  it('rejects non-admins on every admin groups endpoint', async () => {
    const buyer = await register('buyer');
    const g = await createGroup(buyer);
    const agent = as(buyer);
    expect((await agent.get('/api/admin/groups')).status).toBe(403);
    expect((await agent.get('/api/admin/groups/statuses')).status).toBe(403);
    expect((await agent.get(`/api/admin/groups/${g._id}`)).status).toBe(403);
    expect((await agent.get(`/api/admin/groups/${g._id}/members`)).status).toBe(403);
    expect((await agent.get(`/api/admin/groups/${g._id}/activity`)).status).toBe(403);
    expect((await agent.patch(`/api/admin/groups/${g._id}`).send({ title: 'A new title here' })).status).toBe(403);
    expect((await agent.delete(`/api/admin/groups/${g._id}`)).status).toBe(403);
    expect((await agent.post(`/api/admin/groups/${g._id}/cancel`).send({ reason: 'policy violation' })).status).toBe(403);
    expect((await request(app).get('/api/admin/groups')).status).toBe(401);
  });

  /* ------------------------------- listing ------------------------------- */
  it('lists real groups with accurate member counts, vehicle + manufacturer + creator', async () => {
    const creator = await register('buyer', { name: 'Rohan Kapoor', city: 'Mumbai', state: 'Maharashtra' });
    const g = await createGroup(creator);
    const member = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    await as(member).post(`/api/groups/${g._id}/join`);

    const res = await as(admin).get('/api/admin/groups');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.meta.total).toBe(1);
    const item = res.body.data[0];
    expect(item.title).toBe('Mumbai Swift collective');
    expect(item.createdBy.name).toBe('Rohan Kapoor');
    expect(item.vehicle.model).toBe('Swift');
    expect(item.vehicle.variant).toBe('VXI BS6');
    expect(item.vehicle.manufacturer.name).toBe('Maruti Suzuki');
    expect(item.memberCount).toBe(2); // computed from GroupMember, not trusting stored field
    expect(item.activeMemberCount).toBe(2);
    expect(item.targetSize).toBe(5);
    expect(item.minimumMembers).toBe(5);
    expect(item.status).toBe('forming');
    expect(item.createdAt).toBeTruthy();
    expect(item.joinDeadline).toBeTruthy();
    // no sensitive fields leak
    expect(JSON.stringify(item)).not.toMatch(/password|resetPasswordToken|cnic/i);
  });

  it('paginates', async () => {
    const creator = await register('buyer');
    for (let i = 0; i < 3; i++) await createGroup(creator, { title: `Collective number ${i}` });
    const res = await as(admin).get('/api/admin/groups?limit=2&page=1');
    expect(res.body.data.length).toBe(2);
    expect(res.body.meta.total).toBe(3);
    expect(res.body.meta.totalPages).toBe(2);
    expect(res.body.meta.hasNext).toBe(true);
    const page2 = await as(admin).get('/api/admin/groups?limit=2&page=2');
    expect(page2.body.data.length).toBe(1);
  });

  /* ------------------------------- statuses ------------------------------- */
  it('exposes the canonical status list with no duplicates', async () => {
    const res = await as(admin).get('/api/admin/groups/statuses');
    expect(res.status).toBe(200);
    const keys = res.body.data.statuses.map((s) => s.key);
    expect(keys.sort()).toEqual([...GROUP_STATUS].sort());
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('filters by status and rejects unknown status', async () => {
    const creator = await register('buyer');
    const a = await createGroup(creator, { title: 'Recruiting group one' });
    await createGroup(creator, { title: 'Recruiting group two' });
    await Group.updateOne({ _id: a._id }, { status: 'cancelled' });

    const recruiting = await as(admin).get('/api/admin/groups?status=forming');
    expect(recruiting.body.meta.total).toBe(1);
    expect(recruiting.body.data[0].status).toBe('forming');

    const cancelled = await as(admin).get('/api/admin/groups?status=cancelled');
    expect(cancelled.body.meta.total).toBe(1);
    expect(cancelled.body.data[0]._id).toBe(a._id);

    const all = await as(admin).get('/api/admin/groups');
    expect(all.body.meta.total).toBe(2);

    expect((await as(admin).get('/api/admin/groups?status=bogus_status')).status).toBe(400);
  });

  it('accepts human-name aliases mapping to canonical statuses without duplicating definitions', async () => {
    const creator = await register('buyer');
    const a = await createGroup(creator, { title: 'Alias recruiting group' });
    await Group.updateOne({ _id: a._id }, { status: 'locked' });

    // canonical key
    let r = await as(admin).get('/api/admin/groups?status=locked');
    expect(r.body.meta.total).toBe(1);
    // requirement-style names map to the SAME canonical status
    for (const alias of ['negotiating', 'target_reached', 'Target Reached']) {
      r = await as(admin).get(`/api/admin/groups?status=${encodeURIComponent(alias)}`);
      expect(r.body.meta.total).toBe(1);
      expect(r.body.data[0].status).toBe('locked'); // canonical key returned
    }
    r = await as(admin).get('/api/admin/groups?status=recruiting');
    expect(r.body.meta.total).toBe(0); // nothing in 'forming' now
  });

  it('edits minimum membership + maximum capacity with ordering + membership rules', async () => {
    const creator = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    const g = await createGroup(creator, { targetSize: 5 });
    const agent = as(admin);
    const url = `/api/admin/groups/${g._id}`;

    // valid: min 1, target 5, max 20
    let res = await agent.patch(url).send({ minMembers: 1, maxCapacity: 20 });
    expect(res.status).toBe(200);
    let fresh = await Group.findById(g._id).lean();
    expect(fresh.minMembers).toBe(1);
    expect(fresh.maxCapacity).toBe(20);
    expect(fresh.targetSize).toBe(5);

    // display
    const list = await agent.get('/api/admin/groups');
    expect(list.body.data[0].minimumMembers).toBe(1);
    expect(list.body.data[0].targetMembers).toBe(5);
    expect(list.body.data[0].maxCapacity).toBe(20);

    // min cannot exceed target
    res = await agent.patch(url).send({ minMembers: 6 });
    expect(res.status).toBe(400);
    // max cannot be below target
    res = await agent.patch(url).send({ maxCapacity: 4 });
    expect(res.status).toBe(400);
    // capacity cannot drop below current membership (1 active member here but min model 5 anyway)
    const m = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    await as(m).post(`/api/groups/${g._id}/join`); // 2 active members
    res = await agent.patch(url).send({ maxCapacity: 5, targetSize: 5, minMembers: 1 });
    expect(res.status).toBe(200);
  });

  /* ------------------- admin full control over membership limits ------------------- */
  it('no arbitrary hardcoded membership caps; min<=target<=max; persisted', async () => {
    const creator = await register('buyer');
    const g = await createGroup(creator, { targetSize: 5 });
    const agent = as(admin);
    const url = `/api/admin/groups/${g._id}`;

    // increase target + capacity well beyond old hardcoded 50
    let res = await agent.patch(url).send({ targetSize: 120, maxCapacity: 500 });
    expect(res.status).toBe(200);
    let fresh = await Group.findById(g._id).lean();
    expect(fresh.targetSize).toBe(120);
    expect(fresh.maxCapacity).toBe(500);
    // effective minimum can't exceed target
    expect(res.body.data.group.minimumMembers).toBeLessThanOrEqual(fresh.targetSize);

    // reduce when compatible (>= current membership=1, min<=target<=max)
    res = await agent.patch(url).send({ targetSize: 8, minMembers: 2, maxCapacity: 10 });
    expect(res.status).toBe(200);
    fresh = await Group.findById(g._id).lean();
    expect(fresh.targetSize).toBe(8);
    expect(fresh.minMembers).toBe(2);
    expect(fresh.maxCapacity).toBe(10);
    expect(res.body.data.group.progressPercent).toBeDefined();
    expect(res.body.data.group.maximum).toBe(10);
    expect(res.body.data.group.minimum).toBe(2);
    expect(res.body.data.group.target).toBe(8);

    // ordering violations
    expect((await agent.patch(url).send({ minMembers: 99 })).status).toBe(400); // min>target
    expect((await agent.patch(url).send({ maxCapacity: 3 })).status).toBe(400); // max<target
    // not reduce max below current membership
    expect((await agent.patch(url).send({ maxCapacity: 1 })).status).toBe(400);
    // no arbitrary hardcoded max
    expect((await agent.patch(url).send({ maxCapacity: 100000 })).status).toBe(200);
  });

  it('unlimited capacity: no max rejection, tracks actual, switchable, persisted', async () => {
    const creator = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    const g = await createGroup(creator, { targetSize: 5 });
    const agent = as(admin);
    const url = `/api/admin/groups/${g._id}`;

    // enable unlimited
    let res = await agent.patch(url).send({ maxCapacityUnlimited: true });
    expect(res.status).toBe(200);
    expect(res.body.data.group.unlimited).toBe(true);
    expect(res.body.data.group.maximum).toBeNull();
    expect(res.body.data.group.maximumLabel).toBe('Unlimited');
    let fresh = await Group.findById(g._id).lean();
    expect(fresh.maxCapacityUnlimited).toBe(true);

    // no artificial max rejection on membership editing while unlimited
    res = await agent.patch(url).send({ maxCapacityUnlimited: true, targetSize: 1000 });
    expect(res.status).toBe(200);
    fresh = await Group.findById(g._id).lean();
    expect(fresh.targetSize).toBe(1000);

    // switch back to a finite max (>= current membership + >= target... hmm target=1000)
    res = await agent.patch(url).send({ maxCapacityUnlimited: false, targetSize: 5, maxCapacity: 50 });
    expect(res.status).toBe(200);
    fresh = await Group.findById(g._id).lean();
    expect(fresh.maxCapacityUnlimited).toBe(false);
    expect(fresh.maxCapacity).toBe(50);
    expect(fresh.targetSize).toBe(5);
  });

  it('searches creator email', async () => {
    const creator = await register('buyer', { name: 'Email Search', email: `findme-${uid()}@example.com` });
    const g = await createGroup(creator);
    const email = creator.email;
    const r = await as(admin).get(`/api/admin/groups?search=${encodeURIComponent(email.split('@')[0])}`);
    expect(r.body.meta.total).toBeGreaterThanOrEqual(1);
    expect(r.body.data.some((x) => x._id === g._id)).toBe(true);
    // full email match
    const r2 = await as(admin).get(`/api/admin/groups?search=${encodeURIComponent(email)}`);
    expect(r2.body.data.some((x) => x._id === g._id)).toBe(true);
  });

  /* -------------------------------- search -------------------------------- */
  it('searches case-insensitive partial match on title, creator, manufacturer, model, variant', async () => {
    const creator = await register('buyer', { name: 'Priya Sharma', city: 'Pune', state: 'Maharashtra' });
    await createGroup(creator, { title: 'Evening collective pool' });
    // second group with different creator + vehicle on another manufacturer
    const mfr2 = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Hyundai Motor' });
    const v2 = await as(admin).post('/api/catalog/vehicles').send({
      manufacturer: mfr2.body.data._id, model: 'Creta', variant: 'SX Plus', year: 2024, bodyType: 'SUV', fuelType: 'Diesel', transmission: 'Manual', exShowroomPrice: 1200000,
    });
    const creator2 = await register('buyer', { name: 'Amit Verma', city: 'Delhi', state: 'Delhi' });
    await as(creator2).post('/api/groups').send(groupPayload({ vehicle: v2.body.data._id, title: 'Creta Delhi collective' }));

    const search = async (q) => (await as(admin).get(`/api/admin/groups?search=${encodeURIComponent(q)}`)).body;

    // group title, partial + case-insensitive
    let r = await search('EVENING');
    expect(r.meta.total).toBe(1);
    expect(r.data[0].title).toBe('Evening collective pool');
    // creator name
    r = await search('priya');
    expect(r.meta.total).toBe(1);
    expect(r.data[0].createdBy.name).toBe('Priya Sharma');
    r = await search('Sharm');
    expect(r.meta.total).toBe(1);
    // vehicle manufacturer
    r = await search('hyundai');
    expect(r.meta.total).toBe(1);
    expect(r.data[0].title).toBe('Creta Delhi collective');
    r = await search('maruti');
    expect(r.meta.total).toBe(1);
    // vehicle model
    r = await search('creta');
    expect(r.meta.total).toBe(1);
    // vehicle variant
    r = await search('vxi');
    expect(r.meta.total).toBe(1);
    r = await search('SX Plus');
    expect(r.meta.total).toBe(1);
    // no match
    r = await search('zzzznope');
    expect(r.meta.total).toBe(0);
    expect(r.data.length).toBe(0);
    // regex metacharacters are escaped safely
    r = await search('.*');
    expect(r.meta.total).toBe(0);
  });

  it('combines search with status filter', async () => {
    const creator = await register('buyer', { name: 'Search Combiner' });
    const a = await createGroup(creator, { title: 'Combined alpha group' });
    await createGroup(creator, { title: 'Combined beta group' });
    await Group.updateOne({ _id: a._id }, { status: 'voting' });

    let r = await as(admin).get('/api/admin/groups?search=combined&status=voting');
    expect(r.body.meta.total).toBe(1);
    expect(r.body.data[0].status).toBe('voting');
    r = await as(admin).get('/api/admin/groups?search=combined&status=forming');
    expect(r.body.meta.total).toBe(1);
    expect(r.body.data[0].status).toBe('forming');
    r = await as(admin).get('/api/admin/groups?search=nothingmatches&status=voting');
    expect(r.body.meta.total).toBe(0);
  });

  /* ----------------------------- group detail ----------------------------- */
  it('returns full group detail + real members, no sensitive account data', async () => {
    const creator = await register('buyer', { name: 'Detail Owner', email: `owner-${uid()}@example.com`, phone: '9000000001' });
    const g = await createGroup(creator, { description: 'Full detail test', city: 'Bengaluru' });
    const member = await register('buyer', { name: 'Second Member', phone: '9000000002', city: 'Bengaluru', state: 'Maharashtra' });
    await as(member).post(`/api/groups/${g._id}/join`);

    const res = await as(admin).get(`/api/admin/groups/${g._id}`);
    expect(res.status).toBe(200);
    const { group, members, memberOverview, activeMemberCount } = res.body.data;
    expect(group.title).toBe('Mumbai Swift collective');
    expect(group.description).toBe('Full detail test');
    expect(group.city).toBe('Bengaluru');
    expect(group.joinDeadline).toBeTruthy();
    expect(group.createdAt).toBeTruthy();
    expect(group.vehicle.manufacturer.name).toBe('Maruti Suzuki');
    expect(group.vehicle.model).toBe('Swift');
    expect(group.vehicle.variant).toBe('VXI BS6');
    expect(group.createdBy.name).toBe('Detail Owner');
    expect(group.targetSize).toBe(5);
    expect(group.minimumMembers).toBe(5);
    expect(group.maxCapacity).toBe(5);
    expect(group.status).toBe('forming');
    expect(group.editable.joinDeadline).toBe(true);
    expect(group.editable.vehicle).toBe(false);
    expect(group.editable.status).toBe(false);

    expect(activeMemberCount).toBe(2);
    expect(memberOverview.total).toBe(2);
    expect(memberOverview.active).toBe(2);
    expect(memberOverview.creators).toBe(1);
    const creatorRow = members.find((m) => m.isCreator);
    expect(creatorRow.role).toBe('creator');
    expect(creatorRow.user.name).toBe('Detail Owner');
    expect(creatorRow.user.phone).toBe('9000000001');
    expect(creatorRow.user.email).toContain('@example.com');
    expect(creatorRow.joinedAt).toBeTruthy();
    const second = members.find((m) => m.user?.name === 'Second Member');
    expect(second.isCreator).toBe(false);
    expect(second.user.phone).toBe('9000000002');
    expect(second.user.city).toBe('Bengaluru');
    // sensitive fields never exposed
    const s = JSON.stringify(res.body);
    expect(s).not.toMatch(/"password"/);
    expect(s).not.toMatch(/resetPasswordToken/);
    expect(s).not.toMatch(/cnicImage/);
    expect(s).not.toMatch(/\$2[aby]\$/); // bcrypt hash
  });

  it('members endpoint includes left members + handles missing user records', async () => {
    const creator = await register('buyer', { name: 'Member Tester' });
    const g = await createGroup(creator);
    const member = await register('buyer', { name: 'Leaving Member', city: 'Mumbai', state: 'Maharashtra' });
    await as(member).post(`/api/groups/${g._id}/join`);
    await as(member).post(`/api/groups/${g._id}/leave`);

    // member whose user record was removed
    const ghost = await register('buyer', { name: 'Ghost User', city: 'Mumbai', state: 'Maharashtra' });
    await as(ghost).post(`/api/groups/${g._id}/join`);
    await User.deleteOne({ _id: ghost.user._id });

    const res = await as(admin).get(`/api/admin/groups/${g._id}/members`);
    expect(res.status).toBe(200);
    const { members, overview } = res.body.data;
    expect(overview.total).toBe(3);
    expect(overview.active).toBe(2); // creator + ghost membership rows remain active; user data unavailable
    expect(overview.left).toBe(1);
    const left = members.find((m) => m.status === 'left');
    expect(left.user.name).toBe('Leaving Member');
    expect(left.leftAt).toBeTruthy();
    const ghostRow = members.find((m) => !m.userAvailable);
    expect(ghostRow).toBeTruthy(); // membership preserved, user unavailable
    expect(ghostRow.status).toBe('active');
  });

  /* ------------------------------- activity ------------------------------- */
  it('returns chronological real activity, no fabrication', async () => {
    const creator = await register('buyer', { name: 'Activity Owner' });
    const g = await createGroup(creator);
    const member = await register('buyer', { name: 'Joining Friend', city: 'Mumbai', state: 'Maharashtra' });
    await as(member).post(`/api/groups/${g._id}/join`);
    await as(member).post(`/api/groups/${g._id}/messages`).send({ text: 'hello everyone', type: 'message' });

    const res = await as(admin).get(`/api/admin/groups/${g._id}/activity`);
    expect(res.status).toBe(200);
    const { activity } = res.body.data;
    expect(activity.length).toBeGreaterThanOrEqual(3);
    // chronological
    const times = activity.map((a) => new Date(a.at).getTime());
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    const kinds = activity.map((a) => a.kind);
    expect(kinds).toContain('group_created');
    expect(kinds).toContain('member_joined');
    expect(kinds).toContain('message');
  });

  /* --------------------------------- edit --------------------------------- */
  it('updates editable fields and persists to MongoDB + audit', async () => {
    const creator = await register('buyer');
    const g = await createGroup(creator);
    const newDeadline = new Date(Date.now() + 14 * 86400000).toISOString();

    const res = await as(admin).patch(`/api/admin/groups/${g._id}`).send({
      title: 'Updated collective title',
      description: 'Updated description',
      city: 'Pune',
      joinDeadline: newDeadline,
      expectedPurchaseTimeframe: 'within 2 weeks of selection',
      additionalRequirements: 'Must have valid insurance',
      targetSize: 8,
    });
    expect(res.status).toBe(200);
    expect(res.body.data.group.title).toBe('Updated collective title');

    const fresh = await Group.findById(g._id).lean();
    expect(fresh.title).toBe('Updated collective title');
    expect(fresh.description).toBe('Updated description');
    expect(fresh.city).toBe('Pune');
    expect(fresh.targetSize).toBe(8);
    expect(fresh.expectedPurchaseTimeframe).toBe('within 2 weeks of selection');
    expect(fresh.additionalRequirements).toBe('Must have valid insurance');
    expect(new Date(fresh.joinDeadline).getTime()).toBe(new Date(newDeadline).getTime());

    const auditLog = await AuditLog.findOne({ action: 'group.update', targetId: String(g._id) });
    expect(auditLog).toBeTruthy();
    expect(auditLog.actor.toString()).toBe(admin.user._id.toString());

    // persists after refresh
    const re = await as(admin).get(`/api/admin/groups/${g._id}`);
    expect(re.body.data.group.title).toBe('Updated collective title');
  });

  it('rejects invalid edits', async () => {
    const creator = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    const g = await createGroup(creator);
    const member = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    await as(member).post(`/api/groups/${g._id}/join`);
    const agent = as(admin);
    const url = `/api/admin/groups/${g._id}`;

    // title too short
    expect((await agent.patch(url).send({ title: 'no' })).status).toBe(400);
    // nothing provided
    expect((await agent.patch(url).send({})).status).toBe(400);
    // invalid date
    expect((await agent.patch(url).send({ joinDeadline: 'not-a-date' })).status).toBe(400);
    // deadline in the past for recruiting group
    expect((await agent.patch(url).send({ joinDeadline: new Date(Date.now() - 86400000).toISOString() })).status).toBe(400);
    // capacity below current membership (2 active members)
    expect((await agent.patch(url).send({ targetSize: 1 })).status).toBe(400);
    expect((await agent.patch(url).send({ maxCapacity: 1 })).status).toBe(400);
    // 4 >= current membership(2), no artificial min-5 -> allowed now
    const r = await agent.patch(url).send({ targetSize: 4 });
    expect(r.status).toBe(200);
    // no arbitrary status change
    const s = await agent.patch(url).send({ status: 'completed' });
    // status is not an editable field; schema strips it -> 'No editable fields provided'
    expect(s.status).toBe(400);
    // no vehicle change
    const v = await agent.patch(url).send({ vehicle: vehicle._id });
    expect(v.status).toBe(400);
    // overlong description
    expect((await agent.patch(url).send({ description: 'x'.repeat(1201) })).status).toBe(400);
  });

  it('blocks capacity reduction below current membership', async () => {
    const creator = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    const g = await createGroup(creator, { targetSize: 5 });
    const m1 = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    const m2 = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    await as(m1).post(`/api/groups/${g._id}/join`);
    await as(m2).post(`/api/groups/${g._id}/join`); // 3 active members, target 5, still forming

    // targetSize=3 equals current membership(3)... but reducing maximum capacity below current is blocked
    const res = await as(admin).patch(`/api/admin/groups/${g._id}`).send({ maxCapacity: 2 });
    expect(res.status).toBe(400);
    // reducing target below current membership is also blocked
    const res2 = await as(admin).patch(`/api/admin/groups/${g._id}`).send({ targetSize: 2 });
    expect(res2.status).toBe(400);
    const fresh = await Group.findById(g._id).lean();
    expect(fresh.targetSize).toBe(5);
  });

it('membership limits editable on non-terminal groups; joining deadline only while recruiting', async () => {
    const creator = await register('buyer');
    const g = await createGroup(creator);
    // move to locked
    await Group.updateOne({ _id: g._id }, { status: 'locked' });
    // member count=1, locked; membership sizing still allowed when lifecycle allows; target>=current
    const lockedRes = await as(admin).patch(`/api/admin/groups/${g._id}`).send({ targetSize: 9 });
    expect(lockedRes.status).toBe(200);
    // joining deadline editing not allowed once locked
    const dl = await as(admin).patch(`/api/admin/groups/${g._id}`).send({ joinDeadline: new Date(Date.now() + 999999999).toISOString() });
    expect(dl.status).toBe(400);
    // but metadata still editable
    const okRes = await as(admin).patch(`/api/admin/groups/${g._id}`).send({ description: 'still editable' });
    expect(okRes.status).toBe(200);
    // terminal group cannot change membership
    await Group.updateOne({ _id: g._id }, { status: 'cancelled' });
    const term = await as(admin).patch(`/api/admin/groups/${g._id}`).send({ targetSize: 12 });
    expect(term.status).toBe(400);
  });

  /* -------------------------------- delete -------------------------------- */
  it('soft-deletes: removed from listings, history preserved, audited', async () => {
    const creator = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    const g = await createGroup(creator);
    const member = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    await as(member).post(`/api/groups/${g._id}/join`);
    await GroupMessage.create({ group: g._id, author: creator.user._id, type: 'system', text: 'Group created.' });

    const before = await GroupMember.countDocuments({ group: g._id });
    expect(before).toBe(2);

    const res = await as(admin).delete(`/api/admin/groups/${g._id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.mode).toBe('soft_delete');
    expect(res.body.data.preserved.members).toBe(2);

    // nothing hard-deleted
    expect(await Group.countDocuments({ _id: g._id })).toBe(1);
    expect(await GroupMember.countDocuments({ group: g._id })).toBe(2);
    const group = await Group.findById(g._id).lean();
    expect(group.isDeleted).toBe(true);
    expect(group.deletedAt).toBeTruthy();
    expect(group.deletedBy.toString()).toBe(admin.user._id.toString());
    expect(await GroupMessage.countDocuments({ group: g._id })).toBeGreaterThan(0);

    // removed from normal operational listings
    const adminList = await as(admin).get('/api/admin/groups');
    expect(adminList.body.meta.total).toBe(0);
    const publicList = await as(creator).get('/api/groups');
    expect(publicList.body.data.length).toBe(0);
    // detail 404
    expect((await as(admin).get(`/api/admin/groups/${g._id}`)).status).toBe(404);
    // cannot join a deleted group
    expect((await as(member).post(`/api/groups/${g._id}/join`)).status).toBeGreaterThanOrEqual(400);
    // audit
    expect(await AuditLog.findOne({ action: 'group.delete', targetId: String(g._id) })).toBeTruthy();
    // double delete conflict
    expect((await as(admin).delete(`/api/admin/groups/${g._id}`)).status).toBe(409);
  });

  /* ----------------------------- force cancel ----------------------------- */
  it('force-cancels with validation, preserves records, notifies, audits, blocks participation', async () => {
    const creator = await register('buyer', { name: 'Cancel Target', city: 'Mumbai', state: 'Maharashtra' });
    const g = await createGroup(creator);
    const member = await register('buyer', { name: 'Affected Member', city: 'Mumbai', state: 'Maharashtra' });
    await as(member).post(`/api/groups/${g._id}/join`);
    await Group.updateOne({ _id: g._id }, { status: 'forming' });

    const agent = as(admin);
    // reason required + validated
    expect((await agent.post(`/api/admin/groups/${g._id}/cancel`).send({})).status).toBe(400);
    expect((await agent.post(`/api/admin/groups/${g._id}/cancel`).send({ reason: 'x' })).status).toBe(400);
    expect((await agent.post(`/api/admin/groups/${g._id}/cancel`).send({ reason: '   ' })).status).toBe(400);

    const memberCountBefore = await GroupMember.countDocuments({ group: g._id });
    const msgCountBefore = await GroupMessage.countDocuments({ group: g._id });

    const res = await agent.post(`/api/admin/groups/${g._id}/cancel`).send({ reason: 'Repeated policy violations by members' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('cancelled');

    const group = await Group.findById(g._id).lean();
    expect(group.status).toBe('cancelled');
    expect(group.closeReason).toBe('admin_cancelled');
    expect(group.cancellationReason).toBe('Repeated policy violations by members');
    expect(group.cancelledBy.toString()).toBe(admin.user._id.toString());
    expect(group.cancelledAt).toBeTruthy();
    expect(group.closedAt).toBeTruthy();

    // nothing deleted
    expect(await GroupMember.countDocuments({ group: g._id })).toBe(memberCountBefore);
    // persistent system activity record added
    expect(await GroupMessage.countDocuments({ group: g._id })).toBe(msgCountBefore + 1);

    // persistent notifications for affected users
    const notes = await Notification.find({ type: 'group_cancelled' });
    const recipients = notes.map((n) => n.recipient.toString());
    expect(recipients).toContain(member.user._id.toString());
    expect(recipients).toContain(creator.user._id.toString());
    expect(notes[0].message).toMatch(/Repeated policy violations/);

    // administrative activity history
    const audit = await AuditLog.findOne({ action: 'group.force_cancel', targetId: String(g._id) });
    expect(audit).toBeTruthy();
    expect(audit.actor.toString()).toBe(admin.user._id.toString());
    expect(audit.metadata.reason).toBe('Repeated policy violations by members');

    // activity feed includes cancellation
    const act = await agent.get(`/api/admin/groups/${g._id}/activity`);
    const kinds = act.body.data.activity.map((a) => a.title);
    expect(kinds.some((t) => /cancelled/i.test(t))).toBe(true);

    // further participation blocked
    expect((await as(member).post(`/api/groups/${g._id}/join`)).status).toBeGreaterThanOrEqual(400);
    expect((await as(member).post(`/api/groups/${g._id}/messages`).send({ text: 'hi again' })).status).toBeGreaterThanOrEqual(400);
    // already cancelled -> ineligible
    expect((await agent.post(`/api/admin/groups/${g._id}/cancel`).send({ reason: 'cancel again please' })).status).toBe(400);
  });

  it('handles ineligible groups: completed cannot be force-cancelled', async () => {
    const creator = await register('buyer');
    const g = await createGroup(creator);
    await Group.updateOne({ _id: g._id }, { status: 'completed', completedAt: new Date() });
    const res = await as(admin).post(`/api/admin/groups/${g._id}/cancel`).send({ reason: 'want to cancel anyway' });
    expect(res.status).toBe(400);
  });

  it('does not bypass purchase-record safeguards when purchases exist', async () => {
    const creator = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    const g = await createGroup(creator);
    const dealerUser = await register('dealer', { name: 'Safe Dealer' });
    const Dealer = require('../models/Dealer');
    const dealer = await Dealer.findOne({ user: dealerUser.user._id });
    const offer = await DealerOffer.create({
      group: g._id, dealer: dealer._id, pricePerUnit: 700000, discount: 0, finalPrice: 700000,
      deliveryDays: 7, validityDays: 7, expiresAt: new Date(Date.now() + 86400000), status: 'selected',
    });
    await Group.updateOne({ _id: g._id }, { status: 'deal_selected', selectedOffer: offer._id });
    await Purchase.create({
      group: g._id, offer: offer._id, dealer: dealer._id, buyer: creator.user._id, vehicle: vehicle._id,
      unitPrice: 700000, totalAmount: 700000, status: 'verified',
    });

    const res = await as(admin).post(`/api/admin/groups/${g._id}/cancel`).send({ reason: 'admin wants to cancel' });
    expect(res.status).toBe(409);
    const group = await Group.findById(g._id).lean();
    expect(group.status).toBe('deal_selected'); // untouched
    expect(await Purchase.countDocuments({ group: g._id })).toBe(1); // purchase preserved
  });

  it('blocks new quotations after force-cancel', async () => {
    const creator = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    const g = await createGroup(creator);
    // locked group with quotation window open + verified dealer
    const dealerUser = await register('dealer', { name: 'Locked Dealer' });
    const Dealer = require('../models/Dealer');
    const dealer = await Dealer.findOne({ user: dealerUser.user._id });
    await Dealer.updateOne({ _id: dealer._id }, { verificationStatus: 'verified' });
    await Group.updateOne({ _id: g._id }, { status: 'locked', quoteDeadline: new Date(Date.now() + 86400000) });

    await as(admin).post(`/api/admin/groups/${g._id}/cancel`).send({ reason: 'closing this group down' });

    const offerRes = await as(dealerUser).post(`/api/offers/groups/${g._id}`).send({
      pricePerUnit: 700000, discount: 0, finalPrice: 700000, deliveryDays: 7, validityDays: 7,
    });
    expect(offerRes.status).toBeGreaterThanOrEqual(400);
    expect(await DealerOffer.countDocuments({ group: g._id })).toBe(0);
  });

  /* ------------------------------- voting ------------------------------- */
  it('force-cancelling a voting group preserves votes and blocks further voting', async () => {
    const creator = await register('buyer', { city: 'Mumbai', state: 'Maharashtra' });
    const g = await createGroup(creator);
    const dealerUser = await register('dealer');
    const Dealer = require('../models/Dealer');
    const dealer = await Dealer.findOne({ user: dealerUser.user._id });
    const offer = await DealerOffer.create({
      group: g._id, dealer: dealer._id, pricePerUnit: 700000, discount: 0, finalPrice: 700000,
      deliveryDays: 7, validityDays: 7, expiresAt: new Date(Date.now() + 86400000), status: 'active',
    });
    await Group.updateOne({ _id: g._id }, { status: 'voting', votingRound: 1, voteDeadline: new Date(Date.now() + 86400000) });
    await Vote.create({ group: g._id, offer: offer._id, voter: creator.user._id, round: 1 });

    await as(admin).post(`/api/admin/groups/${g._id}/cancel`).send({ reason: 'stopping voting now' });

    expect(await Vote.countDocuments({ group: g._id })).toBe(1);
    const voteRes = await as(creator).post(`/api/votes/${g._id}`).send({ offer: offer._id });
    expect(voteRes.status).toBeGreaterThanOrEqual(400);
    expect(await DealerOffer.countDocuments({ group: g._id })).toBe(1); // quotation preserved
  });
});
