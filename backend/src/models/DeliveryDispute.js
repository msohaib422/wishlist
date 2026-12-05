const mongoose = require('mongoose');

const DISPUTE_STATUSES = [
  'open',
  'under_review',
  'resolved_buyer',
  'resolved_dealer',
  'reopened',
  'cancelled',
];

/**
 * Created when a buyer selects "Not Received" after a dealer marks a vehicle
 * as delivered, or when delivery confirmations conflict. Never auto-resolved.
 */
const deliveryDisputeSchema = new mongoose.Schema(
  {
    disputeReferenceId: { type: String, required: true, unique: true, maxlength: 40 },
    purchase: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', required: true },
    purchaseReferenceId: { type: String, required: true, maxlength: 40 },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true },

    status: { type: String, enum: DISPUTE_STATUSES, default: 'open' },

    buyerStatement: { type: String, required: true, maxlength: 2000 },
    buyerReportedAt: { type: Date, default: Date.now },

    dealerStatement: { type: String, default: '', maxlength: 2000 },
    dealerDeliverySnapshot: {
      actualDeliveryDate: String,
      actualDeliveryTime: String,
      handoverNotes: String,
      dealerConfirmedAt: Date,
      handoverReceiptUrl: String,
    },

    evidence: [
      {
        url: { type: String, required: true },
        publicId: { type: String, default: '' },
        originalName: { type: String, default: '' },
        uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        uploadedByRole: { type: String, default: 'buyer' },
        uploadedAt: { type: Date, default: Date.now },
        note: { type: String, default: '', maxlength: 500 },
      },
    ],

    resolution: {
      decision: {
        type: String,
        enum: ['uphold_buyer', 'uphold_dealer', 'reopen_handover', 'cancel_purchase', null],
        default: null,
      },
      reason: { type: String, default: '', maxlength: 2000 },
      resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      resolvedAt: { type: Date },
    },

    history: [
      {
        at: { type: Date, default: Date.now },
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        actorRole: { type: String, default: 'system' },
        action: { type: String, required: true },
        fromStatus: String,
        toStatus: String,
        note: { type: String, default: '', maxlength: 2000 },
      },
    ],
  },
  { timestamps: true }
);

deliveryDisputeSchema.index({ purchase: 1, status: 1 });
deliveryDisputeSchema.index({ status: 1, createdAt: -1 });
deliveryDisputeSchema.index({ buyer: 1, createdAt: -1 });
deliveryDisputeSchema.index({ dealer: 1, createdAt: -1 });

module.exports = mongoose.model('DeliveryDispute', deliveryDisputeSchema);
module.exports.DISPUTE_STATUSES = DISPUTE_STATUSES;
