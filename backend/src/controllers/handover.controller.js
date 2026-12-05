const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { ok, created } = require('../utils/apiResponse');
const Purchase = require('../models/Purchase');
const Dealer = require('../models/Dealer');
const agreementService = require('../services/agreement.service');
const handoverService = require('../services/handover.service');
const config = require('../config/env');
const { resolvePublicAppUrl } = require('../utils/publicAppUrl');

async function resolvePurchaseWithAccess(purchaseId, user) {
  const purchase = await Purchase.findById(purchaseId);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (user.role === 'admin') return { purchase, isDealer: false, isBuyer: false };
  if (user.role === 'buyer' && String(purchase.buyer) === String(user._id)) {
    return { purchase, isDealer: false, isBuyer: true };
  }
  if (user.role === 'dealer') {
    const dealer = await Dealer.findOne({ user: user._id }).select('_id').lean();
    if (dealer && String(purchase.dealer) === String(dealer._id)) {
      return { purchase, isDealer: true, isBuyer: false };
    }
  }
  throw ApiError.forbidden('You do not have access to this purchase');
}

/** QR links use the configured origin, falling back to the real request origin. */
function getFrontendBaseUrl(req) {
  return resolvePublicAppUrl({ config, req });
}

exports.getAgreements = asyncHandler(async (req, res) => {
  await resolvePurchaseWithAccess(req.params.id, req.user);
  const agreements = await agreementService.getAgreementsForPurchase(req.params.id);
  return ok(res, { agreements, activeAgreement: agreements.find((a) => a.status === 'active') || agreements[0] || null });
});

exports.reviseAgreement = asyncHandler(async (req, res) => {
  const { purchase, isDealer } = await resolvePurchaseWithAccess(req.params.id, req.user);
  if (req.user.role !== 'admin' && !isDealer) {
    throw ApiError.forbidden('Only the assigned dealer or an administrator can revise an agreement');
  }
  const agreement = await agreementService.generateAgreementForPurchase({
    purchase,
    actor: req.user._id,
    reason: req.body.reason,
    isRevision: true,
    ip: req.ip,
  });
  return created(res, { agreement }, 'Purchase & Handover Agreement revised');
});

exports.downloadAgreementPdf = asyncHandler(async (req, res) => {
  await resolvePurchaseWithAccess(req.params.id, req.user);
  let agreement = null;
  if (req.query.version) {
    const all = await agreementService.getAgreementsForPurchase(req.params.id);
    agreement = all.find((a) => Number(a.version) === Number(req.query.version));
  } else {
    agreement = await agreementService.getLatestAgreementForPurchase(req.params.id);
  }
  if (!agreement) throw ApiError.notFound('Purchase & Handover Agreement has not been generated yet');
  const buffer = agreementService.buildAgreementPdf(agreement, getFrontendBaseUrl(req));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${agreement.documentId}.pdf"`);
  return res.send(buffer);
});

exports.verifyAgreementByToken = asyncHandler(async (req, res) => {
  const result = await agreementService.verifyByToken(req.params.token);
  return ok(res, result);
});

exports.updateHandoverDetails = asyncHandler(async (req, res) => {
  const { purchase, isDealer } = await resolvePurchaseWithAccess(req.params.id, req.user);
  if (req.user.role !== 'admin' && !isDealer) {
    throw ApiError.forbidden('Only the assigned dealer or an administrator can update handover details');
  }
  const updated = await handoverService.updateHandoverDetails(purchase, req.body, req.user._id, req.user.role, req.ip);
  return ok(res, { purchase: updated }, 'Vehicle & collection details updated');
});

exports.dealerMarkDelivered = asyncHandler(async (req, res) => {
  const { purchase, isDealer } = await resolvePurchaseWithAccess(req.params.id, req.user);
  if (!isDealer) throw ApiError.forbidden('Only the assigned dealer can mark the vehicle as delivered');
  const updated = await handoverService.dealerMarkDelivered(purchase, {
    actualDeliveryDate: req.body.actualDeliveryDate,
    actualDeliveryTime: req.body.actualDeliveryTime,
    handoverNotes: req.body.handoverNotes,
    file: req.file || null,
    actor: req.user._id,
    ip: req.ip,
  });
  return ok(res, { purchase: updated }, 'Vehicle marked as delivered. Awaiting buyer confirmation.');
});

exports.buyerConfirmReceived = asyncHandler(async (req, res) => {
  const { purchase, isBuyer } = await resolvePurchaseWithAccess(req.params.id, req.user);
  if (!isBuyer) throw ApiError.forbidden('Only the buyer can confirm physical receipt of the vehicle');
  const updated = await handoverService.buyerConfirmReceived(purchase, {
    note: req.body.note,
    actor: req.user._id,
    ip: req.ip,
  });
  return ok(res, { purchase: updated }, 'Vehicle delivery confirmed. Purchase completed.');
});

exports.buyerReportNotReceived = asyncHandler(async (req, res) => {
  const { purchase, isBuyer } = await resolvePurchaseWithAccess(req.params.id, req.user);
  if (!isBuyer) throw ApiError.forbidden('Only the buyer can report non-delivery');
  const result = await handoverService.buyerReportNotReceived(purchase, {
    statement: req.body.statement,
    file: req.file || null,
    actor: req.user._id,
    ip: req.ip,
  });
  return created(res, result, 'Delivery dispute created and escalated to Admin');
});

exports.listDisputes = asyncHandler(async (req, res) => {
  const { items, meta } = await handoverService.listDisputes({
    status: req.query.status,
    page: req.query.page,
    limit: req.query.limit,
  });
  return res.status(200).json({ success: true, data: { disputes: items }, meta });
});

exports.getDispute = asyncHandler(async (req, res) => {
  const dispute = await handoverService.getDisputeById(req.params.id);
  if (!dispute) throw ApiError.notFound('Delivery dispute not found');
  return ok(res, { dispute });
});

exports.resolveDispute = asyncHandler(async (req, res) => {
  const result = await handoverService.resolveDispute({
    disputeId: req.params.id,
    decision: req.body.decision,
    reason: req.body.reason,
    actor: req.user._id,
    ip: req.ip,
  });
  return ok(res, result, 'Delivery dispute resolved');
});
