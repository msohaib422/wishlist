const Purchase = require('../models/Purchase');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const Dealer = require('../models/Dealer');
const PaymentRecord = require('../models/PaymentRecord');
const ApiError = require('../utils/ApiError');
const { ok, created, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const purchaseService = require('../services/purchase.service');
const { buildInvoicePdf } = require('../services/invoice.service');
const { audit } = require('../utils/audit');

const idOf = (value) => String(value?._id || value);

async function isOwnDealer(purchase, user) {
  if (!user || user.role !== 'dealer') return false;
  const dealer = await Dealer.findOne({ user: user._id }).select('_id').lean();
  return Boolean(dealer && String(dealer._id) === idOf(purchase.dealer));
}

async function paymentsByPurchase(purchaseIds) {
  const rows = await PaymentRecord.find({ purchase: { $in: purchaseIds } }).lean();
  return rows.reduce((acc, row) => {
    const key = String(row.purchase);
    if (!acc[key]) acc[key] = [];
    acc[key].push(row);
    return acc;
  }, {});
}

async function assertCanView(purchase, user) {
  if (user.role === 'admin') return;
  if (idOf(purchase.buyer) === String(user._id)) return;
  if (await isOwnDealer(purchase, user)) return;
  throw ApiError.forbidden('You cannot access this purchase');
}

const initiate = asyncHandler(async (req, res) => {
  const group = await Group.findById(req.params.groupId);
  if (!group) throw ApiError.notFound('Group not found');
  const offer = await DealerOffer.findById(req.body.offer);
  if (!offer) throw ApiError.notFound('Offer not found');
  const purchase = await purchaseService.initiate({
    group,
    offer,
    buyer: req.user,
    note: req.body.dealerNote || '',
    actor: req.user._id,
    ip: req.ip,
  });
  return created(res, { purchase }, 'Purchase initiated');
});

const myPurchases = asyncHandler(async (req, res) => {
  const items = await Purchase.find({ buyer: req.user._id, isDeleted: { $ne: true } })
    .populate([
      { path: 'group', select: 'title status' },
      { path: 'dealer', select: 'businessName address' },
      { path: 'vehicle', populate: { path: 'manufacturer', select: 'name' } },
      { path: 'invoice', select: 'invoiceNumber paymentStatus totalPayable' },
      { path: 'advanceInvoice' },
      { path: 'activeAgreement', select: 'documentId version status generatedAt' },
    ])
    .sort({ createdAt: -1 })
    .lean();
  const payments = await paymentsByPurchase(items.map((p) => p._id));
  return ok(res, { items: purchaseService.decoratePurchaseViews(items, payments) });
});

const getById = asyncHandler(async (req, res) => {
  const purchase = await purchaseService.getDetails(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  await assertCanView(purchase, req.user);
  return ok(res, { purchase });
});

const addEvidence = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  const buyer = String(purchase.buyer) === String(req.user._id);
  const dealer = await isOwnDealer(purchase, req.user);
  if (!buyer && !dealer) throw ApiError.forbidden('You cannot upload evidence for this purchase');
  const updated = await purchaseService.addEvidence(purchase, req.file, req.body.note || req.body.description, buyer ? req.user._id : req.user._id);
  return created(res, { purchase: updated }, 'Evidence uploaded');
});

const addEvidenceBatch = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  const buyer = String(purchase.buyer) === String(req.user._id);
  const dealer = await isOwnDealer(purchase, req.user);
  if (!buyer && !dealer) throw ApiError.forbidden('You cannot upload evidence for this purchase');
  const updated = await purchaseService.addEvidenceBatch(
    purchase,
    req.files || [],
    { note: req.body.note, description: req.body.description, documentType: req.body.documentType },
    req.user._id
  );
  return created(res, { purchase: updated }, 'Evidence uploaded');
});

const dealerPurchases = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = { dealer: req.dealer._id, isDeleted: { $ne: true } };
  if (q.status) filter.status = q.status;
  if (q.search && String(q.search).trim()) {
    const rx = new RegExp(String(q.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const groups = await Group.find({ title: rx }).distinct('_id');
    filter.$or = [{ group: { $in: groups } }, { _id: q.search }];
  }
  const page = Number(q.page) || 1;
  const limit = Number(q.limit) || 12;
  const [items, total] = await Promise.all([
    Purchase.find(filter)
      .populate([
        { path: 'group', select: 'title status' },
        { path: 'vehicle', populate: { path: 'manufacturer', select: 'name' } },
        { path: 'buyer', select: 'name' },
        { path: 'invoice', select: 'invoiceNumber' },
        { path: 'advanceInvoice' },
        { path: 'activeAgreement', select: 'documentId version status' },
      ])
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Purchase.countDocuments(filter),
  ]);
  const payments = await paymentsByPurchase(items.map((p) => p._id));
  return paginated(res, { items: purchaseService.decoratePurchaseViews(items, payments), page, limit, total });
});

const dealerConfirm = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (String(purchase.dealer) !== String(req.dealer._id)) throw ApiError.forbidden('This purchase does not belong to your dealership');
  const updated = await purchaseService.dealerConfirm(purchase, req.body.note, req.user._id);
  await audit({ actor: req.user._id, action: 'purchase.dealer_confirmed', targetType: 'Purchase', targetId: String(purchase._id), metadata: { note: req.body.note || '' }, ip: req.ip });
  return ok(res, { purchase: updated }, 'Purchase confirmed');
});

