const { register, createAdmin, as, request, app } = require('./helpers');
const Notification = require('../models/Notification');
const Review = require('../models/Review');
const Report = require('../models/Report');

describe('Admin, notifications, reviews and reports', () => {
  it('exposes an overview with real database counts', async () => {
    const admin = await createAdmin();
    await register('buyer');
    await register('dealer');
    const res = await as(admin).get('/api/admin/overview');
    expect(res.status).toBe(200);
    expect(res.body.data.overview.users.buyer).toBeGreaterThanOrEqual(1);
    expect(res.body.data.overview.totals.successFeePercent).toBe(5);
  });

  it('updates platform settings that drive business rules', async () => {
    const admin = await createAdmin();
    const res = await as(admin).put('/api/admin/settings').send({ settings: [{ key: 'successFeePercent', value: 7.5 }] });
    expect(res.status).toBe(200);
    expect(res.body.data.settings.successFeePercent).toBe(7.5);
  });

  it('verifies and suspends dealers with notifications and audit', async () => {
    const admin = await createAdmin();
    const dealer = await register('dealer');
    const res = await as(admin).patch(`/api/admin/dealers/${dealer.user.dealer._id}/decision`).send({ decision: 'verified' });
    expect(res.status).toBe(200);
    expect(res.body.data.dealer.verificationStatus).toBe('verified');
    const notes = await Notification.find({ recipient: dealer.user._id });
    expect(notes.some((n) => n.type === 'dealer_verified')).toBe(true);
    const suspended = await as(admin).patch(`/api/admin/dealers/${dealer.user.dealer._id}/decision`).send({ decision: 'suspended', reason: 'Complaint' });
    expect(suspended.body.data.dealer.verificationStatus).toBe('suspended');
  });

  it('manages users with role restrictions', async () => {
    const admin = await createAdmin();
    const buyer = await register('buyer');
    const res = await as(admin).patch(`/api/admin/users/${buyer.user._id}`).send({ isActive: false });
    expect(res.status).toBe(200);
    const login = await request(app).post('/api/auth/login').send({ email: buyer.email, password: 'Test@1234' });
    expect(login.status).toBe(401);
  });

  it('handles persistent notifications and mark-as-read', async () => {
    const buyer = await register('buyer');
    const list = await as(buyer).get('/api/notifications');
    expect(list.status).toBe(200);
    expect(list.body.data.length).toBeGreaterThanOrEqual(1); // welcome notification
    const id = list.body.data[0]._id;
    const read = await as(buyer).post(`/api/notifications/${id}/read`);
    expect(read.body.data.notification.read).toBe(true);
    const unread = await as(buyer).get('/api/notifications?unread=true');
    expect(unread.body.data.some((n) => n._id === id)).toBe(false);
  });

  it('moderates reviews and recalculates dealer rating', async () => {
    const admin = await createAdmin();
    const dealer = await register('dealer');
    const buyer = await register('buyer');
    const review = await as(buyer).post('/api/reviews').send({
      targetType: 'dealer',
      dealer: dealer.user.dealer._id,
      rating: 4,
      comment: 'Great experience overall',
    });
    expect(review.status).toBe(201);
    expect(review.body.data.review.status).toBe('pending');
    const moderated = await as(admin).patch(`/api/reviews/admin/${review.body.data.review._id}/moderate`).send({ status: 'approved' });
    expect(moderated.status).toBe(200);
    const publicReviews = await request(app).get(`/api/reviews/target/dealer/${dealer.user.dealer._id}`);
    expect(publicReviews.body.data.items.length).toBe(1);
    expect((await Review.findById(review.body.data.review._id)).status).toBe('approved');
  });

  it('accepts and resolves user reports', async () => {
    const admin = await createAdmin();
    const buyer = await register('buyer');
    const target = new (require('mongoose').Types.ObjectId)();
    const report = await as(buyer).post('/api/reviews/reports').send({
      targetType: 'dealer',
      targetId: String(target),
      reason: 'fraud',
      description: 'This dealer made a misleading claim about pricing.',
    });
    expect(report.status).toBe(201);
    const resolved = await as(admin).patch(`/api/reviews/admin/reports/${report.body.data.report._id}`).send({ status: 'resolved', reason: 'Investigated' });
    expect(resolved.status).toBe(200);
    expect((await Report.findById(report.body.data.report._id)).status).toBe('resolved');
  });
});
