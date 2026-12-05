const router = require('express').Router();
const ctrl = require('../controllers/offer.controller');
const { protect, requireVerifiedDealer, attachDealer, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  idParam, groupIdParam, offerCreateSchema, offerReviseSchema, dealerOfferQuerySchema, eligibleQuerySchema, dealerDealsQuerySchema,
} = require('../utils/validators');

/* ---- dealer opportunity marketplace (Eligible Groups) ---- */
// Verified dealers get the full opportunity marketplace + dashboard metrics.
router.get('/eligible', protect, requireVerifiedDealer, validate(eligibleQuerySchema, 'query'), ctrl.eligibleGroups);
// Unverified dealers may browse read-only information, but never submit.
router.get('/eligible/preview', protect, attachDealer, validate(eligibleQuerySchema, 'query'), ctrl.eligiblePreview);
router.get('/eligible/:groupId', protect, attachDealer, validate(groupIdParam, 'params'), ctrl.eligibleGroupDetail);

// Saved opportunities persist per dealership and survive refreshes.
router.get('/saved', protect, authorize('dealer'), attachDealer, ctrl.savedGroups);
router.post('/saved/:groupId', protect, authorize('dealer'), attachDealer, validate(groupIdParam, 'params'), ctrl.saveGroup);
router.delete('/saved/:groupId', protect, authorize('dealer'), attachDealer, validate(groupIdParam, 'params'), ctrl.unsaveGroup);

/* ---- existing quotation system (reused by the marketplace) ---- */
router.get('/mine', protect, requireVerifiedDealer, validate(dealerOfferQuerySchema, 'query'), ctrl.myOffers);
router.get('/deals', protect, requireVerifiedDealer, validate(dealerDealsQuerySchema, 'query'), ctrl.selectedDeals);
router.get('/deals/:groupId', protect, requireVerifiedDealer, validate(groupIdParam, 'params'), ctrl.getDeal);
router.get('/compare/:groupId', protect, validate(groupIdParam, 'params'), ctrl.compare);
router.post('/groups/:groupId', protect, requireVerifiedDealer, validate(groupIdParam, 'params'), validate(offerCreateSchema), ctrl.submit);

router.use(protect, requireVerifiedDealer);
router.get('/:id', validate(idParam, 'params'), ctrl.getOffer);
router.patch('/:id/revise', validate(idParam, 'params'), validate(offerReviseSchema), ctrl.revise);
router.post('/:id/withdraw', validate(idParam, 'params'), ctrl.withdraw);
router.delete('/:id', validate(idParam, 'params'), ctrl.archive);

module.exports = router;
