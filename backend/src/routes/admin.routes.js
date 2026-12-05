const router = require('express').Router();
const ctrl = require('../controllers/admin.controller');
const ctrlQuotation = require('../controllers/adminQuotation.controller');
const ctrlVerification = require('../controllers/dealerVerification.controller');
const ctrlPurchase = require('../controllers/purchase.controller');
const ctrlHandover = require('../controllers/handover.controller');
const ctrlNotification = require('../controllers/notification.controller');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParam, adminUserUpdateSchema, adminDealerUpdateSchema, verificationDecisionSchema, adminCancelSchema, settingsUpdateSchema, billingStatusSchema, adminGroupQuerySchema, adminGroupUpdateSchema, adminQuotationQuerySchema, adminFlagSchema, adminFlagResolveSchema, adminOfferWithdrawSchema, adminPurchaseQuerySchema, adminPurchaseInitiateSchema, purchaseAdjustmentSchema, resolveDisputeSchema } = require('../utils/validators');

router.use(protect, authorize('admin'));

router.get('/overview', ctrl.overview);
router.get('/users', ctrl.listUsers);
router.patch('/users/:id', validate(idParam, 'params'), validate(adminUserUpdateSchema), ctrl.updateUser);
router.delete('/users/:id', validate(idParam, 'params'), ctrl.deleteUser);
router.patch('/users/:id/decision', validate(idParam, 'params'), ctrl.userDecision);
router.patch('/users/:id/verification', validate(idParam, 'params'), ctrl.userDecision);
router.patch('/users/:id/verify', validate(idParam, 'params'), ctrl.userDecision);
router.get('/dealers', ctrl.listDealers);
router.get('/dealers/:id/verification', validate(idParam, 'params'), ctrlVerification.getApplicationForDealerId);
router.patch('/dealers/:id', validate(idParam, 'params'), validate(adminDealerUpdateSchema), ctrl.updateDealer);
router.patch('/dealers/:id/decision', validate(idParam, 'params'), validate(verificationDecisionSchema), ctrl.dealerDecision);
router.get('/groups', validate(adminGroupQuerySchema, 'query'), ctrl.listGroups);
router.get('/groups/statuses', ctrl.listGroupStatuses);
router.get('/groups/:id', validate(idParam, 'params'), ctrl.getGroup);
router.get('/groups/:id/members', validate(idParam, 'params'), ctrl.listGroupMembers);
router.get('/groups/:id/activity', validate(idParam, 'params'), ctrl.listGroupActivity);
router.patch('/groups/:id', validate(idParam, 'params'), validate(adminGroupUpdateSchema), ctrl.updateGroup);
router.delete('/groups/:id', validate(idParam, 'params'), ctrl.deleteGroup);
router.post('/groups/:id/cancel', validate(idParam, 'params'), validate(adminCancelSchema), ctrl.forceCancelGroup);
router.post('/lifecycle', ctrl.triggerLifecycle);
router.get('/offers', validate(adminQuotationQuerySchema, 'query'), ctrlQuotation.list);
router.get('/offers/overview', ctrlQuotation.overview);
router.get('/offers/analytics', ctrlQuotation.analytics);
router.get('/offers/comparison', ctrlQuotation.compareAdminQuotations);
router.get('/offers/:id', validate(idParam, 'params'), ctrlQuotation.get);
router.get('/offers/:id/revisions', validate(idParam, 'params'), ctrlQuotation.revisions);
router.get('/offers/:id/revisions/:from/compare/:to', validate(idParam.passthrough(), 'params'), ctrlQuotation.compareRevisions);
router.get('/offers/:id/activity', validate(idParam, 'params'), ctrlQuotation.activity);
router.post('/offers/:id/flag', validate(idParam, 'params'), validate(adminFlagSchema), ctrlQuotation.flag);
router.post('/offers/:id/flag/resolve', validate(idParam, 'params'), validate(adminFlagResolveSchema), ctrlQuotation.resolveFlag);
router.post('/offers/:id/withdraw', validate(idParam, 'params'), validate(adminOfferWithdrawSchema), ctrlQuotation.withdraw);

/* Finance: purchases (read-only for admin) */
router.get('/purchases', validate(adminPurchaseQuerySchema, 'query'), ctrlPurchase.adminList);
router.get('/purchases/overview', ctrlPurchase.adminOverview);
router.get('/purchases/eligible', ctrlPurchase.readOnlyAdminPurchase, ctrlPurchase.adminEligible);
router.post('/purchases/initiate', ctrlPurchase.readOnlyAdminPurchase, validate(adminPurchaseInitiateSchema), ctrlPurchase.adminInitiate);
router.post('/purchases/:id/invoice/adjustment', ctrlPurchase.readOnlyAdminPurchase, validate(idParam, 'params'), validate(purchaseAdjustmentSchema), ctrlPurchase.addAdjustment);

/* Notifications: admin-only access to the signed-in administrator's own inbox */
router.get('/notifications', ctrlNotification.list);
router.get('/notifications/unread-count', ctrlNotification.unreadCount);
router.post('/notifications/read-all', ctrlNotification.readAll);
router.post('/notifications/:id/read', validate(idParam, 'params'), ctrlNotification.readOne);

router.get('/settings', ctrl.getSettingsCtrl);
router.put('/settings', validate(settingsUpdateSchema), ctrl.updateSettings);
router.get('/billing', ctrl.listBills);
router.patch('/billing/:id', validate(idParam, 'params'), validate(billingStatusSchema), ctrl.updateBill);

/* Delivery dispute management */
router.get('/disputes', ctrlHandover.listDisputes);
router.get('/disputes/:id', validate(idParam, 'params'), ctrlHandover.getDispute);
router.post('/disputes/:id/resolve', validate(idParam, 'params'), validate(resolveDisputeSchema), ctrlHandover.resolveDispute);

module.exports = router;
