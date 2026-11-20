const router = require('express').Router();
const config = require('../config/env');
const ApiError = require('../utils/ApiError');
const { ok } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { runLifecycle } = require('../services/group.service');

/** Vercel Cron (or any scheduler) calls this to advance overdue group transitions. */
const lifecycleHandler = asyncHandler(async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const provided = bearer || req.headers['x-cron-secret'] || req.query.secret;
  if (!config.cronSecret || provided !== config.cronSecret) {
    throw ApiError.unauthorized('Invalid or missing cron secret');
  }
  const results = await runLifecycle();
  return ok(res, { results });
});

router.get('/lifecycle', lifecycleHandler);
router.post('/lifecycle', lifecycleHandler);

module.exports = router;
