const mongoose = require('mongoose');

const NOTIFICATION_TYPES = [
  'group_created',
  'group_joined',
  'group_locked',
  'group_expired',
  'group_cancelled',
  'voting_opened',
  'vote_cast',
  'deal_selected',
  'no_deal',
  'offer_submitted',
  'offer_revised',
  'offer_expired',
  'offer_withdrawn',
  'quotation_flagged',
  'quotation_flag_resolved',
  'quotation_admin_withdrawn',
  'quotation_lifecycle_changed',
  'purchase_initiated',
  'purchase_status',
  'purchase_verified',
  'dealer_registered',
  'group_created',
  'group_status',
  'purchase_confirmed',
  'advance_invoice_generated',
  'advance_payment_submitted',
  'advance_payment_verified',
  'advance_payment_rejected',
  'purchase_agreement_ready',
  'remaining_payment_submitted',
  'payment_verified',
  'payment_rejected',
  'delivery_confirmation_requested',
  'delivery_marked',
  'delivery_disputed',
  'delivery_dispute_resolved',
  'purchase_completed',
  'review_received',
  'dealer_verified',
  'dealer_rejected',
  'buyer_verified',
  'buyer_rejected',
  'report_update',
  'system',
];

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, default: 'system' },
    title: { type: String, required: true, maxlength: 160 },
    message: { type: String, required: true, maxlength: 1000 },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    link: { type: String, default: '' },
    read: { type: Boolean, default: false },
    readAt: { type: Date },
    // Stable event id: one business event yields one persisted notification
    // per recipient. Existing records have no key and remain untouched.
    dedupeKey: { type: String, default: null },
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, read: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index(
  { recipient: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } }
);

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
