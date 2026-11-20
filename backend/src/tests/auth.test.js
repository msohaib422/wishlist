const { request, app, register, createAdmin, as } = require('./helpers');

describe('Authentication', () => {
  it('registers a buyer with a hashed password and sets an httpOnly cookie', async () => {
    const s = await register('buyer');
    expect(s.user.role).toBe('buyer');
    const cookies = s.cookie.join(';');
    expect(cookies).toMatch(/wishlist_token=/);
    expect(cookies).toMatch(/HttpOnly/i);
    expect(s.user.password).toBeUndefined();
  });

  it('creates a dealer profile on dealer registration', async () => {
    const s = await register('dealer');
    expect(s.user.role).toBe('dealer');
    expect(s.user.dealer).toBeTruthy();
    expect(s.user.dealer.verificationStatus).toBe('unverified');
  });

  it('rejects duplicate emails', async () => {
    const s = await register('buyer');
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Dup', email: s.email, password: 'Test@1234', role: 'buyer' });
    expect(res.status).toBe(409);
  });

  it('logs in with correct credentials and rejects wrong ones', async () => {
    const s = await register('buyer', { email: `login-${Date.now()}@example.com` });
    const bad = await request(app).post('/api/auth/login').send({ email: s.email, password: 'wrong-password' });
    expect(bad.status).toBe(401);
    const good = await request(app).post('/api/auth/login').send({ email: s.email, password: 'Test@1234' });
    expect(good.status).toBe(200);
    expect(good.body.data.user.email).toBe(s.email);
  });

  it('protects private routes and enforces roles', async () => {
    const noAuth = await request(app).get('/api/auth/me');
    expect(noAuth.status).toBe(401);

    const buyer = await register('buyer');
    const forbidden = await as(buyer).post('/api/catalog/vehicles').send({});
    expect(forbidden.status).toBe(403);

    const admin = await createAdmin();
    const allowed = await as(admin).get('/api/admin/overview');
    expect(allowed.status).toBe(200);
  });

  it('uses tokens that expire correctly', async () => {
    const s = await register('buyer');
    const jwt = require('jsonwebtoken');
    const expired = jwt.sign({ sub: s.user._id, role: 'buyer' }, process.env.JWT_SECRET, { expiresIn: '-1s' });
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  it('logs out and clears the cookie', async () => {
    const s = await register('buyer');
    const res = await as(s).post('/api/auth/logout');
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie'].join(';')).toMatch(/wishlist_token=;/);
  });

  it('updates profile and changes password', async () => {
    const s = await register('buyer');
    const updated = await as(s).patch('/api/auth/profile').send({ name: 'New Name', city: 'Pune' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.user.name).toBe('New Name');

    const changed = await as(s).post('/api/auth/change-password').send({ currentPassword: 'Test@1234', newPassword: 'NewPass@123' });
    expect(changed.status).toBe(200);
    const relogin = await request(app).post('/api/auth/login').send({ email: s.email, password: 'NewPass@123' });
    expect(relogin.status).toBe(200);
  });
});
