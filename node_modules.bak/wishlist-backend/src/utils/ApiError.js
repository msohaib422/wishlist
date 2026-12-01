class ApiError extends Error {
  constructor(statusCode, message, details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
  }
  static badRequest(msg, details) { return new ApiError(400, msg, details); }
  static unauthorized(msg = 'Authentication required') { return new ApiError(401, msg); }
  static forbidden(msg = 'You do not have permission to perform this action') { return new ApiError(403, msg); }
  static notFound(msg = 'Resource not found') { return new ApiError(404, msg); }
  static conflict(msg = 'Resource already exists') { return new ApiError(409, msg); }
  static unprocessable(msg = 'Unable to process the request', details) { return new ApiError(422, msg, details); }
  static tooMany(msg = 'Too many requests, please try again later') { return new ApiError(429, msg); }
  static serviceUnavailable(msg = 'Service temporarily unavailable') { return new ApiError(503, msg); }
}

module.exports = ApiError;
