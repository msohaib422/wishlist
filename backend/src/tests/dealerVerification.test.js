const { request, app, register, createAdmin, as } = require('./helpers');
const Dealer = require('../models/Dealer');
const DealerVerification = require('../models/DealerVerification');
const User = require('../models/User');
const Notification = require('../models/Notification');
const Group = require('../models/Group');
const Vehicle = require('../models/Vehicle');
const Manufacturer = require('../models/Manufacturer');

const IDENTITY = {
  legalName: 'Test Motors Private Limited',
  displayName: 'Test Motors',
  businessType: 'Private limited company',
  registrationType: 'NTN',
  registrationNumber: '12345678',
  yearEstablished: 2015,
  phone: '0300 1234567',
  email: 'sales@testmotors.pk',
  website: 'https://testmotors.pk',
};
const REPRESENTATIVE = {
  fullName: 'Ahmed Khan',
  designation: 'Managing Director',
  cnic: '12345-1234567-1',
  contactNumber: '0300 7654321',
  email: 'owner@testmotors.pk',
};
const ADDRESS = {
  line1: '42 Main Boulevard', line2: 'Ground Floor', city: 'Lahore', state: 'Punjab',
  postalCode: '54000', country: 'Pakistan', serviceAreas: 'Lahore, Gujranwala', showroomInfo: 'Large showroom with service centre',
};
const OPERATIONS = {
  description: 'A trusted multi-brand dealership serving customers across Punjab since 2015.',
  yearsInBusiness: 10,
  dealershipType: 'Multi-brand showroom',
  specialization: 'Japanese sedans and SUVs',
  vehicleCategories: 'Sedans, SUVs, Hatchbacks',
  brands: 'Toyota, Honda, Hyundai',
  serviceAreas: 'Lahore, Gujranwala',
  showroomInfo: 'Test drive vehicles available',
  operatingHours: 'Mon-Sat 10:00-19:00',
};

async function saveSection(session, section, data) {
  return as(session).patch(`/api/dealers/verification/sections/${section}`).send({ section, data });
}

async function completeAll(session) {
  for (const [section, data] of Object.entries({ identity: IDENTITY, representative: REPRESENTATIVE, address: ADDRESS, operations: OPERATIONS })) {
    const res = await saveSection(session, section, data);
    if (res.status !== 200) throw new Error(`${section} failed: ${JSON.stringify(res.body)}`);
  }
}

describe('Dealer verification workflow', () => {
  let dealer, admin;

  beforeEach(async () => {
    dealer = await register('dealer');
    admin = await createAdmin();
  });

  it('starts empty, validates sections, saves progress and submits without documents', async () => {
    const initial = await as(dealer).get('/api/dealers/verification');
    expect(initial.status).toBe(200);
    expect(initial.body.data.verification.status).toBe('not_started');
    expect(initial.body.data.verification.completion.percent).toBe(0);

    const bad = await saveSection(dealer, 'representative', { ...REPRESENTATIVE, cnic: '123' });
    expect(bad.status).toBe(422);

    await saveSection(dealer, 'identity', IDENTITY);
    const partial = await as(dealer).get('/api/dealers/verification');
    expect(partial.body.data.verification.status).toBe('in_progress');
    expect(partial.body.data.verification.sections.identity.legalName).toBe(IDENTITY.legalName);

    await completeAll(dealer);
    const before = await as(dealer).get('/api/dealers/verification');
    expect(before.body.data.verification.completion.percent).toBe(100);

    const blocked = await as(dealer).post('/api/dealers/verification/submit').send({ confirmAccurate: false });
    expect(blocked.status).toBe(400);

    const submitted = await as(dealer).post('/api/dealers/verification/submit').send({ confirmAccurate: true });
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.verification.status).toBe('submitted');
    expect(submitted.body.data.verification.submissions).toHaveLength(1);

    const d = await Dealer.findOne({ user: dealer.user._id });
    expect(d.verificationStatus).toBe('submitted');
    expect(d.documents).toHaveLength(0);

    const duplicate = await as(dealer).post('/api/dealers/verification/submit').send({ confirmAccurate: true });
    expect(duplicate.status).toBe(409);
  });

  it('supports admin review, feedback, resubmission and approval with preserved history', async () => {
    await completeAll(dealer);
    await as(dealer).post('/api/dealers/verification/submit').send({ confirmAccurate: true });

    const adminView = await as(admin).get(`/api/admin/dealers/${(await Dealer.findOne({ user: dealer.user._id }))._id}/verification`);
    expect(adminView.status).toBe(200);
    expect(adminView.body.data.verification.sections.representative.cnic).toBe(REPRESENTATIVE.cnic);
    expect(adminView.body.data.verification.status).toBe('under_review');

    const feedback = await as(admin).patch(`/api/admin/dealers/${(await Dealer.findOne({ user: dealer.user._id }))._id}/decision`)
      .send({ decision: 'action_required', reason: 'Please correct the CNIC number', section: 'representative' });
    expect(feedback.status).toBe(200);

    const dealerView = await as(dealer).get('/api/dealers/verification');
    expect(dealerView.body.data.verification.status).toBe('action_required');
    expect(dealerView.body.data.verification.feedback.message).toContain('CNIC');

    await saveSection(dealer, 'representative', { ...REPRESENTATIVE, cnic: '12345-1234568-2' });
    const resubmit = await as(dealer).post('/api/dealers/verification/submit').send({ confirmAccurate: true });
    expect(resubmit.status).toBe(200);
    expect(resubmit.body.data.verification.revision).toBe(2);
    expect(resubmit.body.data.verification.submissions).toHaveLength(2);
    expect(resubmit.body.data.verification.history.some((h) => h.action === 'feedback_requested')).toBe(true);

    const appDoc = await DealerVerification.findOne({ user: dealer.user._id });
    const approval = await as(admin).patch(`/api/admin/dealers/${appDoc.dealer}/decision`).send({ decision: 'verified' });
    expect(approval.status).toBe(200);

    const d = await Dealer.findOne({ user: dealer.user._id });
    expect(d.verificationStatus).toBe('verified');
    const eligible = await as(dealer).get('/api/offers/eligible');
    expect(eligible.status).toBe(200);
    expect((await DealerVerification.findOne({ user: dealer.user._id })).history.some((h) => h.action === 'approved')).toBe(true);
  });

  it('requires a reason when rejecting and keeps dealers blocked while unverified', async () => {
    await completeAll(dealer);
    await as(dealer).post('/api/dealers/verification/submit').send({ confirmAccurate: true });
    const d = await Dealer.findOne({ user: dealer.user._id });
    const noReason = await as(admin).patch(`/api/admin/dealers/${d._id}/decision`).send({ decision: 'rejected' });
    expect(noReason.status).toBe(400);

    const rejected = await as(admin).patch(`/api/admin/dealers/${d._id}/decision`).send({ decision: 'rejected', reason: 'Business details do not match' });
    expect(rejected.status).toBe(200);

    const offers = await as(dealer).get('/api/offers/eligible');
    expect(offers.status).toBe(403);
    expect(offers.body.code).toBe('VERIFICATION_REQUIRED');

    const manufacturer = await Manufacturer.create({ name: `Test Mfr ${Date.now()}` });
    const vehicle = await Vehicle.create({ manufacturer: manufacturer._id, model: 'Restrict', variant: 'Base', year: 2024, bodyType: 'SUV', fuelType: 'Petrol', transmission: 'Automatic', exShowroomPrice: 1000 });
    const buyer = await register('buyer');
    const group = await Group.create({
      vehicle: vehicle._id, createdBy: buyer.user._id, title: 'Restricted group', targetSize: 5, minMembers: 1,
      joinDeadline: new Date(Date.now() + 86400000), city: 'Lahore', state: 'Punjab',
    });
    const join = await as(dealer).post(`/api/groups/${group._id}/join`).send({});
    expect(join.status).toBe(403);
    expect(join.body.code).toBe('VERIFICATION_REQUIRED');
  });
});

