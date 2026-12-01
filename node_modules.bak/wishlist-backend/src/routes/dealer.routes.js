const router = require('express').Router();
const ctrl = require('../controllers/dealer.controller');
const { protect, authorize } = require('../middleware/auth');
const { uploadDocument } = require('../middleware/upload');
const validate = require('../middleware/validate');
const { idParam, dealerVerificationSchema } = require('../utils/validators');

router.get('/', ctrl.publicList);

router.get('/profile/me', protect, authorize('dealer'), ctrl.getMyProfile);
router.get('/analytics/me', protect, authorize('dealer'), ctrl.myAnalytics);
router.get('/reviews/me', protect, authorize('dealer'), ctrl.myReceivedReviews);
router.patch('/profile', protect, authorize('dealer'), validate(dealerVerificationSchema.partial()), ctrl.updateProfile);
router.post('/documents', protect, authorize('dealer'), uploadDocument, ctrl.uploadDocument);
router.delete('/documents/:id', protect, authorize('dealer'), validate(idParam, 'params'), ctrl.removeDocument);
router.post('/verification/submit', protect, authorize('dealer'), ctrl.submitVerification);

// Keep the public catch-all route last so it does not intercept paths such as
// /reviews/me or /profile/me above.
router.get('/:id', validate(idParam, 'params'), ctrl.getPublic);

module.exports = router;
