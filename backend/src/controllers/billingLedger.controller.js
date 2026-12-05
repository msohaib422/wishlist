const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { ok, created } = require('../utils/apiResponse');
const Purchase = require('../models/Purchase');
const Dealer = require('../models/Dealer');
const PaymentRecord = require('../models/PaymentRecord');
const billingLedgerService = require('../services/billingLedger.service');

async function resolveScope(user) {
  if (user.role === 'admin') return { role: 'admin', userId: user._id, dealerId: null };
  if (user.role === 'dealer') {
    const dealer = await Dealer.findOne({ user: user._id }).select('_id').lean();
    if (!dealer) throw ApiError.notFound('Dealer profile not found');
    return { role: 'dealer', userId: user._id, dealerId: dealer._id };
  }
  return { role: 'buyer', userId: user._id, dealerId: null };
}

async function resolvePurchaseAccess(purchaseId, user) {
  const purchase = await Purchase.findById(purchaseId)
    .populate('buyer', 'name email phone')
    .populate('dealer', 'businessName phone user')
    .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name' } });
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (user.role === 'admin') return { purchase, isDealer: false, isBuyer: false };
  if (user.role === 'buyer' && String(purchase.buyer._id || purchase.buyer) === String(user._id)) {
    return { purchase, isDealer: false, isBuyer: true };
  }
  if (user.role === 'dealer') {
    const dealer = await Dealer.findOne({ user: user._id }).select('_id').lean();
    if (dealer && String(purchase.dealer._id || purchase.dealer) === String(dealer._id)) {
      return { purchase, isDealer: true, isBuyer: false };
    }
  }
  throw ApiError.forbidden('You do not have access to this billing record');
}

exports.getSummary = asyncHandler(async (req, res) => {
  const scope = await resolveScope(req.user);
  const summary = await billingLedgerService.getBillingSummary(scope);
  return ok(res, { summary });
});

exports.listRecords = asyncHandler(async (req, res) => {
  const scope = await resolveScope(req.user);
  const { records, meta } = await billingLedgerService.getBillingRecords({
    ...scope,
    page: req.query.page,
    limit: req.query.limit,
    search: req.query.search,
  });
  return res.status(200).json({ success: true, data: { records }, meta });
});

exports.getRecordByPurchase = asyncHandler(async (req, res) => {
  await resolvePurchaseAccess(req.params.purchaseId, req.user);
  const record = await billingLedgerService.getBillingRecordForPurchase(req.params.purchaseId);
  if (!record) throw ApiError.notFound('Billing record not found');
  return ok(res, { record });
});

exports.submitRemainingPayment = asyncHandler(async (req, res) => {
  const { purchase } = await resolvePurchaseAccess(req.params.purchaseId, req.user);
  const paymentRecord = await billingLedgerService.submitRemainingPayment({
    purchase,
    amount: req.body.amount,
    paymentMethod: req.body.paymentMethod,
    transactionReference: req.body.transactionReference,
    notes: req.body.notes,
    file: req.file || null,
    actor: req.user._id,
    actorRole: req.user.role,
    ip: req.ip,
  });
  return created(res, { paymentRecord }, 'Remaining payment submitted for verification');
});

exports.verifyPayment = asyncHandler(async (req, res) => {
  const existing = await PaymentRecord.findById(req.params.paymentId).lean();
  if (!existing) throw ApiError.notFound('Payment record not found');
  const { isDealer } = await resolvePurchaseAccess(existing.purchase, req.user);
  if (req.user.role !== 'admin' && !isDealer) {
    throw ApiError.forbidden('Only an administrator or the assigned dealer can verify this payment');
  }
  const paymentRecord = await billingLedgerService.verifyPaymentRecord({
    paymentRecordId: req.params.paymentId,
    decision: req.body.decision,
    note: req.body.note,
    actor: req.user._id,
    actorRole: req.user.role,
    ip: req.ip,
  });
  return ok(res, { paymentRecord }, `Payment ${req.body.decision}`);
});

exports.downloadReceiptPdf = asyncHandler(async (req, res) => {
  const record = await PaymentRecord.findById(req.params.paymentId).lean();
  if (!record) throw ApiError.notFound('Payment record not found');
  const { purchase } = await resolvePurchaseAccess(record.purchase, req.user);
  const buffer = billingLedgerService.buildPaymentReceiptPdf(record, purchase);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${record.receiptNumber || 'receipt'}.pdf"`);
  return res.send(buffer);
});

exports.downloadFinancialStatement = asyncHandler(async (req, res) => {
  await resolvePurchaseAccess(req.params.purchaseId, req.user);
  const record = await billingLedgerService.getBillingRecordForPurchase(req.params.purchaseId);
  if (!record) throw ApiError.notFound('Billing record not found');
  const buffer = billingLedgerService.buildFinancialStatementPdf(record);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="STATEMENT-${record.purchaseReferenceId}.pdf"`);
  return res.send(buffer);
});
