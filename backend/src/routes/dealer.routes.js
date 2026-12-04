const router = require('express').Router();
const ctrl = require('../controllers/dealer.controller');
const verification = require('../controllers/dealerVerification.controller');
const settings = require('../controllers/dealerSettings.controller');
const advanceCtrl = require('../controllers/advanceInvoice.controller');
const { protect, authorize } = require('../middleware/auth');
const { uploadDocument } = require('../middleware/upload');
const validate = require('../middleware/validate');
const {
  idParam,
  dealerVerificationSchema,
  verificationSectionSchema,
  verificationSubmitSchema,
  dealerSettingsSchema,
  accountRequestSchema,
  dealerAdvanceSettingsSchema,
} = require('../utils/validators');

router.get('/', ctrl.publicList);

router.get('/profile/me', protect, authorize('dealer'), ctrl.getMyProfile);
router.get('/analytics/me', protect, authorize('dealer'), ctrl.myAnalytics);
router.get('/reviews/me', protect, authorize('dealer'), ctrl.myReceivedReviews);
router.patch('/profile', protect, authorize('dealer'), validate(dealerVerificationSchema.partial()), ctrl.updateProfile);

/* Five-stage information-based verification (no legal document stage). */
router.get('/verification', protect, authorize('dealer'), verification.getVerification);
router.patch('/verification/sections/:section', protect, authorize('dealer'), validate(verificationSectionSchema), verification.saveVerificationSection);
router.post('/verification/submit', protect, authorize('dealer'), validate(verificationSubmitSchema), verification.submitVerification);

/* Dealer settings: security, notification and platform preferences. */
router.get('/settings', protect, authorize('dealer'), settings.getSettings);
router.patch('/settings', protect, authorize('dealer'), validate(dealerSettingsSchema), settings.updateSettings);
router.post('/settings/sessions', protect, authorize('dealer'), settings.signOutOtherSessions);
router.post('/settings/account-request', protect, authorize('dealer'), validate(accountRequestSchema), settings.requestAccountAction);

/* Legacy document endpoints are preserved for existing records/integrations. */
router.post('/documents', protect, authorize('dealer'), uploadDocument, ctrl.uploadDocument);
router.delete('/documents/:id', protect, authorize('dealer'), validate(idParam, 'params'), ctrl.removeDocument);

/* Private advance-payment configuration (bank details are never public). */
router.get('/advance-settings', protect, authorize('dealer'), advanceCtrl.getDealerConfig);
router.patch('/advance-settings', protect, authorize('dealer'), validate(dealerAdvanceSettingsSchema), advanceCtrl.updateDealerConfig);

// Keep the public catch-all route last so it does not intercept paths such as
// /reviews/me or /profile/me above.
router.get('/:id', validate(idParam, 'params'), ctrl.getPublic);

module.exports = router;
