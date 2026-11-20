const rateLimit = require('express-rate-limit');

const windowMs = 15 * 60 * 1000;

const apiLimiter = rateLimit({
  windowMs,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please try again later' },
});

const authLimiter = rateLimit({
  windowMs,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many authentication attempts, please try again later' },
});

const writeLimiter = rateLimit({
  windowMs,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many write operations, please slow down' },
});

module.exports = { apiLimiter, authLimiter, writeLimiter };
