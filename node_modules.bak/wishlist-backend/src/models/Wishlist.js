const mongoose = require('mongoose');

/** A buyer's personal shortlist of vehicles. One entry per (user, vehicle). */
const wishlistSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    note: { type: String, default: '', maxlength: 500 },
  },
  { timestamps: true }
);

wishlistSchema.index({ user: 1, vehicle: 1 }, { unique: true });
wishlistSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('Wishlist', wishlistSchema);
