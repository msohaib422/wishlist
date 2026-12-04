const Purchase = require('../models/Purchase');
const Dealer = require('../models/Dealer');
const ApiError = require('../utils/ApiError');
const { ok, created } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/advancePayment.service');

const idOf = (value) => String(value?._id || value);

async function ownDealer(purchase, user) {
  if (!user || user.role !== 'dealer') return false;
  const dealer = await Dealer.findOne({ user: user._id }).select('_id').lean();
  return Boolean(dealer && String(dealer._id) === idOf(purchase.dealer));
}

async function assertCanView(purchase, user) {
  if (user.role === 'admin') return;
  if (idOf(purchase.buyer) === String(user._id)) return;
  if (await ownDealer(purchase, user)) return;
  throw ApiError.forbidden('You cannot access this advance invoice');
}

async function loadPurchase(id) {
  const purchase = await Purchase.findById(id).lean();
  if (!purchase) throw ApiError.notFound('Purchase not found');
  return purchase;
}

async function loadInvoice(purchase) {
  const invoice = await service.getForPurchase(purchase._id);
  if (!invoice) throw ApiError.notFound('Advance invoice has not been issued for this purchase');
  return invoice;
}

/** Dealer-only: raise the single advance invoice for a buyer's purchase. */
const generate = asyncHandler(async (req, res) => {
  const purchase = await loadPurchase(req.params.id);
  if (String(purchase.dealer) !== String(req.dealer._id)) {
    throw ApiError.forbidden('This purchase does not belong to your dealership');
  }
  const invoice = await service.generateInvoice({ purchase, actor: req.user._id, ip: req.ip });
  return created(res, { invoice }, 'Advance payment invoice generated');
});

const getForPurchase = asyncHandler(async (req, res) => {
  const purchase = await loadPurchase(req.params.id);
  await assertCanView(purchase, req.user);
  const invoice = await loadInvoice(purchase);
  return ok(res, { invoice });
});

const downloadPdf = asyncHandler(async (req, res) => {
  const purchase = await loadPurchase(req.params.id);
  await assertCanView(purchase, req.user);
  const invoice = await loadInvoice(purchase);
  const pdf = service.buildAdvanceInvoicePdf(invoice);
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${invoice.invoiceNumber}.pdf"`,
    'Content-Length': String(pdf.length),
  });
  return res.status(200).send(pdf);
});

/** Buyer-only: submit transfer evidence against their own advance invoice. */
const submitEvidence = asyncHandler(async (req, res) => {
  const purchase = await loadPurchase(req.params.id);
  if (idOf(purchase.buyer) !== String(req.user._id)) {
    throw ApiError.forbidden('Only the buyer can submit advance payment evidence');
  }
  const invoice = await loadInvoice(purchase);
  if (idOf(invoice.buyer) !== String(req.user._id) || idOf(invoice.purchase) !== idOf(purchase)) {
    throw ApiError.forbidden('This invoice does not belong to your purchase');
  }
  const updated = await service.submitEvidence(invoice, req.file, { note: req.body.note }, req.user._id);
  return created(res, { invoice: updated }, 'Payment evidence submitted for verification');
});

/** Dealer-only: verify or reject evidence. Purchase status is never changed. */
const decideVerification = asyncHandler(async (req, res) => {
  const purchase = await loadPurchase(req.params.id);
  if (String(purchase.dealer) !== String(req.dealer._id)) {
    throw ApiError.forbidden('This purchase does not belong to your dealership');
  }
  const invoice = await loadInvoice(purchase);
  if (idOf(invoice.dealer) !== String(req.dealer._id)) {
    throw ApiError.forbidden('This invoice does not belong to your dealership');
  }
  const updated = await service.decideVerification(
    invoice,
    { decision: req.body.decision, note: req.body.note },
    req.user._id,
    req.ip
  );
  return ok(res, { invoice: updated }, updated.paymentStatus === 'verified' ? 'Advance payment verified' : 'Evidence rejected');
});

const getDealerConfig = asyncHandler(async (req, res) => {
  const dealer = await Dealer.findOne({ user: req.user._id }).select('_id').lean();
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  return ok(res, { config: await service.getDealerConfig(dealer._id) });
});

const updateDealerConfig = asyncHandler(async (req, res) => {
  const dealer = await Dealer.findOne({ user: req.user._id });
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  const config = await service.updateDealerConfig(dealer, req.body);
  return ok(res, { config }, 'Advance payment settings saved');
});

module.exports = {
  generate,
  getForPurchase,
  downloadPdf,
  submitEvidence,
  decideVerification,
  getDealerConfig,
  updateDealerConfig,
};
