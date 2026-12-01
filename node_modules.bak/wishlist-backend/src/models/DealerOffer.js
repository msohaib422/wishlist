const mongoose = require('mongoose');

const dealerOfferSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true },
    pricePerUnit: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    finalPrice: { type: Number, required: true, min: 0 }, // what the buyer pays per unit (ex-showroom equivalent)
    onRoadPrice: { type: Number, min: 0 },
    deliveryDays: { type: Number, required: true, min: 0, max: 365 },
    validityDays: { type: Number, default: 7, min: 1, max: 90 },
    expiresAt: { type: Date, required: true },
    warranty: { type: String, default: '', maxlength: 200 },
    freeServices: { type: String, default: '', maxlength: 200 },
    extras: [{ type: String, trim: true, maxlength: 140 }],
    termsAndConditions: { type: String, default: '', maxlength: 4000 },
    message: { type: String, default: '', maxlength: 1000 },
    status: { type: String, enum: ['active', 'expired', 'withdrawn', 'selected', 'not_selected'], default: 'active' },
    revisionCount: { type: Number, default: 0, min: 0 },
    selectedAt: { type: Date },
  },
  { timestamps: true }
);

// One offer per dealer per group; revisions amend, never duplicate.
dealerOfferSchema.index({ group: 1, dealer: 1 }, { unique: true });
dealerOfferSchema.index({ group: 1, status: 1 });
dealerOfferSchema.index({ dealer: 1, status: 1 });
dealerOfferSchema.index({ expiresAt: 1 });

module.exports = mongoose.model('DealerOffer', dealerOfferSchema);
