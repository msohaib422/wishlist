const crypto = require('crypto');
const User = require('../models/User');
const Dealer = require('../models/Dealer');
const ApiError = require('../utils/ApiError');
const { ok, created } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { signToken, setAuthCookie, clearAuthCookie } = require('../utils/token');
const { sendEmail } = require('../config/email');
const { notify, notifyAdmins } = require('../services/notification.service');
const { destroyFile } = require('../config/cloudinary');

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

function safeUser(user) {
  return user.toJSON();
}

async function withDealer(user) {
  const obj = safeUser(user);
  if (user.role === 'dealer') {
    const dealer = await Dealer.findOne({ user: user._id }).lean();
    obj.dealer = dealer || null;
    if (dealer) obj.verificationStatus = dealer.verificationStatus;
  }
  return obj;
}

const register = asyncHandler(async (req, res) => {
  const { name, email, password, role, phone, city, state, businessName, businessType, address } = req.body;
  const existing = await User.findOne({ email });
  if (existing) throw ApiError.conflict('An account with this email already exists');

  const user = await User.create({
    name,
    email,
    password,
    role,
    phone: phone || '',
    city: city || '',
    state: state || '',
  });

  if (role === 'dealer') {
    const dealer = await Dealer.create({
      user: user._id,
      businessName,
      businessType: businessType || 'Authorized Dealer',
      phone,
      address: {
        line1: address.line1,
        line2: address.line2 || '',
        city: address.city,
        state: address.state,
        pincode: address.pincode,
      },
      verificationStatus: 'unverified',
    });
    await notifyAdmins({
      type: 'dealer_registered',
      title: 'New dealer registration',
      message: `${name} registered ${businessName}. Verification documents are pending review.`,
      data: { user: String(user._id), dealer: String(dealer._id) },
      link: '/admin/dealers',
      dedupeKey: `dealer-registered:${dealer._id}`,
    });
  }

  await notify(user._id, {
    type: 'system',
    title: `Welcome to Wishlist, ${name.split(' ')[0]}!`,
    message: role === 'dealer'
      ? 'Your dealership account is ready. Submit your verification documents to start quoting.'
      : 'Build your wishlist, join a group and buy together for a better price.',
    link: role === 'dealer' ? '/dealer/verification' : '/marketplace',
  });

  const token = signToken(user);
  setAuthCookie(res, token);
  return created(res, { user: await withDealer(user), token }, 'Account created successfully');
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    throw ApiError.unauthorized('Invalid email or password');
  }
  if (!user.isActive) throw ApiError.unauthorized('This account has been deactivated');

  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });

  const token = signToken(user);
  setAuthCookie(res, token);
  return ok(res, { user: await withDealer(user), token }, 'Signed in successfully');
});

const logout = asyncHandler(async (req, res) => {
  clearAuthCookie(res);
  return ok(res, null, 'Signed out successfully');
});

const me = asyncHandler(async (req, res) => ok(res, { user: await withDealer(req.user) }));

const refresh = asyncHandler(async (req, res) => {
  const token = signToken(req.user);
  setAuthCookie(res, token);
  return ok(res, { token }, 'Session refreshed');
});

const forgotPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  // Always return the same response to avoid account enumeration.
  const generic = { message: 'If that email is registered, a reset link has been sent.' };
  if (!user) return ok(res, null, generic.message);

  const token = crypto.randomBytes(32).toString('hex');
  user.resetPasswordToken = hashToken(token);
  user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
  await user.save({ validateBeforeSave: false });

  const link = `${process.env.CLIENT_URL || 'http://localhost:5173'}/reset-password?token=${token}`;
  await sendEmail({
    to: user.email,
    subject: 'Reset your Wishlist password',
    html: `<div style="font-family:sans-serif"><h2>Password reset</h2><p>Click the link below to reset your password. It expires in 1 hour.</p><p><a href="${link}">Reset password</a></p></div>`,
  });
  return ok(res, generic, generic.message);
});

const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const user = await User.findOne({
    resetPasswordToken: hashToken(token),
    resetPasswordExpires: { $gt: Date.now() },
  }).select('+password');
  if (!user) throw ApiError.badRequest('This reset link is invalid or has expired');

  user.password = password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();
  await notify(user._id, {
    type: 'system',
    title: 'Password changed',
    message: 'Your password was reset successfully. If this was not you, contact support immediately.',
  });
  return ok(res, null, 'Password reset successfully. Please sign in.');
});

const changePassword = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.comparePassword(req.body.currentPassword))) {
    throw ApiError.badRequest('Current password is incorrect');
  }
  user.password = req.body.newPassword;
  // Changing a password ends every other session. Return a fresh token for the
  // current session so the user is not signed out here.
  user.sessionVersion = (user.sessionVersion || 0) + 1;
  await user.save();
  const token = signToken(user);
  setAuthCookie(res, token);
  await notify(user._id, {
    type: 'system',
    title: 'Password changed',
    message: 'Your password was changed. Other active sessions have been signed out.',
    link: user.role === 'dealer' ? '/dealer/settings' : '/app/profile',
  });
  return ok(res, { token }, 'Password changed successfully');
});

const updateProfile = asyncHandler(async (req, res) => {
  const { name, phone, city, state, avatar, cnicImage } = req.body;
  const user = await User.findById(req.user._id);
  if (name !== undefined) user.name = name;
  if (phone !== undefined) user.phone = phone;
  if (city !== undefined) user.city = city;
  if (state !== undefined) user.state = state;
  if (avatar !== undefined) {
    if (user.avatar?.publicId) await destroyFile(user.avatar.publicId);
    user.avatar = { url: avatar.url, publicId: avatar.publicId || '' };
  }
  if (cnicImage !== undefined) {
    if (user.cnicImage?.publicId) await destroyFile(user.cnicImage.publicId);
    user.cnicImage = { url: cnicImage.url, publicId: cnicImage.publicId || '' };
  }
  await user.save();
  return ok(res, { user: await withDealer(user) }, 'Profile updated');
});

module.exports = {
  register,
  login,
  logout,
  me,
  refresh,
  forgotPassword,
  resetPassword,
  changePassword,
  updateProfile,
};
