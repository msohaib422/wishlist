const mongoose = require('mongoose');

/** User-submitted complaints / disputes, triaged by admins. */
const reportSchema = new mongoose.Schema(
  {
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    targetType: {
      type: String,
      enum: ['dealer', 'vehicle', 'group', 'offer', 'user', 'purchase'],
      required: true,
    },
    targetId: { type: mongoose.Schema.Types.ObjectId, required: true },
    reason: {
      type: String,
      enum: ['fraud', 'misleading_information', 'harassment', 'quality_issue', 'payment_issue', 'other'],
      required: true,
    },
    description: { type: String, required: true, minlength: 10, maxlength: 3000 },
    status: { type: String, enum: ['open', 'investigating', 'resolved', 'dismissed'], default: 'open' },
    handledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    resolution: { type: String, default: '', maxlength: 2000 },
    resolvedAt: { type: Date },
  },
  { timestamps: true }
);

reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ reporter: 1, createdAt: -1 });
reportSchema.index({ targetType: 1, targetId: 1 });

module.exports = mongoose.model('Report', reportSchema);
