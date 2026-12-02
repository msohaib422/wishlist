const router = require('express').Router();
const ctrl = require('../controllers/review.controller');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParam, createReviewSchema, createReportSchema, moderationSchema, updateReviewSchema, reportUpdateSchema } = require('../utils/validators');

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
router.delete('/admin/reports/:id', validate(idParam, 'params'), ctrl.deleteReport);

// :id routes come after the fixed /admin/reports paths to avoid shadowing them
router.get('/admin/:id', validate(idParam, 'params'), ctrl.reviewDetails);
router.patch('/admin/:id', validate(idParam, 'params'), validate(updateReviewSchema), ctrl.updateReview);
router.delete('/admin/:id', validate(idParam, 'params'), ctrl.deleteReview);

module.exports = router;
