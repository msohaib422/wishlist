const jwt = require('jsonwebtoken');
const config = require('../config/env');

function signToken(user) {
  // sv (session version) lets password changes and "sign out other sessions"
  // invalidate older tokens without a server-side session store.
  return jwt.sign(
    { sub: String(user._id), role: user.role, sv: user.sessionVersion || 0 },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
}

function verifyToken(token) {
  return jwt.verify(token, config.jwt.secret);
}

/** Attach the auth cookie to the response. */
function setAuthCookie(res, token) {
  res.cookie(config.jwt.cookieName, token, {
    httpOnly: true,
    secure: config.isProd,
    // App is deployed single-origin on Vercel (/api on the same domain).
    // Set COOKIE_SAME_SITE=none only for split-domain deployments.
    sameSite: process.env.COOKIE_SAME_SITE || 'lax',
    maxAge: config.jwt.cookieMaxAge,
    path: '/',
  });
}

function clearAuthCookie(res) {
  res.clearCookie(config.jwt.cookieName, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: process.env.COOKIE_SAME_SITE || 'lax',
    path: '/',
  });
}

module.exports = { signToken, verifyToken, setAuthCookie, clearAuthCookie };
