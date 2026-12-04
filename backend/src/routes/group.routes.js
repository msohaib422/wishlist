const router = require('express').Router();
const ctrl = require('../controllers/group.controller');
const { protect, optionalAuth, restrictUnverifiedDealer } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParam, groupCreateSchema, groupQuerySchema, groupMessageSchema, selectDealSchema } = require('../utils/validators');

// Static routes first so they are not captured by /:id.
router.get('/', optionalAuth, validate(groupQuerySchema, 'query'), ctrl.list);
router.get('/mine', protect, ctrl.myGroups);
router.post('/', protect, validate(groupCreateSchema), ctrl.create);
router.get('/:id', optionalAuth, validate(idParam, 'params'), ctrl.getById);

router.use(protect);
// Dealers may only join group/deal workflows once verification is approved.
router.post('/:id/join', restrictUnverifiedDealer, validate(idParam, 'params'), ctrl.join);
router.post('/:id/leave', validate(idParam, 'params'), ctrl.leave);
router.get('/:id/messages', validate(idParam, 'params'), ctrl.listMessages);
router.post('/:id/messages', restrictUnverifiedDealer, validate(idParam, 'params'), validate(groupMessageSchema), ctrl.postMessage);
router.post('/:id/cancel', validate(idParam, 'params'), ctrl.cancelByCreator);
router.post('/:id/select-deal', restrictUnverifiedDealer, validate(idParam, 'params'), validate(selectDealSchema, 'body'), ctrl.selectDeal);
router.post('/:id/open-voting', restrictUnverifiedDealer, validate(idParam, 'params'), ctrl.openVotingByCreator);
router.post('/:id/close-voting', restrictUnverifiedDealer, validate(idParam, 'params'), ctrl.closeVotingByCreator);

module.exports = router;
