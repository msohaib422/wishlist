const router = require('express').Router();
const ctrl = require('../controllers/purchase.controller');
const { protect, authorize, requireVerifiedDealer } = require('../middleware/auth');
const { uploadImage } = require('../middleware/upload');
const validate = require('../middleware/validate');
const { idParam, groupIdParam, purchaseInitiateSchema, purchaseEvidenceSchema, purchaseStatusUpdateSchema, purchaseCancelSchema } = require('../utils/validators');

router.use(protect);

/* Static paths first — /:id must not swallow /mine, /dealer/list, etc. */
router.post('/groups/:groupId', validate(groupIdParam, 'params'), validate(purchaseInitiateSchema), ctrl.initiate);
router.get('/mine', ctrl.myPurchases);
router.get('/dealer/list', requireVerifiedDealer, ctrl.dealerPurchases);
router.get('/admin/list', authorize('admin'), ctrl.adminList);

/* Buyer */
router.get('/:id', validate(idParam, 'params'), ctrl.getById);
router.post('/:id/evidence', validate(idParam, 'params'), uploadImage, validate(purchaseEvidenceSchema), ctrl.addEvidence);
router.delete('/:id/evidence/:evidenceId', validate(idParam, 'params'), ctrl.removeEvidence);
router.post('/:id/cancel', validate(idParam, 'params'), validate(purchaseCancelSchema), ctrl.cancel);

/* Dealer */
router.patch('/:id/confirm', requireVerifiedDealer, validate(idParam, 'params'), ctrl.dealerConfirm);

/* Admin */
router.patch('/:id/verification', authorize('admin'), validate(idParam, 'params'), validate(purchaseStatusUpdateSchema), ctrl.adminSetStatus);

module.exports = router;
