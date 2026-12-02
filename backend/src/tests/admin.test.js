const { register, createAdmin, as, request, app } = require('./helpers');
const Notification = require('../models/Notification');
const Dealer = require('../models/Dealer');
const Review = require('../models/Review');
const Report = require('../models/Report');
const Manufacturer = require('../models/Manufacturer');
const Vehicle = require('../models/Vehicle');
const Purchase = require('../models/Purchase');
const mongoose = require('mongoose');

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

  it('lets an admin view, edit, accept, reject and delete a review', async () => {
    const admin = await createAdmin();
    const dealer = await register('dealer');
    const buyer = await register('buyer');
    const submitted = await as(buyer).post('/api/reviews').send({
      targetType: 'dealer',
      dealer: dealer.user.dealer._id,
      rating: 5,
      title: 'Before edit',
      comment: 'Original review text',
    });
    const id = submitted.body.data.review._id;
    const dealerId = dealer.user.dealer._id;

    // View: full review detail
    const details = await as(admin).get(`/api/reviews/admin/${id}`);
    expect(details.status).toBe(200);
    expect(details.body.data.review.title).toBe('Before edit');
    expect(details.body.data.review.comment).toBe('Original review text');
    expect(details.body.data.review.reviewer?.name).toBeTruthy();

    // Edit: content changes persist and drive the dealer rating once approved
    const edited = await as(admin).patch(`/api/reviews/admin/${id}`).send({ rating: 2, title: 'After edit', comment: 'Edited review text' });
    expect(edited.status).toBe(200);
    const persisted = await Review.findById(id);
    expect(persisted.title).toBe('After edit');
    expect(persisted.rating).toBe(2);
    expect(persisted.comment).toBe('Edited review text');

    // Accept: existing moderation endpoint
    const accepted = await as(admin).patch(`/api/reviews/admin/${id}/moderate`).send({ status: 'approved' });
    expect(accepted.status).toBe(200);
    expect((await Dealer.findById(dealerId)).rating).toMatchObject({ average: 2, count: 1 });

    // Reject: existing moderation endpoint with a reason
    const rejected = await as(admin).patch(`/api/reviews/admin/${id}/moderate`).send({ status: 'rejected', reason: 'Off topic' });
    expect(rejected.status).toBe(200);
    expect((await Review.findById(id)).rejectionReason).toBe('Off topic');
    expect((await Dealer.findById(dealerId)).rating).toMatchObject({ average: 0, count: 0 });

    // Delete: record is removed and rating stays consistent
    const removed = await as(admin).delete(`/api/reviews/admin/${id}`);
    expect(removed.status).toBe(200);
    expect(await Review.findById(id)).toBeNull();

    // Admin-only access is preserved
    expect((await as(buyer).get(`/api/reviews/admin/${id}`)).status).toBe(403);
  });

  it('shows a verified vehicle review to its buyer, admin and related dealer', async () => {
    const admin = await createAdmin();
    const dealer = await register('dealer');
    const buyer = await register('buyer');
    const manufacturer = await Manufacturer.create({ name: `Review Motors ${Date.now()}` });
    const vehicle = await Vehicle.create({
      manufacturer: manufacturer._id,
      model: 'Review Car',
      variant: 'Premium',
      year: 2025,
      bodyType: 'SUV',
      fuelType: 'Petrol',
      transmission: 'Automatic',
      exShowroomPrice: 1000000,
    });
    await Purchase.create({
      buyer: buyer.user._id,
      dealer: dealer.user.dealer._id,
      vehicle: vehicle._id,
      group: new mongoose.Types.ObjectId(),
      offer: new mongoose.Types.ObjectId(),
      unitPrice: 1000000,
      totalAmount: 1000000,
      status: 'verified',
      verifiedAt: new Date(),
    });

    const submitted = await as(buyer).post('/api/reviews').send({
      targetType: 'vehicle',
      vehicle: vehicle._id,
      rating: 5,
      comment: 'Excellent ownership experience.',
    });
    expect(submitted.status).toBe(201);
    expect(submitted.body.data.review.verifiedPurchase).toBe(true);

    const [buyerReviews, adminReviews, dealerReviews] = await Promise.all([
      as(buyer).get('/api/reviews/mine'),
      as(admin).get('/api/reviews/admin/pending'),
      as(dealer).get('/api/dealers/reviews/me'),
    ]);
    expect(buyerReviews.body.data.items.some((review) => review._id === submitted.body.data.review._id)).toBe(true);
    expect(adminReviews.body.data.some((review) => review._id === submitted.body.data.review._id)).toBe(true);
    expect(dealerReviews.status, JSON.stringify(dealerReviews.body)).toBe(200);
    expect(dealerReviews.body.data.items.some((review) => review._id === submitted.body.data.review._id)).toBe(true);
  });

  it('accepts and resolves user reports', async () => {
    const admin = await createAdmin();
    const buyer = await register('buyer');
    const report = await as(buyer).post('/api/reviews/reports').send({
      targetType: 'user',
      targetId: String(buyer.user._id),
      reason: 'fraud',
      description: 'This dealer made a misleading claim about pricing.',
    });
    expect(report.status).toBe(201);
    const duplicate = await as(buyer).post('/api/reviews/reports').send({
      targetType: 'user',
      targetId: String(buyer.user._id),
      reason: 'fraud',
      description: 'This dealer made a misleading claim about pricing.',
    });
    expect(duplicate.status).toBe(409);
    const resolved = await as(admin).patch(`/api/reviews/admin/reports/${report.body.data.report._id}`).send({ status: 'resolved', reason: 'Investigated' });
    expect(resolved.status).toBe(200);
    expect((await Report.findById(report.body.data.report._id)).status).toBe('resolved');

    // Reopening is reversible and persists.
    const reopened = await as(admin).patch(`/api/reviews/admin/reports/${report.body.data.report._id}`).send({ status: 'open' });
    expect(reopened.status).toBe(200);
    const reopenedReport = await Report.findById(report.body.data.report._id);
    expect(reopenedReport.status).toBe('open');
    expect(reopenedReport.resolvedAt).toBeFalsy();
  });

  it('lets an admin delete a report and keeps the action admin-only', async () => {
    const admin = await createAdmin();
    const buyer = await register('buyer');
    const created = await as(buyer).post('/api/reviews/reports').send({
      targetType: 'user',
      targetId: String(buyer.user._id),
      reason: 'other',
      description: 'Reporting an unrelated issue with my account.',
    });
    const id = created.body.data.report._id;
    expect((await as(buyer).delete(`/api/reviews/admin/reports/${id}`)).status).toBe(403);
    const removed = await as(admin).delete(`/api/reviews/admin/reports/${id}`);
    expect(removed.status).toBe(200);
    expect(await Report.findById(id)).toBeNull();
  });
});
