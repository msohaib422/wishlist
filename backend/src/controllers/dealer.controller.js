const Dealer = require('../models/Dealer');
const Review = require('../models/Review');
const { uploadBuffer, destroyFile } = require('../config/cloudinary');
const ApiError = require('../utils/ApiError');
const { ok, created } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { dealerOverview } = require('../services/analytics.service');

const getMyProfile = asyncHandler(async (req, res) => {
  let dealer = await Dealer.findOne({ user: req.user._id }).populate('user', 'name email phone city state avatar');
  if (!dealer) {
    dealer = await Dealer.create({
      user: req.user._id,
      businessName: req.user.name,
      phone: req.user.phone || '',
      address: { line1: '', city: req.user.city || '', state: req.user.state || '', pincode: '' },
    });
  }
  return ok(res, { dealer });
});

const updateProfile = asyncHandler(async (req, res) => {
  const dealer = await Dealer.findOne({ user: req.user._id });
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  const allowed = [
    'businessName',
    'businessType',
    'gstin',
    'phone',
    'address',
    'serviceAreas',
    'yearsInBusiness',
    'website',
    'description',
  ];
  for (const key of allowed) {
    if (req.body[key] !== undefined) dealer[key] = req.body[key];
  }
  await dealer.save();
  return ok(res, { dealer }, 'Business profile updated');
});

const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Please choose a file to upload');
  const dealer = await Dealer.findOne({ user: req.user._id });
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  if (dealer.verificationStatus === 'verified') throw ApiError.badRequest('Contact support to change verified documents');
  const result = await uploadBuffer(req.file.buffer, {
    folder: 'dealer-documents',
    resourceType: 'raw',
    originalName: req.file.originalname,
  });
  dealer.documents.push({
    type: req.body.type || 'other',
    url: result.secure_url,
    publicId: result.public_id,
    resourceType: result.resource_type || 'image',
    originalName: req.file.originalname,
    uploadedAt: new Date(),
  });
  await dealer.save();
  return created(res, { documents: dealer.documents }, 'Document uploaded');
});

const removeDocument = asyncHandler(async (req, res) => {
  const dealer = await Dealer.findOne({ user: req.user._id });
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  const doc = dealer.documents.id(req.params.id);
  if (!doc) throw ApiError.notFound('Document not found');
  await destroyFile(doc.publicId, doc.resourceType);
  doc.deleteOne();
  await dealer.save();
  return ok(res, { documents: dealer.documents }, 'Document removed');
});

const submitVerification = asyncHandler(async (req, res) => {
  const dealer = await Dealer.findOne({ user: req.user._id });
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  if (!['unverified', 'rejected', 'pending'].includes(dealer.verificationStatus)) {
    throw ApiError.badRequest('Your dealership cannot submit a new verification request');
  }
  if (!dealer.documents.length) throw ApiError.badRequest('Upload at least one verification document first');
  if (!dealer.businessName || !dealer.address.line1 || !dealer.address.pincode) {
    throw ApiError.badRequest('Complete your business profile and address first');
  }
  dealer.verificationStatus = 'pending';
  dealer.verificationSubmittedAt = new Date();
  dealer.rejectionReason = '';
  await dealer.save();

  const admins = await require('../models/User').find({ role: 'admin', isActive: true }).select('_id').lean();
  await require('../services/notification.service').notifyMany(admins.map((a) => a._id), {
    type: 'system',
    title: 'Dealer verification requested',
    message: `${dealer.businessName} submitted documents for verification.`,
    data: { dealer: String(dealer._id) },
    link: `/admin/dealers`,
  });
  return ok(res, { dealer }, 'Verification submitted for review');
});

const publicList = asyncHandler(async (req, res) => {
  const items = await Dealer.find({ verificationStatus: 'verified' })
    .select('businessName businessType rating address serviceAreas description totalVerifiedSales')
    .sort({ 'rating.average': -1 })
    .lean();
  return ok(res, { items });
});

const getPublic = asyncHandler(async (req, res) => {
  const dealer = await Dealer.findOne({ _id: req.params.id, verificationStatus: 'verified' })
    .select('-documents')
    .populate('user', 'name avatar')
    .lean();
  if (!dealer) throw ApiError.notFound('Dealer not found');
  const reviews = await Review.find({ targetType: 'dealer', dealer: dealer._id, status: 'approved' })
    .populate('reviewer', 'name avatar')
    .sort({ createdAt: -1 })
    .lean();
  return ok(res, { dealer, reviews });
});

const myAnalytics = asyncHandler(async (req, res) => {
  const dealer = await Dealer.findOne({ user: req.user._id });
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  return ok(res, { analytics: await dealerOverview(dealer._id, req.query || {}) });
});

const myReceivedReviews = asyncHandler(async (req, res) => {
  const dealer = await Dealer.findOne({ user: req.user._id });
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  const items = await Review.find({ dealer: dealer._id })
    .populate('reviewer', 'name avatar')
    .populate('vehicle', 'model variant')
    .sort({ createdAt: -1 })
    .lean();
  return ok(res, { items });
});

module.exports = {
  getMyProfile,
  updateProfile,
  uploadDocument,
  removeDocument,
  submitVerification,
  publicList,
  getPublic,
  myAnalytics,
  myReceivedReviews,
};
