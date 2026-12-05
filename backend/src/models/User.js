const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const USER_ROLES = ['buyer', 'dealer', 'admin'];
const VERIFICATION_STATUSES = [
  'not_started', 'in_progress', 'submitted', 'under_review', 'action_required',
  'unverified', 'pending', 'verified', 'rejected', 'suspended', 'expired',
];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true, maxlength: 120 },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email address'],
    },
    password: { type: String, required: [true, 'Password is required'], minlength: 8, select: false },
    role: { type: String, enum: USER_ROLES, default: 'buyer' },
    phone: { type: String, trim: true, maxlength: 20 },
    cnicNumber: { type: String, trim: true, maxlength: 20, default: '' },
    city: { type: String, trim: true, maxlength: 80 },
    state: { type: String, trim: true, maxlength: 80 },
    avatar: {
      url: { type: String, default: '' },
      publicId: { type: String, default: '' },
    },
    cnicImage: {
      url: { type: String, default: '' },
      publicId: { type: String, default: '' },
    },
    isActive: { type: Boolean, default: true },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      default: 'unverified',
    },
    // Incremented on password change / "sign out other sessions" so tokens
    // issued before the change are rejected by the auth middleware.
    sessionVersion: { type: Number, default: 0, min: 0 },
    rejectionReason: { type: String, default: '', maxlength: 500 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    emailVerified: { type: Boolean, default: false },
    lastLoginAt: { type: Date },
    resetPasswordToken: { type: String, select: false },
    resetPasswordExpires: { type: Date, select: false },
  },
  { timestamps: true }
);

userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ createdAt: -1 });
userSchema.index({ name: 1 });

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.password;
    delete ret.resetPasswordToken;
    delete ret.resetPasswordExpires;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('User', userSchema);
module.exports.USER_ROLES = USER_ROLES;
