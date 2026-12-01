const mongoose = require('mongoose');

/**
 * An individual buyer's purchase of the group-selected offer.
 * The group is NEVER completed just because an offer was selected — only when
 * every active member's purchase reaches `verified`.
 */
const PURCHASE_STATUS = [
  'initiated',
  'pending_dealer_confirmation',
  'confirmed',
  'evidence_submitted',
  'under_verification',
  'verified',
  'cancelled',
];

const purchaseSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerOffer', required: true },
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    quantity: { type: Number, default: 1, min: 1, max: 10 },
    unitPrice: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: PURCHASE_STATUS, default: 'initiated' },
    evidence: [
      {
        url: { type: String, required: true },
        publicId: { type: String, default: '' },
        resourceType: { type: String, default: 'image' },
        originalName: { type: String, default: '' },
        note: { type: String, default: '' },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    dealerNote: { type: String, default: '', maxlength: 1000 },
    adminNote: { type: String, default: '', maxlength: 1000 },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    verifiedAt: { type: Date },
    cancelledAt: { type: Date },
    cancelReason: { type: String, default: '', maxlength: 500 },
    purchaseDate: { type: Date },
  },
  { timestamps: true }
);

// One purchase per buyer per group.
purchaseSchema.index({ group: 1, buyer: 1 }, { unique: true });
purchaseSchema.index({ group: 1, status: 1 });
purchaseSchema.index({ dealer: 1, status: 1 });
purchaseSchema.index({ buyer: 1, createdAt: -1 });
purchaseSchema.index({ status: 1 });

module.exports = mongoose.model('Purchase', purchaseSchema);
module.exports.PURCHASE_STATUS = PURCHASE_STATUS;
