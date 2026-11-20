const mongoose = require('mongoose');

/**
 * Dedupe guard for transactional email. A unique `key` means a repeated
 * request or a polling tick can never send the same email twice.
 */
const emailLogSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    to: { type: String, required: true },
    subject: { type: String, required: true },
    status: { type: String, enum: ['pending', 'sent', 'skipped', 'failed'], default: 'skipped' },
    reason: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('EmailLog', emailLogSchema);
