const router = require('express').Router();
const ctrl = require('../controllers/offer.controller');
const { protect, requireVerifiedDealer } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParam, groupIdParam, offerCreateSchema, offerReviseSchema, offerQuerySchema, dealerDealsQuerySchema } = require('../utils/validators');

router.get('/eligible', protect, requireVerifiedDealer, ctrl.eligibleGroups);
router.get('/mine', protect, requireVerifiedDealer, validate(offerQuerySchema, 'query'), ctrl.myOffers);
router.get('/deals', protect, requireVerifiedDealer, validate(dealerDealsQuerySchema, 'query'), ctrl.selectedDeals);
router.get('/deals/:groupId', protect, requireVerifiedDealer, validate(groupIdParam, 'params'), ctrl.getDeal);
router.get('/compare/:groupId', protect, validate(groupIdParam, 'params'), ctrl.compare);
router.post('/groups/:groupId', protect, requireVerifiedDealer, validate(groupIdParam, 'params'), validate(offerCreateSchema), ctrl.submit);

router.use(protect, requireVerifiedDealer);
router.get('/:id', validate(idParam, 'params'), ctrl.getOffer);
router.patch('/:id/revise', validate(idParam, 'params'), validate(offerReviseSchema), ctrl.revise);
router.post('/:id/withdraw', validate(idParam, 'params'), ctrl.withdraw);

module.exports = router;
