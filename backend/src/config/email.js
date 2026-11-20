const nodemailer = require('nodemailer');
const config = require('./env');
const logger = require('../utils/logger');

let transporter = null;
if (config.email.enabled && config.email.host && config.email.user) {
  transporter = nodemailer.createTransport({
    host: config.email.host,
    port: config.email.port,
    secure: config.email.port === 465,
    auth: { user: config.email.user, pass: config.email.pass },
  });
}

/**
 * Send a transactional email. Never throws — failures are logged and reported so
 * callers can persist the error without retrying (which would duplicate emails).
 * @returns {Promise<{sent: boolean, reason?: string}>}
 */
async function sendEmail({ to, subject, html, text }) {
  if (!config.email.enabled) return { sent: false, reason: 'email_disabled' };
  if (!transporter) return { sent: false, reason: 'email_not_configured' };
  if (!to) return { sent: false, reason: 'missing_recipient' };
  try {
    await transporter.sendMail({ from: config.email.from, to, subject, html, text: text || html.replace(/<[^>]+>/g, ' ') });
    return { sent: true };
  } catch (err) {
    logger.error(`Email send failed to ${to}: ${err.message}`);
    return { sent: false, reason: err.message };
  }
}

module.exports = { sendEmail };
