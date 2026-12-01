/**
 * MongoDB connection with serverless-safe caching.
 * Vercel functions reuse a warm process; cache the connection across invocations.
 */
const mongoose = require('mongoose');
const config = require('./env');
const logger = require('../utils/logger');

let cached = global.__wishlistMongoose;
if (!cached) {
  cached = global.__wishlistMongoose = { conn: null, promise: null };
}

async function connectDB() {
  if (cached.conn) return cached.conn;
  if (cached.promise) {
    try {
      cached.conn = await cached.promise;
      return cached.conn;
    } catch (err) {
      // Allow the next invocation to retry instead of reusing a rejected promise.
      cached.promise = null;
      throw err;
    }
  }

  const uri = process.env.MONGODB_URI || config.mongoUri;
  if (config.isProd && (!uri || /127\.0\.0\.1|localhost/.test(uri))) {
    throw new Error('MONGODB_URI must be set to a production database (MongoDB Atlas) in production.');
  }

  mongoose.set('strictQuery', true);
  cached.promise = mongoose.connect(uri, {
    bufferCommands: false,
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 10000,
  });

  try {
    cached.conn = await cached.promise;
    logger.info(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
    return cached.conn;
  } catch (err) {
    cached.promise = null;
    throw err;
  }
}

module.exports = connectDB;
