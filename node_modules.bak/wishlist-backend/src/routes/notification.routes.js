const router = require('express').Router();
const ctrl = require('../controllers/notification.controller');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParam } = require('../utils/validators');

router.use(protect);
router.get('/', ctrl.list);
router.get('/unread-count', ctrl.unreadCount);
router.post('/read-all', ctrl.readAll);
router.post('/:id/read', validate(idParam, 'params'), ctrl.readOne);
router.delete('/:id', validate(idParam, 'params'), ctrl.remove);

module.exports = router;
