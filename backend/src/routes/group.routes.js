const router = require('express').Router();
const ctrl = require('../controllers/group.controller');
const { protect, optionalAuth } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParam, groupCreateSchema, groupQuerySchema, groupMessageSchema } = require('../utils/validators');

// Static routes first so they are not captured by /:id.
router.get('/', optionalAuth, validate(groupQuerySchema, 'query'), ctrl.list);
router.get('/mine', protect, ctrl.myGroups);
router.post('/', protect, validate(groupCreateSchema), ctrl.create);
router.get('/:id', optionalAuth, validate(idParam, 'params'), ctrl.getById);

router.use(protect);
router.post('/:id/join', validate(idParam, 'params'), ctrl.join);
router.post('/:id/leave', validate(idParam, 'params'), ctrl.leave);
router.get('/:id/messages', validate(idParam, 'params'), ctrl.listMessages);
router.post('/:id/messages', validate(idParam, 'params'), validate(groupMessageSchema), ctrl.postMessage);
router.post('/:id/cancel', validate(idParam, 'params'), ctrl.cancelByCreator);

module.exports = router;
