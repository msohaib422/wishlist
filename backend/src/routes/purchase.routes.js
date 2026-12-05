const router = require('express').Router();
const ctrl = require('../controllers/purchase.controller');
const advanceCtrl = require('../controllers/advanceInvoice.controller');
const handoverCtrl = require('../controllers/handover.controller');
const { protect, authorize, requireVerifiedDealer, restrictUnverifiedDealer } = require('../middleware/auth');
const { uploadDocument, uploadDocuments } = require('../middleware/upload');
const validate = require('../middleware/validate');
const {
  idParam,
  groupIdParam,
  purchaseInitiateSchema,
  purchaseEvidenceSchema,
  purchaseStatusUpdateSchema,
  purchaseCancelSchema,
  purchaseDecisionReasonSchema,
  advanceEvidenceSchema,
  advanceVerificationSchema,
  handoverDetailsSchema,
  dealerDeliveredSchema,
  buyerConfirmDeliverySchema,
  buyerDisputeDeliverySchema,
  agreementReviseSchema,
  purchaseArchiveSchema,
} = require('../utils/validators');

router.use(protect);

/* Static paths first — /:id must not swallow /mine, /dealer/list, etc. */
router.post('/groups/:groupId', validate(groupIdParam, 'params'), validate(purchaseInitiateSchema), ctrl.initiate);
router.get('/mine', ctrl.myPurchases);
router.get('/dealer/list', requireVerifiedDealer, ctrl.dealerPurchases);
router.get('/admin/list', authorize('admin'), ctrl.adminList);

/* Advance payment invoice (dealer-issued, separate from the final sale invoice) */
router.post('/:id/advance-invoice', requireVerifiedDealer, validate(idParam, 'params'), advanceCtrl.generate);
router.get('/:id/advance-invoice', validate(idParam, 'params'), advanceCtrl.getForPurchase);
router.get('/:id/advance-invoice/pdf', validate(idParam, 'params'), advanceCtrl.downloadPdf);
router.post('/:id/advance-invoice/evidence', validate(idParam, 'params'), uploadDocument, validate(advanceEvidenceSchema), advanceCtrl.submitEvidence);
router.patch('/:id/advance-invoice/verification', requireVerifiedDealer, validate(idParam, 'params'), validate(advanceVerificationSchema), advanceCtrl.decideVerification);

/* Buyer / shared */
router.get('/:id', validate(idParam, 'params'), ctrl.getById);
router.post('/:id/evidence', restrictUnverifiedDealer, validate(idParam, 'params'), uploadDocument, validate(purchaseEvidenceSchema), ctrl.addEvidence);
router.post('/:id/evidence/batch', restrictUnverifiedDealer, validate(idParam, 'params'), uploadDocuments, validate(purchaseEvidenceSchema), ctrl.addEvidenceBatch);
router.delete('/:id/evidence/:evidenceId', validate(idParam, 'params'), ctrl.removeEvidence);
router.post('/:id/cancel', validate(idParam, 'params'), validate(purchaseCancelSchema), ctrl.cancel);

/* Dealer */
router.patch('/:id/confirm', requireVerifiedDealer, validate(idParam, 'params'), ctrl.dealerConfirm);
router.post('/:id/decline', requireVerifiedDealer, validate(idParam, 'params'), validate(purchaseDecisionReasonSchema), ctrl.dealerDecline);
router.delete('/:id', requireVerifiedDealer, validate(idParam, 'params'), validate(purchaseArchiveSchema), ctrl.archivePurchase);

/* Admin purchase access is strictly read-only */
router.patch('/:id/verification', authorize('admin'), ctrl.readOnlyAdminPurchase, validate(idParam, 'params'), validate(purchaseStatusUpdateSchema), ctrl.adminSetStatus);
router.post('/:id/verification/request-info', authorize('admin'), ctrl.readOnlyAdminPurchase, validate(idParam, 'params'), validate(purchaseDecisionReasonSchema), ctrl.requestEvidence);
router.post('/:id/verification/reject', authorize('admin'), ctrl.readOnlyAdminPurchase, validate(idParam, 'params'), validate(purchaseDecisionReasonSchema), ctrl.rejectEvidence);

/* Dealer sale invoice (buyer / dealer / admin only) */
router.get('/:id/invoice', validate(idParam, 'params'), ctrl.getInvoice);
router.get('/:id/invoice/pdf', validate(idParam, 'params'), ctrl.downloadInvoice);

/* Vehicle Purchase & Handover Agreement (versioned, QR-verified PDF) */
router.get('/:id/agreements', validate(idParam, 'params'), handoverCtrl.getAgreements);
router.post('/:id/agreements/revise', validate(idParam, 'params'), validate(agreementReviseSchema), handoverCtrl.reviseAgreement);
router.get('/:id/agreements/pdf', validate(idParam, 'params'), handoverCtrl.downloadAgreementPdf);

/* Vehicle handover details & Mutual Delivery Confirmation */
router.patch('/:id/handover-details', validate(idParam, 'params'), validate(handoverDetailsSchema), handoverCtrl.updateHandoverDetails);
router.post('/:id/delivery/dealer-confirm', requireVerifiedDealer, validate(idParam, 'params'), uploadDocument, validate(dealerDeliveredSchema), handoverCtrl.dealerMarkDelivered);
router.post('/:id/delivery/buyer-confirm', validate(idParam, 'params'), validate(buyerConfirmDeliverySchema), handoverCtrl.buyerConfirmReceived);
router.post('/:id/delivery/buyer-dispute', validate(idParam, 'params'), uploadDocument, validate(buyerDisputeDeliverySchema), handoverCtrl.buyerReportNotReceived);

module.exports = router;
