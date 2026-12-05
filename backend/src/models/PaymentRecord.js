const mongoose = require('mongoose');

const PAYMENT_TYPES = ['advance', 'remaining', 'adjustment'];
const PAYMENT_METHODS = ['bank_transfer', 'cash', 'cheque', 'online', 'other'];
const VERIFICATION_STATUSES = ['pending_verification', 'verified', 'rejected'];

/**
 * Auditable financial payment record tied to an individual buyer Purchase.
 *
 * Uploading payment evidence creates a `pending_verification` record; only
 * `verified` records count toward confirmed received amounts.
 */
const paymentRecordSchema = new mongoose.Schema(
  {
    purchase: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', required: true },
    purchaseReferenceId: { type: String, required: true, maxlength: 40 },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true },
    advanceInvoice: { type: mongoose.Schema.Types.ObjectId, ref: 'AdvanceInvoice' },
    dealerInvoice: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerInvoice' },

    paymentType: { type: String, enum: PAYMENT_TYPES, required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'PKR', maxlength: 8 },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'bank_transfer' },
    transactionReference: { type: String, default: '', maxlength: 120 },
    paymentDate: { type: Date, default: Date.now },

    evidence: {
      url: { type: String, default: '' },
      publicId: { type: String, default: '' },
      resourceType: { type: String, default: 'image' },
      originalName: { type: String, default: '' },
    },

    verificationStatus: { type: String, enum: VERIFICATION_STATUSES, default: 'pending_verification' },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    verifiedAt: { type: Date },
    rejectionReason: { type: String, default: '', maxlength: 1000 },

    receiptNumber: { type: String, unique: true, sparse: true, maxlength: 60 },
    receiptIssuedAt: { type: Date },

    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    notes: { type: String, default: '', maxlength: 1000 },

    history: [
      {
        at: { type: Date, default: Date.now },
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        actorRole: { type: String, default: 'system' },
        action: { type: String, required: true },
        fromStatus: String,
        toStatus: String,
        note: { type: String, default: '', maxlength: 1000 },
      },
    ],
  },
  { timestamps: true }
);

paymentRecordSchema.index({ purchase: 1, paymentType: 1, verificationStatus: 1 });
paymentRecordSchema.index({ buyer: 1, createdAt: -1 });
paymentRecordSchema.index({ dealer: 1, createdAt: -1 });
paymentRecordSchema.index({ verificationStatus: 1, createdAt: -1 });

module.exports = mongoose.model('PaymentRecord', paymentRecordSchema);
module.exports.PAYMENT_TYPES = PAYMENT_TYPES;
module.exports.PAYMENT_METHODS = PAYMENT_METHODS;
module.exports.VERIFICATION_STATUSES = VERIFICATION_STATUSES;
