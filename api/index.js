/**
 * Vercel serverless entry point. Exports the configured Express app — no
 * app.listen() here. MongoDB connection reuse is handled in config/db.js.
 */
const app = require('../backend/src/app');

module.exports = app;
