const ApiError = require('./ApiError');

const LOCAL_HOST = /localhost|127\.0\.0\.1|\[::1\]/i;

/**
 * Resolve the public origin used in QR URLs for generated PDFs.
 *
 * Priority:
 *   1. Explicit configured origin (PUBLIC_APP_URL / APP_URL / CLIENT_URL /
 *      Vercel production variables — resolved in config/env.js).
 *   2. The origin of the request that generated the document. This keeps a
 *      deployed app working when its domain was not explicitly configured,
 *      without ever hardcoding localhost or a fabricated domain.
 *
 * A localhost request origin is rejected in production so a live document can
 * never contain a localhost QR link.
 */
function resolvePublicAppUrl({ config = {}, req = {} } = {}) {
  if (config.publicAppUrl) return config.publicAppUrl;

  const header = (name) => (typeof req.get === 'function' ? req.get(name) : req.headers?.[name.toLowerCase()]);
  const forwarded = String(header('x-forwarded-proto') || '').split(',')[0].trim();
  const protocol = forwarded || req.protocol || 'https';
  const host = header('host') || req.hostname;

  if (!host) {
    throw ApiError.badRequest('Unable to determine the application origin for QR verification. Configure PUBLIC_APP_URL or CLIENT_URL.');
  }

  try {
    const url = new URL(`${protocol}://${host}`);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('unsupported protocol');
    if (config.isProd && LOCAL_HOST.test(url.hostname)) {
      throw ApiError.badRequest('The public QR origin cannot be localhost in production. Configure PUBLIC_APP_URL or CLIENT_URL with the deployed application origin.');
    }
    return url.origin;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw ApiError.badRequest('Unable to determine a valid application origin for QR verification. Configure PUBLIC_APP_URL or CLIENT_URL.');
  }
}

module.exports = { resolvePublicAppUrl };
