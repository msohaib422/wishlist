const { register, createAdmin, as } = require('./helpers');
const Group = require('../models/Group');
const Notification = require('../models/Notification');
const { notify } = require('../services/notification.service');

describe('Admin notification lifecycle', () => {
  it('creates a real notification when a dealer registers and exposes it in the admin inbox', async () => {
    const admin = await createAdmin();
    await register('dealer', { name: 'New Dealer' });

    const list = await as(admin).get('/api/admin/notifications');
    expect(list.status).toBe(200);
    expect(Array.isArray(list.body.data)).toBe(true);
    const note = list.body.data.find((n) => n.type === 'dealer_registered');
    expect(note).toBeTruthy();
    expect(note.title).toBe('New dealer registration');
    expect(note.message).toContain('New Dealer registered');
    expect(note.link).toBe('/admin/dealers');
    expect(note.read).toBe(false);
    expect(note.createdAt).toBeTruthy();
  });

  it('records admin notifications for group creation and new quotation submissions', async () => {
    const admin = await createAdmin();
    const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: `Notice Motors ${Date.now()}` });
    const vehicle = await as(admin).post('/api/catalog/vehicles').send({
      manufacturer: mfr.body.data._id,
      model: 'Noticea',
      variant: 'Base',
      year: 2024,
      bodyType: 'SUV',
      fuelType: 'Petrol',
      transmission: 'Automatic',
      exShowroomPrice: 2000000,
    });
    const creator = await register('buyer');
    const created = await as(creator).post('/api/groups').send({
      vehicle: vehicle.body.data._id,
      title: 'Notifications test group',
      targetSize: 5,
      joinDeadline: new Date(Date.now() + 7 * 86400000).toISOString(),
      city: 'Mumbai',
      state: 'Maharashtra',
    });
    expect(created.status).toBe(201);
    await Group.findByIdAndUpdate(created.body.data.group._id, {
      status: 'locked',
      lockedAt: new Date(),
      quoteDeadline: new Date(Date.now() + 2 * 86400000),
    }, { new: true });

    const dealer = await register('dealer');
    await as(admin).patch(`/api/admin/dealers/${dealer.user.dealer._id}/decision`).send({ decision: 'verified' });
    const offer = await as(dealer).post(`/api/offers/groups/${created.body.data.group._id}`).send({
      pricePerUnit: 2000000,
      finalPrice: 1900000,
      deliveryDays: 15,
      validityDays: 7,
    });
    expect(offer.status).toBe(201);

    const inbox = await as(admin).get('/api/admin/notifications');
    const types = inbox.body.data.map((n) => n.type);
    expect(types).toContain('group_created');
    expect(types).toContain('offer_submitted');
  });

  it('enforces administrator authorization and keeps inboxes recipient-scoped', async () => {
    const admin = await createAdmin();
    const dealer = await register('dealer');

    const forbidden = await as(dealer).get('/api/admin/notifications');
    expect(forbidden.status).toBe(403);
    const forbiddenCount = await as(dealer).get('/api/admin/notifications/unread-count');
    expect(forbiddenCount.status).toBe(403);

    const count = await as(admin).get('/api/admin/notifications/unread-count');
    expect(count.status).toBe(200);
    expect(count.body.data.count).toBeGreaterThan(0);

    const dealerInbox = await as(dealer).get('/api/notifications');
    expect(dealerInbox.body.data.some((n) => n.type === 'dealer_registered')).toBe(false);
  });

  it('marks one and then all as read, updating the unread count without deleting history', async () => {
    const admin = await createAdmin();
    await register('dealer');
    await register('dealer');

    const before = await as(admin).get('/api/admin/notifications/unread-count');
    const initial = before.body.data.count;
    expect(initial).toBeGreaterThanOrEqual(2);

    const list = await as(admin).get('/api/admin/notifications');
    const id = list.body.data[0]._id;
    const one = await as(admin).post(`/api/admin/notifications/${id}/read`);
    expect(one.body.data.notification.read).toBe(true);
    const afterOne = await as(admin).get('/api/admin/notifications/unread-count');
    expect(afterOne.body.data.count).toBe(initial - 1);

    const all = await as(admin).post('/api/admin/notifications/read-all');
    expect(all.status).toBe(200);
    const afterAll = await as(admin).get('/api/admin/notifications/unread-count');
    expect(afterAll.body.data.count).toBe(0);

    const history = await as(admin).get('/api/admin/notifications');
    expect(history.body.data.length).toBe(initial);
  });

  it('reports an empty inbox for an administrator with no notifications', async () => {
    const fresh = await createAdmin();
    const list = await as(fresh).get('/api/admin/notifications');
    expect(list.body.data).toEqual([]);
    const count = await as(fresh).get('/api/admin/notifications/unread-count');
    expect(count.body.data.count).toBe(0);
  });

  it('does not duplicate a persisted notification for the same event key', async () => {
    const admin = await createAdmin();
    const payload = {
      recipient: admin.user._id,
      type: 'system',
      title: 'Single event',
      message: 'One persisted record',
      dedupeKey: 'test:dedupe:one',
    };
    await notify(payload);
    await notify({ ...payload, title: 'Should be ignored' });

    const docs = await Notification.find({ recipient: admin.user._id, dedupeKey: 'test:dedupe:one' });
    expect(docs).toHaveLength(1);
    expect(docs[0].title).toBe('Single event');
  });
});
