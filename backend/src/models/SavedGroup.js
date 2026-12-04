const mongoose = require('mongoose');

/**
 * dealer bookmarks for buying-group sales opportunities.
 * One bookmark per dealer/group; the UI reads this back after a refresh.
 */
const savedGroupSchema = new mongoose.Schema(
  {
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
  },
  { timestamps: true }
);

savedGroupSchema.index({ dealer: 1, group: 1 }, { unique: true });
savedGroupSchema.index({ dealer: 1, createdAt: -1 });

module.exports = mongoose.model('SavedGroup', savedGroupSchema);
