const router = require('express').Router();
const ctrl = require('../controllers/dealer.controller');
const { protect, authorize } = require('../middleware/auth');
const { uploadDocument } = require('../middleware/upload');
const validate = require('../middleware/validate');
const { idParam, dealerVerificationSchema } = require('../utils/validators');

router.get('/', ctrl.publicList);
router.get('/:id', validate(idParam, 'params'), ctrl.getPublic);

router.use(protect, authorize('dealer'));
router.get('/profile/me', ctrl.getMyProfile);
router.get('/analytics/me', ctrl.myAnalytics);
router.get('/reviews/me', ctrl.myReceivedReviews);
router.patch('/profile', validate(dealerVerificationSchema.partial()), ctrl.updateProfile);
router.post('/documents', uploadDocument, ctrl.uploadDocument);
router.delete('/documents/:id', validate(idParam, 'params'), ctrl.removeDocument);
router.post('/verification/submit', ctrl.submitVerification);

module.exports = router;
