process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough';
process.env.EMAIL_ENABLED = 'false';

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri('wishlist_test');
  const connectDB = require('../config/db');
  await connectDB();
  await require('../services/settings.service').ensureDefaults();
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
  // Restore default settings after each test wipes the collection.
  await require('../services/settings.service').ensureDefaults();
});

afterAll(async () => {
  await mongoose.connection.close();
  // Mutate the existing cache object (db.js holds a reference to it).
  if (global.__wishlistMongoose) {
    global.__wishlistMongoose.conn = null;
    global.__wishlistMongoose.promise = null;
  }
  if (mongod) await mongod.stop();
});
