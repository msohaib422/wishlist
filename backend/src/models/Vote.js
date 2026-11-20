const mongoose = require('mongoose');

const voteSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerOffer', required: true },
    voter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    round: { type: Number, required: true, min: 1, default: 1 },
  },
  { timestamps: true }
);

// One vote per member per voting round.
voteSchema.index({ group: 1, voter: 1, round: 1 }, { unique: true });
voteSchema.index({ group: 1, offer: 1, round: 1 });

module.exports = mongoose.model('Vote', voteSchema);
