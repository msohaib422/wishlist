const router = require('express').Router();
const ctrl = require('../controllers/wishlist.controller');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParam, wishlistAddSchema } = require('../utils/validators');

router.use(protect, authorize('buyer'));
router.get('/', ctrl.list);
router.get('/check/:id', validate(idParam, 'params'), ctrl.check);
router.post('/', validate(wishlistAddSchema), ctrl.add);
router.delete('/:id', validate(idParam, 'params'), ctrl.remove);

module.exports = router;
