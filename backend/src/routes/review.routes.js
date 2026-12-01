const router = require('express').Router();
const ctrl = require('../controllers/review.controller');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParam, createReviewSchema, createReportSchema, moderationSchema, reportUpdateSchema } = require('../utils/validators');

router.get('/target/:targetType/:targetId', ctrl.listTargetReviews);

router.use(protect);
router.get('/mine', ctrl.myReviews);
router.get('/reports/mine', ctrl.myReports);
router.post('/', validate(createReviewSchema), ctrl.createReview);
router.post('/reports', validate(createReportSchema), ctrl.createReport);

router.use(authorize('admin'));
router.get('/admin/pending', ctrl.pendingReviews);
router.patch('/admin/:id/moderate', validate(idParam, 'params'), validate(moderationSchema), ctrl.moderateReview);
router.get('/admin/reports', ctrl.listReports);
router.patch('/admin/reports/:id', validate(idParam, 'params'), validate(reportUpdateSchema), ctrl.updateReport);

module.exports = router;
