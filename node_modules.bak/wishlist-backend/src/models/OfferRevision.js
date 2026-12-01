const mongoose = require('mongoose');

/**
 * Immutable snapshot of an offer at every submission (initial + revisions).
 * Offer history is never overwritten — revisions append new documents.
 */
const offerRevisionSchema = new mongoose.Schema(
  {
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerOffer', required: true },
    revisionNumber: { type: Number, required: true, min: 1 },
    isInitial: { type: Boolean, default: false },
    snapshot: {
      pricePerUnit: Number,
      discount: Number,
      finalPrice: Number,
      onRoadPrice: Number,
      deliveryDays: Number,
      expiresAt: Date,
      warranty: String,
      freeServices: String,
      extras: [String],
      termsAndConditions: String,
      message: String,
    },
    changeReason: { type: String, default: '', maxlength: 500 },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

offerRevisionSchema.index({ offer: 1, revisionNumber: 1 }, { unique: true });

module.exports = mongoose.model('OfferRevision', offerRevisionSchema);
