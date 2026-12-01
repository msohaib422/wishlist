const mongoose = require('mongoose');

const manufacturerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    logo: { type: String, default: '' },
    country: { type: String, default: 'India', trim: true, maxlength: 60 },
    isActive: { type: Boolean, default: true },
    isFeatured: { type: Boolean, default: false },
  },
  { timestamps: true }
);

manufacturerSchema.index({ isActive: 1, name: 1 });

module.exports = mongoose.model('Manufacturer', manufacturerSchema);
