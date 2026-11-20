/**
 * Central environment configuration.
 * All process.env access in the codebase goes through this module.
 */
const path = require('path');
// Load the monorepo root .env first, then a backend-local .env (which wins).
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const isProd = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

const config = {
  env: process.env.NODE_ENV || 'development',
  isProd,
  isTest,
  port: Number(process.env.PORT || 5000),

  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/wishlist',

  jwt: {
    secret: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-me',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    cookieName: 'wishlist_token',
    cookieMaxAge: 7 * 24 * 60 * 60 * 1000,
  },

  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',

  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    folder: process.env.CLOUDINARY_FOLDER || 'wishlist',
  },

  email: {
    enabled: (process.env.EMAIL_ENABLED || 'false').toLowerCase() === 'true',
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.EMAIL_FROM || 'Wishlist <no-reply@wishlist.in>',
  },

  cronSecret: process.env.CRON_SECRET || '',

  maxFileSizeMb: Number(process.env.MAX_FILE_SIZE_MB || 5),
};

if (isProd && config.jwt.secret === 'dev-only-insecure-secret-change-me') {
  // Fail fast rather than run production with a known secret.
  // eslint-disable-next-line no-console
  console.error('FATAL: JWT_SECRET must be set in production.');
  throw new Error('JWT_SECRET must be set in production.');
}

if (isProd && (!process.env.MONGODB_URI || /127\.0\.0\.1|localhost/.test(process.env.MONGODB_URI))) {
  // eslint-disable-next-line no-console
  console.error('FATAL: MONGODB_URI must point to a production database in production.');
  throw new Error('MONGODB_URI must point to a production database in production.');
}

module.exports = config;