describe('Dealer settings', () => {
  let dealer;

  beforeEach(async () => {
    dealer = await register('dealer');
  });

  it('persists notification and platform preferences', async () => {
    const initial = await as(dealer).get('/api/dealers/settings');
    expect(initial.status).toBe(200);
    expect(initial.body.data.settings.preferences.timezone).toBe('Asia/Karachi');
    expect(initial.body.data.settings.preferences.currency).toBe('PKR');

    const saved = await as(dealer).patch('/api/dealers/settings').send({
      notifications: { groups: { inApp: true, email: false }, verification: { inApp: false, email: true } },
      preferences: { timezone: 'UTC', dateFormat: 'MM/DD/YYYY', timeFormat: '24h', density: 'compact' },
    });
    expect(saved.status).toBe(200);

    const reread = await as(dealer).get('/api/dealers/settings');
    expect(reread.body.data.settings.notifications.groups.email).toBe(false);
    expect(reread.body.data.settings.notifications.verification.inApp).toBe(false);
    expect(reread.body.data.settings.preferences.timezone).toBe('UTC');
  });

  it('changes password, invalidates old tokens and supports signing out other sessions', async () => {
    const change = await as(dealer).post('/api/auth/change-password').send({ currentPassword: 'Test@1234', newPassword: 'NewPass@123' });
    expect(change.status).toBe(200);
    expect(change.body.data.token).toBeTruthy();

    const oldToken = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${dealer.token}`);
    expect(oldToken.status).toBe(401);
    const newToken = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${change.body.data.token}`);
    expect(newToken.status).toBe(200);

    const other = await as(dealer).post('/api/dealers/settings/sessions').send({});
    // The cookie session was invalidated by the password change; use the fresh token.
    const fresh = await request(app).post('/api/dealers/settings/sessions').set('Authorization', `Bearer ${change.body.data.token}`).send({});
    expect(fresh.status).toBe(200);
    const after = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${fresh.body.data.token}`);
    expect(after.status).toBe(200);

    const user = await User.findById(dealer.user._id);
    expect(user.sessionVersion).toBeGreaterThanOrEqual(2);
    expect(other.status).toBe(401);
  });

  it('records account requests without deleting data and honours notification preferences', async () => {
    const requestRes = await as(dealer).post('/api/dealers/settings/account-request').send({
      type: 'deactivation', reason: 'Taking a break from the platform this year', confirm: true,
    });
    expect(requestRes.status).toBe(200);
    expect(requestRes.body.data.accountRequest.status).toBe('pending');
    expect(await User.findById(dealer.user._id)).not.toBeNull();
    expect(await Dealer.findOne({ user: dealer.user._id })).not.toBeNull();

    const duplicate = await as(dealer).post('/api/dealers/settings/account-request').send({
      type: 'deletion', reason: 'I want to close this account permanently', confirm: true,
    });
    expect(duplicate.status).toBe(409);

    await as(dealer).patch('/api/dealers/settings').send({ notifications: { announcements: { inApp: false, email: false } } });
    const userId = String(dealer.user._id);
    const before = await Notification.countDocuments({ recipient: userId });
    await require('../services/notification.service').notify(userId, { type: 'system', title: 'Ignored', message: 'Disabled channel' });
    expect(await Notification.countDocuments({ recipient: userId })).toBe(before);
  });
});
