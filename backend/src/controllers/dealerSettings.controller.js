const User = require('../models/User');
const Dealer = require('../models/Dealer');
const ApiError = require('../utils/ApiError');
const { ok } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { signToken, setAuthCookie } = require('../utils/token');
const { notifyAdmins } = require('../services/notification.service');
const { audit } = require('../utils/audit');

async function myDealer(req) {
  const dealer = await Dealer.findOne({ user: req.user._id });
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  return dealer;
}

/** GET /dealers/settings */
const getSettings = asyncHandler(async (req, res) => {
  const dealer = await myDealer(req);
  return ok(res, { settings: dealer.settings || {}, accountRequest: dealer.accountRequest || null });
});

/** PATCH /dealers/settings — persisted notification and platform preferences. */
const updateSettings = asyncHandler(async (req, res) => {
  const dealer = await myDealer(req);
  const { notifications, preferences } = req.body;
  if (notifications) {
    for (const [category, channels] of Object.entries(notifications)) {
      if (!dealer.settings.notifications[category]) dealer.settings.notifications[category] = {};
      for (const [channel, value] of Object.entries(channels || {})) {
        dealer.settings.notifications[category][channel] = value;
      }
    }
  }
  if (preferences) {
    for (const [key, value] of Object.entries(preferences)) {
      if (value !== undefined) dealer.settings.preferences[key] = value;
    }
  }
  await dealer.save();
  await audit({
    actor: req.user._id,
    action: 'dealer.settings.update',
    targetType: 'Dealer',
    targetId: String(dealer._id),
    metadata: { notifications: Boolean(notifications), preferences: Boolean(preferences) },
    ip: req.ip,
  });
  return ok(res, { settings: dealer.settings }, 'Settings saved');
});

/**
 * POST /dealers/settings/sessions — invalidate every other token by bumping
 * the user's session version, then issue a fresh token for this session.
 */
const signOutOtherSessions = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) throw ApiError.unauthorized('Account not found');
  user.sessionVersion = (user.sessionVersion || 0) + 1;
  await user.save();
  const token = signToken(user);
  setAuthCookie(res, token);
  await audit({
    actor: req.user._id,
    action: 'dealer.sessions.sign_out_others',
    targetType: 'User',
    targetId: String(user._id),
    metadata: { sessionVersion: user.sessionVersion },
    ip: req.ip,
  });
  return ok(res, { token, sessionVersion: user.sessionVersion }, 'Signed out from other sessions');
});

/**
 * POST /dealers/settings/account-request — request-only. No account or
 * dealership data is deleted here; an administrator reviews the request.
 */
const requestAccountAction = asyncHandler(async (req, res) => {
  const dealer = await myDealer(req);
  if (dealer.accountRequest?.status === 'pending') {
    throw ApiError.conflict('You already have a pending account request');
  }
  dealer.accountRequest = {
    type: req.body.type,
    status: 'pending',
    reason: req.body.reason,
    requestedAt: new Date(),
    reviewedAt: undefined,
    reviewedBy: undefined,
  };
  await dealer.save();
  await audit({
    actor: req.user._id,
    action: `dealer.account_request.${req.body.type}`,
    targetType: 'Dealer',
    targetId: String(dealer._id),
    metadata: { type: req.body.type, reason: req.body.reason },
    ip: req.ip,
  });
  await notifyAdmins({
    type: 'system',
    title: `Dealer account ${req.body.type} request`,
    message: `${dealer.businessName} requested account ${req.body.type}. Reason: ${req.body.reason}`,
    data: { dealer: String(dealer._id), type: req.body.type },
    link: '/admin/dealers',
    dedupeKey: `dealer-account-request:${dealer._id}:${dealer.accountRequest.requestedAt.getTime()}`,
  });
  return ok(res, { accountRequest: dealer.accountRequest }, 'Your request has been sent for review');
});

module.exports = { getSettings, updateSettings, signOutOtherSessions, requestAccountAction };
