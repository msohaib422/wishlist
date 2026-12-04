const { request, app, register, createAdmin, as } = require('./helpers');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const DealerOffer = require('../models/DealerOffer');
const SavedGroup = require('../models/SavedGroup');

let admin, dealer, eligible, forming, cancelled, expiredWindow, vehicle;

async function makeGroup(overrides = {}) {
  const creator = await register('buyer');
  const res = await as(creator).post('/api/groups').send({
    vehicle: vehicle._id,
    title: 'Group for eligible marketplace test',
    targetSize: 5,
    joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    city: 'Lahore',
    state: 'Punjab',
  });
  const id = res.body.data.group._id;
  // Reach the target with real active memberships.
  for (let i = 0; i < 5; i++) {
    const member = await register('buyer');
    await GroupMember.create({ group: id, user: member.user._id, role: 'member', status: 'active' });
  }
  return Group.findByIdAndUpdate(id, overrides, { new: true });
}

beforeEach(async () => {
  admin = await createAdmin();
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Eligible Motors' });
  const v = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'Opportunity',
    variant: 'Premium',
    year: new Date().getFullYear(),
    bodyType: 'SUV',
    fuelType: 'Petrol',
    transmission: 'Automatic',
    exShowroomPrice: 2500000,
    features: ['Sunroof', 'Leather seats'],
  });
  vehicle = v.body.data;
  eligible = await makeGroup({ status: 'locked', lockedAt: new Date(), quoteDeadline: new Date(Date.now() + 3 * 86400000) });
  forming = await makeGroup({ status: 'forming' });
  cancelled = await makeGroup({ status: 'cancelled', lockedAt: new Date(), quoteDeadline: new Date(Date.now() + 3 * 86400000) });
  expiredWindow = await makeGroup({ status: 'locked', lockedAt: new Date(Date.now() - 10 * 86400000), quoteDeadline: new Date(Date.now() - 86400000) });
  dealer = await register('dealer');
});

const verify = () => as(admin).patch(`/api/admin/dealers/${dealer.user.dealer._id}/decision`).send({ decision: 'verified' });

describe('Dealer eligible groups marketplace', () => {
  it('lists only genuinely eligible groups and reports real dashboard metrics', async () => {
    await verify();
    const res = await as(dealer).get('/api/offers/eligible');
    expect(res.status).toBe(200);
    const ids = res.body.data.items.map((i) => i._id);
    expect(ids).toContain(String(eligible._id));
    expect(ids).not.toContain(String(forming._id));
    expect(ids).not.toContain(String(cancelled._id));
    expect(ids).not.toContain(String(expiredWindow._id));
    expect(res.body.data.summary.total).toBe(1);
    expect(res.body.data.summary.newCount).toBe(1);
    expect(res.body.data.summary.quotedCount).toBe(0);
    const item = res.body.data.items[0];
    expect(item.memberCount).toBeGreaterThanOrEqual(5);
    expect(item.targetSize).toBe(5);
    expect(item.isEligible).toBe(true);
    expect(item.vehicle.manufacturer).toBe('Eligible Motors');
    expect(item.vehicle.condition.key).toBe('current_year');
    expect(item.members).toBeUndefined(); // no private member data
  });

  it('supports search, filters and sorting against real records', async () => {
    await verify();
    const search = await as(dealer).get('/api/offers/eligible').query({ search: 'Opportunity' });
    expect(search.body.data.items).toHaveLength(1);
    const noMatch = await as(dealer).get('/api/offers/eligible').query({ search: 'no-such-model' });
    expect(noMatch.body.data.items).toHaveLength(0);
    const category = await as(dealer).get('/api/offers/eligible').query({ category: 'Sedan' });
    expect(category.body.data.items).toHaveLength(0);
    const condition = await as(dealer).get('/api/offers/eligible').query({ condition: 'older' });
    expect(condition.body.data.items).toHaveLength(0);
    const closed = await as(dealer).get('/api/offers/eligible').query({ view: 'closed', sort: 'oldest' });
    expect(closed.status).toBe(200);
    expect(closed.body.data.items.map((i) => i._id)).toContain(String(expiredWindow._id));
  });

  it('persists saved opportunities across requests', async () => {
    await verify();
    const save = await as(dealer).post(`/api/offers/saved/${eligible._id}`);
    expect(save.status).toBe(200);
    expect(await SavedGroup.countDocuments({ dealer: dealer.user.dealer._id, group: eligible._id })).toBe(1);
    const saved = await as(dealer).get('/api/offers/eligible').query({ view: 'saved' });
    expect(saved.body.data.items.map((i) => i._id)).toEqual([String(eligible._id)]);
    expect(saved.body.data.summary.savedCount).toBe(1);
    const removed = await as(dealer).delete(`/api/offers/saved/${eligible._id}`);
    expect(removed.status).toBe(200);
    expect(await SavedGroup.countDocuments()).toBe(0);
  });

  it('exposes dealer-safe group detail with quotation information', async () => {
    await verify();
    const res = await as(dealer).get(`/api/offers/eligible/${eligible._id}`);
    expect(res.status).toBe(200);
    const o = res.body.data.opportunity;
    expect(o.reference).toMatch(/^EG-/);
    expect(o.quotation.canSubmit).toBe(true);
    expect(o.quotation.alreadyOffered).toBe(false);
    expect(o.buyerRequirements.description).toBeDefined();
    expect(o.delivery.location).toContain('Lahore');
    expect(o.members).toBeUndefined();
    expect(o.messages).toBeUndefined();
  });

  it('blocks unverified dealers from quoting but allows informational browsing', async () => {
    const blocked = await as(dealer).get('/api/offers/eligible');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('VERIFICATION_REQUIRED');
    const preview = await as(dealer).get('/api/offers/eligible/preview');
    expect(preview.status).toBe(200);
    expect(preview.body.data.items.length).toBe(1);
    const submit = await as(dealer).post(`/api/offers/groups/${eligible._id}`).send({
      pricePerUnit: 2500000, finalPrice: 2400000, deliveryDays: 15, validityDays: 7,
    });
    expect(submit.status).toBe(403);
    expect(submit.body.code).toBe('VERIFICATION_REQUIRED');
  });

  it('submits through the existing quotation system and prevents duplicates', async () => {
    await verify();
    const payload = {
      pricePerUnit: 2500000, finalPrice: 2400000, deliveryDays: 15, validityDays: 7,
      deliveryCharges: 5000, warranty: '3 years', availability: 'in_stock',
    };
    const res = await as(dealer).post(`/api/offers/groups/${eligible._id}`).send(payload);
    expect(res.status).toBe(201);
    expect(await DealerOffer.countDocuments({ group: eligible._id, dealer: dealer.user.dealer._id })).toBe(1);

    const again = await as(dealer).post(`/api/offers/groups/${eligible._id}`).send(payload);
    expect(again.status).toBe(409);

    const listed = await as(dealer).get('/api/offers/eligible');
    expect(listed.body.data.summary.quotedCount).toBe(1);
    expect(listed.body.data.items[0].alreadyOffered).toBe(true);
    expect(listed.body.data.items[0].status).toBe('quoted');

    const mine = await as(dealer).get('/api/offers/mine');
    expect(mine.body.data.some((o) => String(o.group._id) === String(eligible._id))).toBe(true);
  });
});
