const router = require('express').Router();
const ctrl = require('../controllers/admin.controller');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParam, adminUserUpdateSchema, adminDealerUpdateSchema, verificationDecisionSchema, adminCancelSchema, settingsUpdateSchema, billingStatusSchema } = require('../utils/validators');

router.use(protect, authorize('admin'));

router.get('/overview', ctrl.overview);
router.get('/users', ctrl.listUsers);
router.patch('/users/:id', validate(idParam, 'params'), validate(adminUserUpdateSchema), ctrl.updateUser);
router.delete('/users/:id', validate(idParam, 'params'), ctrl.deleteUser);
router.patch('/users/:id/decision', validate(idParam, 'params'), ctrl.userDecision);
router.patch('/users/:id/verification', validate(idParam, 'params'), ctrl.userDecision);
router.patch('/users/:id/verify', validate(idParam, 'params'), ctrl.userDecision);
router.get('/dealers', ctrl.listDealers);
router.patch('/dealers/:id', validate(idParam, 'params'), validate(adminDealerUpdateSchema), ctrl.updateDealer);
router.patch('/dealers/:id/decision', validate(idParam, 'params'), validate(verificationDecisionSchema), ctrl.dealerDecision);
router.get('/groups', ctrl.listGroups);
router.post('/groups/:id/cancel', validate(idParam, 'params'), validate(adminCancelSchema), ctrl.forceCancelGroup);
router.post('/lifecycle', ctrl.triggerLifecycle);
router.get('/offers', ctrl.listOffers);
router.get('/settings', ctrl.getSettingsCtrl);
router.put('/settings', validate(settingsUpdateSchema), ctrl.updateSettings);
router.get('/billing', ctrl.listBills);
router.patch('/billing/:id', validate(idParam, 'params'), validate(billingStatusSchema), ctrl.updateBill);

module.exports = router;
