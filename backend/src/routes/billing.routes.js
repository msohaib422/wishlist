const router = require('express').Router();
const ctrl = require('../controllers/billing.controller');
const { protect, requireVerifiedDealer } = require('../middleware/auth');

router.use(protect, requireVerifiedDealer);
router.get('/', ctrl.myBills);

module.exports = router;
