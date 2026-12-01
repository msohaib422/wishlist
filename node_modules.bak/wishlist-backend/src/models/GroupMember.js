const mongoose = require('mongoose');

const groupMemberSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['creator', 'member'], default: 'member' },
    status: { type: String, enum: ['active', 'left', 'removed'], default: 'active' },
    joinedAt: { type: Date, default: Date.now },
    leftAt: { type: Date },
  },
  { timestamps: true }
);

groupMemberSchema.index({ group: 1, user: 1 }, { unique: true });
groupMemberSchema.index({ user: 1, status: 1 });
groupMemberSchema.index({ group: 1, status: 1 });

module.exports = mongoose.model('GroupMember', groupMemberSchema);