const dealerDecline = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (String(purchase.dealer) !== String(req.dealer._id)) throw ApiError.forbidden('This purchase does not belong to your dealership');
  const updated = await purchaseService.dealerDecline(purchase, req.body.reason, req.user._id, req.ip);
  return ok(res, { purchase: updated }, 'Purchase declined');
});

/** Dealer safe-delete: archive only this dealer's purchase. */
const archivePurchase = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (String(purchase.dealer) !== String(req.dealer._id)) throw ApiError.forbidden('This purchase does not belong to your dealership');
  const updated = await purchaseService.archiveForDealer(purchase, {
    dealerId: req.dealer._id,
    reason: req.body.reason || '',
    actor: req.user._id,
    ip: req.ip,
  });
  return ok(res, { purchase: { _id: updated._id, isDeleted: true } }, 'Purchase archived; all financial and audit records preserved');
});

const adminList = asyncHandler(async (req, res) => {
  const result = await purchaseService.adminList(req.query || {});
  return paginated(res, result);
});

const adminOverview = asyncHandler(async (_req, res) => ok(res, { overview: await purchaseService.overview() }));

const adminEligible = asyncHandler(async (_req, res) => ok(res, { items: await purchaseService.eligibleGroups() }));

const adminInitiate = asyncHandler(async (req, res) => {
  const purchase = await purchaseService.adminInitiate({
    ...req.body,
    adminId: req.user._id,
    ip: req.ip,
  });
  return created(res, { purchase }, 'Purchase initiated');
});

const adminSetStatus = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  const updated = await purchaseService.adminSetStatus(purchase, req.body.status, req.body.note, req.user._id, req.ip);
  return ok(res, { purchase: updated }, updated.status === 'verified' ? 'Purchase verified; dealer invoice generated' : 'Verification started');
});

const requestEvidence = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  const updated = await purchaseService.requestEvidence(purchase, req.body.reason, req.user._id, req.ip);
  return ok(res, { purchase: updated }, 'Additional evidence requested');
});

const rejectEvidence = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  const updated = await purchaseService.rejectEvidence(purchase, req.body.reason, req.user._id, req.ip);
  return ok(res, { purchase: updated }, 'Evidence rejected');
});

const cancel = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  const isBuyer = String(purchase.buyer) === String(req.user._id);
  if (!isBuyer) throw ApiError.forbidden('You cannot cancel this purchase');
  const updated = await purchaseService.cancel(purchase, req.body.reason, req.user, req.ip);
  return ok(res, { purchase: updated }, 'Purchase cancelled');
});

const readOnlyAdminPurchase = (_req, _res, next) => next(ApiError.forbidden('Admin purchase access is read-only'));

/** Supersede (never delete) a mistakenly uploaded document. */
const removeEvidence = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (String(purchase.buyer) !== String(req.user._id)) throw ApiError.forbidden('Only the buyer can supersede evidence');
  const updated = await purchaseService.removeEvidence(purchase, req.params.evidenceId, req.user._id);
  return ok(res, { purchase: updated }, 'Document superseded');
});

const getInvoice = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id).select('buyer dealer').lean();
  if (!purchase) throw ApiError.notFound('Purchase not found');
  await assertCanView(purchase, req.user);
  const invoice = await require('../services/invoice.service').getInvoiceForPurchase(purchase._id);
  if (!invoice) throw ApiError.notFound('Invoice has not been issued for this purchase');
  return ok(res, { invoice });
});

const downloadInvoice = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id).select('buyer dealer').lean();
  if (!purchase) throw ApiError.notFound('Purchase not found');
  await assertCanView(purchase, req.user);
  const invoice = await require('../services/invoice.service').getInvoiceForPurchase(purchase._id);
  if (!invoice) throw ApiError.notFound('Invoice has not been issued for this purchase');
  const pdf = buildInvoicePdf(invoice);
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${invoice.invoiceNumber}.pdf"`,
    'Content-Length': String(pdf.length),
  });
  return res.status(200).send(pdf);
});

const addAdjustment = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id).select('_id').lean();
  if (!purchase) throw ApiError.notFound('Purchase not found');
  const invoice = await require('../services/invoice.service').getInvoiceForPurchase(purchase._id);
  if (!invoice) throw ApiError.notFound('Invoice not found');
  if (req.body.amount <= 0) throw ApiError.badRequest('Adjustment amount must be positive');
  const updated = await require('../services/invoice.service').addAdjustment(invoice, {
    amount: req.body.amount,
    reason: req.body.reason,
    actor: req.user._id,
  });
  await audit({ actor: req.user._id, action: 'purchase.invoice_adjustment', targetType: 'DealerInvoice', targetId: String(invoice._id), metadata: { amount: req.body.amount, reason: req.body.reason }, ip: req.ip });
  return ok(res, { invoice: updated }, 'Credit note appended');
});

module.exports = {
  initiate,
  myPurchases,
  getById,
  addEvidence,
  addEvidenceBatch,
  dealerPurchases,
  dealerConfirm,
  dealerDecline,
  archivePurchase,
  adminList,
  adminOverview,
  adminEligible,
  adminInitiate,
  adminSetStatus,
  requestEvidence,
  rejectEvidence,
  cancel,
  removeEvidence,
  getInvoice,
  downloadInvoice,
  addAdjustment,
  readOnlyAdminPurchase,
};
