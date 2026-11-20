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
  if (!cached.promise) {
    mongoose.set('strictQuery', true);
    const uri = process.env.MONGODB_URI || config.mongoUri;
    cached.promise = mongoose.connect(uri, {
      bufferCommands: false,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
    });
  }
  cached.conn = await cached.promise;
  logger.info(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  return cached.conn;
}

module.exports = connectDB;
