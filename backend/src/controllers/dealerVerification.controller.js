const Dealer = require('../models/Dealer');
const ApiError = require('../utils/ApiError');
const { ok } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const {
  getForDealer,
  getApplication,
  saveSection,
  submit,
  startReview,
  missingSections,
  SECTIONS,
} = require('../services/dealerVerification.service');

async function myDealer(req) {
  const dealer = await Dealer.findOne({ user: req.user._id });
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  return dealer;
}

function view(application) {
  const obj = application.toObject ? application.toObject() : application;
  return {
    ...obj,
    completion: {
      total: SECTIONS.length,
      completed: (obj.completedSections || []).length,
      percent: Math.round(((obj.completedSections || []).length / SECTIONS.length) * 100),
      missing: missingSections(application),
    },
  };
}

/** GET /dealers/verification — application, section data and activity history. */
const getVerification = asyncHandler(async (req, res) => {
  const dealer = await myDealer(req);
  const application = await getForDealer(dealer);
  return ok(res, {
    verification: view(application),
    dealer: { verificationStatus: dealer.verificationStatus, verificationSubmittedAt: dealer.verificationSubmittedAt },
  });
});

/** PATCH /dealers/verification/sections/:section — save and validate one stage. */
const saveVerificationSection = asyncHandler(async (req, res) => {
  const dealer = await myDealer(req);
  if (req.body.section !== req.params.section) throw ApiError.badRequest('Section name does not match the request body');
  const application = await saveSection(dealer, req.params.section, req.body.data, req.user._id);
  return ok(res, { verification: view(application) }, 'Section saved');
});

/** POST /dealers/verification/submit — complete submission (no documents needed). */
const submitVerification = asyncHandler(async (req, res) => {
  const dealer = await myDealer(req);
  const application = await submit(dealer, req.user._id);

  const admins = await require('../models/User').find({ role: 'admin', isActive: true }).select('_id').lean();
  await require('../services/notification.service').notifyMany(admins.map((a) => a._id), {
    type: 'system',
    title: 'Dealer verification submitted',
    message: `${dealer.businessName} submitted a verification application for review.`,
    data: { dealer: String(dealer._id), revision: application.revision },
    link: '/admin/dealers',
    dedupeKey: `dealer-application:${dealer._id}:revision-${application.revision}`,
  });

  return ok(res, { verification: view(application) }, 'Verification application submitted for review');
});

/** Used by the admin console to load the full application for a dealer. */
const getApplicationForDealerId = asyncHandler(async (req, res) => {
  const dealer = await Dealer.findById(req.params.id);
  if (!dealer) throw ApiError.notFound('Dealer not found');
  const application = await getApplication(dealer._id);
  if (!application) throw ApiError.notFound('Verification application not found');
  if (application.status === 'submitted') {
    await startReview(dealer, req.user._id);
    const fresh = await getApplication(dealer._id);
    return ok(res, { verification: view(fresh), dealer: {
      _id: dealer._id,
      businessName: dealer.businessName,
      verificationStatus: dealer.verificationStatus,
    } });
  }
  return ok(res, { verification: view(application), dealer: {
    _id: dealer._id,
    businessName: dealer.businessName,
    verificationStatus: dealer.verificationStatus,
  } });
});

module.exports = {
  getVerification,
  saveVerificationSection,
  submitVerification,
  getApplicationForDealerId,
};
