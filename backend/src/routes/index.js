const router = require('express').Router();
const handoverCtrl = require('../controllers/handover.controller');

router.get('/public/verify-agreement/:token', handoverCtrl.verifyAgreementByToken);
router.use('/auth', require('./auth.routes'));
router.use('/catalog', require('./catalog.routes'));
router.use('/wishlist', require('./wishlist.routes'));
router.use('/groups', require('./group.routes'));
router.use('/offers', require('./offer.routes'));
router.use('/votes', require('./vote.routes'));
router.use('/purchases', require('./purchase.routes'));
router.use('/notifications', require('./notification.routes'));
router.use('/reviews', require('./review.routes'));
router.use('/dealers', require('./dealer.routes'));
router.use('/admin', require('./admin.routes'));
router.use('/billing', require('./billing.routes'));
router.use('/upload', require('./upload.routes'));
router.use('/cron', require('./cron.routes'));

module.exports = router;
