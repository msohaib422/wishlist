const mongoose = require('mongoose');

/**
 * Group lifecycle (enforced only by backend transitions, never arbitrary):
 *   forming ──target reached──────────────▶ locked
 *   forming ──joinDeadline passes w/ target met──▶ locked
 *   forming ──joinDeadline passes w/o target──▶ expired
 *   locked ──quoteDeadline passes (≥1 offer)──▶ voting
 *   locked ──quoteDeadline passes (0 offers)──▶ no_deal
 *   voting ──tally: strict majority + quorum──▶ deal_selected
 *   voting ──no majority / tie, rounds remain──▶ voting (round+1, new deadline)
 *   voting ──no quorum / unresolved tie──▶ no_deal
 *   deal_selected ──all member purchases verified──▶ completed
 * Admin may force-cancel any non-terminal group with a reason.
 */
const GROUP_STATUS = ['forming', 'locked', 'voting', 'deal_selected', 'completed', 'expired', 'cancelled', 'no_deal'];

const groupSchema = new mongoose.Schema(
  {
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, minlength: 6, maxlength: 140 },
    description: { type: String, default: '', maxlength: 1200 },
    targetSize: { type: Number, required: true, min: 1, default: 10 },
    minMembers: { type: Number, min: 1 },
    maxCapacity: { type: Number, min: 1 },
    maxCapacityUnlimited: { type: Boolean, default: false },
    memberCount: { type: Number, default: 1, min: 0 },
    city: { type: String, default: '', trim: true, maxlength: 80 },
    state: { type: String, default: '', trim: true, maxlength: 80 },
    status: { type: String, enum: GROUP_STATUS, default: 'forming' },
    closeReason: {
      type: String,
      enum: ['quorum_not_met', 'tie_unresolved', 'no_offers', 'join_deadline_missed', 'purchase_deadline_missed', 'admin_cancelled', 'cancelled_by_creator', ''],
      default: '',
    },
    joinDeadline: { type: Date, required: true },
    quoteDeadline: { type: Date },
    voteDeadline: { type: Date },
    purchaseDeadline: { type: Date },
    votingRound: { type: Number, default: 1, min: 1, max: 5 },
    selectedOffer: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerOffer' },
    additionalRequirements: { type: String, default: '', maxlength: 1200 },
    expectedPurchaseTimeframe: { type: String, default: '', maxlength: 200 },
    cancellationReason: { type: String, default: '', maxlength: 500 },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    lockedAt: { type: Date },
    votingOpenedAt: { type: Date },
    votingClosedAt: { type: Date },    selectedAt: { type: Date },
    completedAt: { type: Date },
    closedAt: { type: Date },
  },
  { timestamps: true }
);

groupSchema.index({ status: 1, joinDeadline: 1 });
groupSchema.index({ status: 1, quoteDeadline: 1 });
groupSchema.index({ status: 1, voteDeadline: 1 });
groupSchema.index({ vehicle: 1, status: 1 });
groupSchema.index({ createdBy: 1 });
groupSchema.index({ isDeleted: 1, status: 1, createdAt: -1 });
groupSchema.index({ title: 1 });
groupSchema.index({ state: 1, city: 1, status: 1 });
groupSchema.index({ selectedOffer: 1 });

groupSchema.virtual('progressPercent').get(function progressPercent() {
  if (!this.targetSize) return 0;
  return Math.min(100, Math.round(((this.memberCount || 0) / this.targetSize) * 100));
});
groupSchema.set('toJSON', { virtuals: true });
groupSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Group', groupSchema);
module.exports.GROUP_STATUS = GROUP_STATUS;
