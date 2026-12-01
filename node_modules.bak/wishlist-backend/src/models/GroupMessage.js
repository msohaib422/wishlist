const mongoose = require('mongoose');

/** Group activity feed: member messages, creator announcements and system events. */
const groupMessageSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    authorName: { type: String, default: '' },
    type: { type: String, enum: ['message', 'announcement', 'system'], default: 'message' },
    text: { type: String, required: true, maxlength: 2000 },
  },
  { timestamps: true }
);

groupMessageSchema.index({ group: 1, createdAt: -1 });

module.exports = mongoose.model('GroupMessage', groupMessageSchema);
