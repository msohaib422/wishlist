const config = require('../config/env');
const { verifyToken } = require('../utils/token');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const User = require('../models/User');
const Dealer = require('../models/Dealer');

function extractToken(req) {
  if (req.cookies && req.cookies[config.jwt.cookieName]) return req.cookies[config.jwt.cookieName];
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

/** Require a valid, active user. Attaches req.user. */
const protect = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) throw ApiError.unauthorized('Please sign in to continue');

  let payload;
  try {
    payload = verifyToken(token);
  } catch (_err) {
    throw ApiError.unauthorized('Your session has expired. Please sign in again.');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) throw ApiError.unauthorized('Account is inactive or no longer exists');
  // Tokens without sv predate session versioning and stay valid at version 0.
  if ((payload.sv || 0) !== (user.sessionVersion || 0)) {
    const err = ApiError.unauthorized('This session has ended. Please sign in again.');
    err.errorCode = 'SESSION_EXPIRED';
    throw err;
  }

  req.user = user;
  req.tokenPayload = payload;
  next();
});

/** Attach the user when a token is present, but do not require one. */
const optionalAuth = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (token) {
    try {
      const payload = verifyToken(token);
      const user = await User.findById(payload.sub);
      if (user && user.isActive && (payload.sv || 0) === (user.sessionVersion || 0)) req.user = user;
    } catch (_err) {
      // Ignore invalid optional tokens.
    }
  }
  next();
});

/** Require one of the given roles: authorize('admin'), authorize('dealer','admin'). */
const authorize = (...roles) => (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (!roles.includes(req.user.role)) return next(ApiError.forbidden('You do not have permission to perform this action'));
  next();
};

/** Verification required error with a machine-readable code for the UI. */
function verificationRequired(status) {
  const err = ApiError.forbidden(
    `Your dealership verification status is "${status}". Only verified dealerships can perform this action. ` +
      'Complete verification at /dealer/verification and wait for administrator approval.'
  );
  err.errorCode = 'VERIFICATION_REQUIRED';
  return err;
}

/** Require a verified, active dealership. Attaches req.dealer. */
const requireVerifiedDealer = asyncHandler(async (req, _res, next) => {
  if (!req.user || req.user.role !== 'dealer') throw ApiError.forbidden('Only dealerships can perform this action');
  const dealer = await Dealer.findOne({ user: req.user._id });
  if (!dealer) throw ApiError.forbidden('Dealer profile not found');
  if (!dealer.canQuote(req.user.isActive)) throw verificationRequired(dealer.verificationStatus);
  req.dealer = dealer;
  next();
});

/**
 * Guard transactional dealership actions shared with buyers (group workflows,
 * purchase evidence). Buyers are unaffected; dealers must be verified.
 */
const restrictUnverifiedDealer = asyncHandler(async (req, _res, next) => {
  if (!req.user || req.user.role !== 'dealer') return next();
  const dealer = await Dealer.findOne({ user: req.user._id });
  req.dealer = dealer || null;
  if (!dealer) throw verificationRequired('not_started');
  if (!dealer.canQuote(req.user.isActive)) throw verificationRequired(dealer.verificationStatus);
  next();
});

/**
 * Attach the dealer profile for read-only dealer views without requiring
 * verification. Submission endpoints must still use requireVerifiedDealer.
 */
const attachDealer = asyncHandler(async (req, _res, next) => {
  if (!req.user || req.user.role !== 'dealer') throw ApiError.forbidden('Only dealerships can perform this action');
  req.dealer = await Dealer.findOne({ user: req.user._id }) || null;
  next();
});

module.exports = {
  protect, optionalAuth, authorize, requireVerifiedDealer, restrictUnverifiedDealer, attachDealer, extractToken,
};
