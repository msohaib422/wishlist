const config = require('../config/env');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');

function notFound(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  let status = err.statusCode || 500;
  let message = err.message || 'Something went wrong';
  let details = err.details;

  if (err.name === 'ValidationError') {
    status = 400;
    message = 'Invalid data provided';
    details = Object.values(err.errors).map((e) => ({ field: e.path, messages: [e.message] }));
  } else if (err.name === 'CastError') {
    status = 400;
    message = `Invalid value for ${err.path}`;
  } else if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || 'field';
    message = `A record with this ${field} already exists`;
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    status = 401;
    message = 'Invalid or expired authentication token';
  } else if (err.code === 'LIMIT_FILE_SIZE') {
    status = 400;
    message = `File is too large (maximum ${config.maxFileSizeMb} MB)`;
  } else if (err.code === 'MulterError') {
    status = 400;
    message = err.message;
  }

  if (status >= 500) logger.error(`${req.method} ${req.originalUrl} -> ${err.stack || err.message}`);

  res.status(status).json({
    success: false,
    message,
    ...(err.errorCode ? { code: err.errorCode } : {}),
    ...(details ? { details } : {}),
    ...(config.isProd ? {} : status >= 500 ? { stack: err.stack } : {}),
  });
}

module.exports = { notFound, errorHandler };
