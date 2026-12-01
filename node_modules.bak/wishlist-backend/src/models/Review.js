const mongoose = require('mongoose');

/** Buyer reviews for dealers and vehicles. Admin-moderated before going public. */
const reviewSchema = new mongoose.Schema(
  {
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    targetType: { type: String, enum: ['dealer', 'vehicle'], required: true },
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer' },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle' },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group' },
    rating: { type: Number, required: true, min: 1, max: 5 },
    title: { type: String, default: '', maxlength: 140 },
    comment: { type: String, required: true, minlength: 5, maxlength: 2000 },
    verifiedPurchase: { type: Boolean, default: false },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    moderatedAt: { type: Date },
    rejectionReason: { type: String, default: '', maxlength: 500 },
  },
  { timestamps: true }
);

reviewSchema.index({ targetType: 1, dealer: 1, status: 1 });
reviewSchema.index({ targetType: 1, vehicle: 1, status: 1 });
reviewSchema.index({ reviewer: 1, createdAt: -1 });
reviewSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Review', reviewSchema);
