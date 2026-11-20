const request = require('supertest');
const app = require('../app');
const User = require('../models/User');

let counter = 0;
const uid = () => `${Date.now()}${counter++}`;

async function register(role = 'buyer', overrides = {}) {
  const payload = {
    name: 'Test User',
    email: `user-${uid()}@example.com`,
    password: 'Test@1234',
    role,
    city: 'Mumbai',
    state: 'Maharashtra',
    ...overrides,
  };
  if (role === 'dealer') {
    payload.businessName = 'Test Motors';
    payload.phone = '9876543210';
    payload.address = { line1: '1 Test Road', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' };
  }
  const res = await request(app).post('/api/auth/register').send(payload);
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    user: res.body.data.user,
    cookie: res.headers['set-cookie'],
    token: res.body.data.token,
    email: payload.email,
  };
}

async function createAdmin() {
  const email = `admin-${uid()}@example.com`;
  const admin = await User.create({
    name: 'Admin',
    email,
    password: 'Admin@1234',
    role: 'admin',
    city: 'Mumbai',
    state: 'Maharashtra',
  });
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Admin@1234' });
  return { user: admin, cookie: res.headers['set-cookie'] };
}

/** Minimal supertest wrapper that attaches the session cookie to every verb. */
const as = (session) => {
  const agent = {};
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    agent[method] = (url) => request(app)[method](url).set('Cookie', session.cookie);
  }
  return agent;
};

module.exports = { request, app, register, createAdmin, as, uid };
