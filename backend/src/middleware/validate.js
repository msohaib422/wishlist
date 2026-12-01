const ApiError = require('../utils/ApiError');

/**
 * Validate a request location with a Zod schema. Parsed/coerced values replace
 * the original so controllers receive clean, typed data.
 * @param {import('zod').ZodType} schema
 * @param {'body'|'query'|'params'} source
 */
function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const issues = result.error.flatten().fieldErrors;
      const details = Object.entries(issues).map(([field, messages]) => ({ field, messages }));
      const summary = Object.entries(issues)
      .map(([field, messages]) => `${field}: ${(messages || []).join(', ')}`)
      .join('; ');
    return next(ApiError.badRequest(summary ? `Validation failed: ${summary}` : 'Validation failed', details));
    }
    // Express 4 allows assignment to req.query; req.body/params are plain objects.
    req[source] = result.data;
    next();
  };
}

module.exports = validate;
