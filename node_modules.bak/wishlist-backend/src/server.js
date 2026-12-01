/** Local / traditional Node entry point. The serverless entry is /api/index.js. */
const app = require('./app');
const config = require('./config/env');
const connectDB = require('./config/db');
const logger = require('./utils/logger');
const { ensureDefaults } = require('./services/settings.service');

async function start() {
  await connectDB();
  await ensureDefaults();
  app.listen(config.port, () => logger.info(`Wishlist API listening on http://localhost:${config.port}`));
}

if (require.main === module) {
  start().catch((err) => {
    logger.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = start;
