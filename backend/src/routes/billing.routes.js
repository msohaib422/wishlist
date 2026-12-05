const router = require('express').Router();
const ctrl = require('../controllers/billing.controller');
const ledgerCtrl = require('../controllers/billingLedger.controller');
const { protect, requireVerifiedDealer } = require('../middleware/auth');
const { uploadDocument } = require('../middleware/upload');
const validate = require('../middleware/validate');
const { z } = require('zod');
const { objectId, remainingPaymentSchema, paymentVerifySchema } = require('../utils/validators');

const purchaseIdParam = z.object({ purchaseId: objectId });
const paymentIdParam = z.object({ paymentId: objectId });

router.use(protect);

/* Existing dealer platform success-fee billing (preserved) */
router.get('/', requireVerifiedDealer, ctrl.myBills);

/* Connected transaction Billing Ledger (Buyer, Dealer, Admin — role-scoped) */
router.get('/summary', ledgerCtrl.getSummary);
router.get('/records', ledgerCtrl.listRecords);
router.get('/records/:purchaseId', validate(purchaseIdParam, 'params'), ledgerCtrl.getRecordByPurchase);
router.get('/records/:purchaseId/statement/pdf', validate(purchaseIdParam, 'params'), ledgerCtrl.downloadFinancialStatement);
router.post('/records/:purchaseId/payments', validate(purchaseIdParam, 'params'), uploadDocument, validate(remainingPaymentSchema), ledgerCtrl.submitRemainingPayment);
router.patch('/payments/:paymentId/verify', validate(paymentIdParam, 'params'), validate(paymentVerifySchema), ledgerCtrl.verifyPayment);
router.get('/payments/:paymentId/receipt/pdf', validate(paymentIdParam, 'params'), ledgerCtrl.downloadReceiptPdf);

module.exports = router;
