const mongoose = require('mongoose');
const PaymentRecord = require('../models/PaymentRecord');
const Purchase = require('../models/Purchase');
const AdvanceInvoice = require('../models/AdvanceInvoice');
const DealerInvoice = require('../models/DealerInvoice');
const User = require('../models/User');
const Dealer = require('../models/Dealer');
const Group = require('../models/Group');
const Vehicle = require('../models/Vehicle');
const { uploadBuffer } = require('../config/cloudinary');
const { notify, notifyAdmins } = require('./notification.service');
const { audit } = require('../utils/audit');
const ApiError = require('../utils/ApiError');
const { round2, DEFAULT_CURRENCY } = require('../utils/money');
const { PdfDocument, PAGE } = require('../utils/pdf');

function hasValue(v) {
  return v !== undefined && v !== null && v !== '';
}

/**
 * The single financial calculation used by Purchase, Billing and every PDF.
 * Every component comes from the immutable quotation snapshot at initiation;
 * no amount is invented or manually adjusted. When a dealer stated one
 * inclusive total (on-road/total payable) without an itemised split, the
 * residual above the agreed vehicle price is reported transparently as
 * "on-road / dealer-stated" rather than being split into guessed charges.
 */
function computePurchaseTotals(purchase, advanceInvoice, verifiedPayments = []) {
  const snap = purchase.quotationSnapshot || {};
  const currency = snap.currency || DEFAULT_CURRENCY;
  const originalPrice = round2(Number(snap.pricePerUnit ?? snap.finalPrice ?? purchase.unitPrice ?? purchase.totalAmount ?? 0));
  const agreedPrice = round2(Number(snap.finalPrice ?? purchase.totalAmount ?? 0));
  const discountAmount = originalPrice > agreedPrice ? round2(originalPrice - agreedPrice) : 0;

  const taxes = round2(Number(snap.taxes || 0));
  const registrationCharges = round2(Number(snap.registrationCharges || 0));
  const insuranceCharges = round2(Number(snap.insuranceCharges || 0));
  const deliveryCharges = round2(Number(snap.deliveryCharges || 0));
  const otherMandatoryCharges = round2(Number(snap.otherMandatoryCharges || 0));
  const additionalCharges = round2(registrationCharges + insuranceCharges + deliveryCharges + otherMandatoryCharges);

  const explicit = hasValue(snap.totalPayable)
    ? Number(snap.totalPayable)
    : hasValue(snap.onRoadPrice)
      ? Number(snap.onRoadPrice)
      : null;
  const totalPayable = round2(explicit ?? agreedPrice + taxes + additionalCharges);
  const totalPayableSource = explicit != null
    ? (snap.totalPayableSource || 'quotation_total')
    : 'agreed_amount_plus_declared_charges';
  const onRoadCharges = round2(Math.max(0, totalPayable - agreedPrice - taxes - additionalCharges));

  let verifiedAdvance = verifiedPayments
    .filter((p) => p.paymentType === 'advance')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  // Legacy safety: a verified invoice with no PaymentRecord still counts as
  // received; invoiced-but-unverified amounts never do.
  if (verifiedAdvance === 0 && advanceInvoice?.paymentStatus === 'verified') {
    verifiedAdvance = round2(Number(advanceInvoice.advanceAmount || 0));
  }

  const verifiedRemaining = verifiedPayments
    .filter((p) => p.paymentType === 'remaining')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const totalVerifiedPaid = round2(verifiedAdvance + verifiedRemaining);
  const remainingBalance = Math.max(0, round2(totalPayable - totalVerifiedPaid));
  const advanceAmount = advanceInvoice ? round2(Number(advanceInvoice.advanceAmount || 0)) : 0;

  return {
    currency,
    originalPrice,
    discountAmount,
    agreedPrice,
    onRoadCharges,
    taxes,
    registrationCharges,
    insuranceCharges,
    deliveryCharges,
    otherMandatoryCharges,
    additionalCharges,
    additionalChargesTotal: additionalCharges,
    totalPayable,
    totalPayableSource,
    advanceAmount,
    amountInvoiced: advanceAmount,
    verifiedAdvance: round2(verifiedAdvance),
    verifiedAdvanceReceived: round2(verifiedAdvance),
    verifiedRemaining: round2(verifiedRemaining),
    verifiedRemainingReceived: round2(verifiedRemaining),
    totalVerifiedPaid,
    remainingBalance,
  };
}

/**
 * Idempotent creation of a verified PaymentRecord when an AdvanceInvoice is verified.
 */
async function recordAdvancePaymentVerified({ purchase, invoice, actor }) {
  const existing = await PaymentRecord.findOne({
    purchase: purchase._id,
    paymentType: 'advance',
    verificationStatus: 'verified',
  });
  if (existing) return existing;

  const purchaseRef =
    purchase.purchaseReferenceId ||
    `PUR-${(purchase.createdAt || new Date()).getFullYear()}-${String(purchase._id).slice(-8).toUpperCase()}`;
  const year = new Date().getFullYear();
  const shortId = String(purchase._id).slice(-8).toUpperCase();
  const activeEvidence = (invoice.evidence || []).find((e) => e.status === 'active') || invoice.evidence?.[0] || {};
  const verifiedAt = invoice.verification?.decidedAt || new Date();

  return PaymentRecord.create({
    purchase: purchase._id,
    purchaseReferenceId: purchaseRef,
    group: purchase.group,
    buyer: purchase.buyer,
    dealer: purchase.dealer,
    advanceInvoice: invoice._id,
    paymentType: 'advance',
    amount: round2(Number(invoice.advanceAmount || 0)),
    currency: invoice.currency || DEFAULT_CURRENCY,
    paymentMethod: 'bank_transfer',
    transactionReference: invoice.invoiceNumber,
    paymentDate: activeEvidence.uploadedAt || invoice.issuedAt || new Date(),
    evidence: {
      url: activeEvidence.url || '',
      publicId: activeEvidence.publicId || '',
      resourceType: activeEvidence.resourceType || 'image',
      originalName: activeEvidence.originalName || '',
    },
    verificationStatus: 'verified',
    verifiedBy: actor,
    verifiedAt,
    receiptNumber: `RCP-ADV-${year}-${shortId}`,
    receiptIssuedAt: new Date(),
    submittedBy: purchase.buyer,
    notes: `Verified advance payment for ${invoice.invoiceNumber}`,
    history: [
      {
        at: verifiedAt,
        actor,
        actorRole: 'dealer',
        action: 'advance_payment_verified',
        fromStatus: 'pending_verification',
        toStatus: 'verified',
        note: `Receipt RCP-ADV-${year}-${shortId} issued`,
      },
    ],
  });
}

/**
 * Buyer or dealer submits a remaining/final payment record for verification.
 */
async function submitRemainingPayment({
  purchase,
  amount,
  paymentMethod = 'bank_transfer',
  transactionReference = '',
  notes = '',
  file = null,
  actor,
  actorRole = 'buyer',
  ip = '',
}) {
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (purchase.status === 'cancelled') throw ApiError.badRequest('Cannot record payment for a cancelled purchase');

  const pendingExists = await PaymentRecord.exists({
    purchase: purchase._id,
    paymentType: 'remaining',
    verificationStatus: 'pending_verification',
  });
  if (pendingExists) {
    throw ApiError.conflict('A remaining payment submission is already pending verification for this purchase');
  }

  const [advanceInvoice, verifiedPayments] = await Promise.all([
    AdvanceInvoice.findOne({ purchase: purchase._id }).lean(),
    PaymentRecord.find({ purchase: purchase._id, verificationStatus: 'verified' }).lean(),
  ]);
  const totals = computePurchaseTotals(purchase, advanceInvoice, verifiedPayments);
  if (totals.remainingBalance <= 0) {
    throw ApiError.badRequest('This purchase has no remaining balance due');
  }

  const payAmount = round2(Number(amount));
  if (!Number.isFinite(payAmount) || payAmount <= 0) {
    throw ApiError.badRequest('Payment amount must be greater than 0');
  }
  if (payAmount > totals.remainingBalance) {
    throw ApiError.badRequest(`Payment amount cannot exceed the remaining balance of ${totals.remainingBalance.toLocaleString('en-PK')} ${totals.currency}`);
  }

  let evidence = { url: '', publicId: '', resourceType: 'image', originalName: '' };
  if (file) {
    const uploaded = await uploadBuffer(file.buffer, {
      folder: 'remaining-payment-evidence',
      resourceType: 'auto',
      originalName: file.originalname,
    });
    evidence = {
      url: uploaded.secure_url || uploaded.url || '',
      publicId: uploaded.public_id || '',
      resourceType: uploaded.resource_type || 'image',
      originalName: file.originalname || 'Payment evidence',
    };
  }

  const purchaseRef =
    purchase.purchaseReferenceId ||
    `PUR-${(purchase.createdAt || new Date()).getFullYear()}-${String(purchase._id).slice(-8).toUpperCase()}`;

  const record = await PaymentRecord.create({
    purchase: purchase._id,
    purchaseReferenceId: purchaseRef,
    group: purchase.group,
    buyer: purchase.buyer,
    dealer: purchase.dealer,
    advanceInvoice: advanceInvoice?._id,
    dealerInvoice: purchase.invoice || undefined,
    paymentType: 'remaining',
    amount: payAmount,
    currency: totals.currency,
    paymentMethod,
    transactionReference: String(transactionReference || '').trim(),
    paymentDate: new Date(),
    evidence,
    verificationStatus: 'pending_verification',
    submittedBy: actor,
    notes: String(notes || '').trim(),
    history: [
      {
        at: new Date(),
        actor,
        actorRole,
        action: 'remaining_payment_submitted',
        fromStatus: null,
        toStatus: 'pending_verification',
        note: `${payAmount} ${totals.currency} via ${paymentMethod}`,
      },
    ],
  });

  await audit({
    actor,
    action: 'payment_record.submitted',
    targetType: 'PaymentRecord',
    targetId: String(record._id),
    metadata: { purchase: String(purchase._id), amount: payAmount, paymentType: 'remaining' },
    ip,
  });

  const dealerDoc = await Dealer.findById(purchase.dealer).select('user').lean();
  if (dealerDoc?.user && String(dealerDoc.user) !== String(actor)) {
    await notify(dealerDoc.user, {
      type: 'remaining_payment_submitted',
      title: 'Remaining payment submitted',
      message: `A buyer submitted a remaining payment of ${payAmount.toLocaleString('en-PK')} ${totals.currency} for ${purchaseRef}.`,
      data: { purchase: String(purchase._id), paymentRecord: String(record._id) },
      link: `/dealer/billing`,
    });
  }
  await notifyAdmins({
    type: 'remaining_payment_submitted',
    title: 'Remaining payment awaiting verification',
    message: `Remaining payment of ${payAmount.toLocaleString('en-PK')} ${totals.currency} submitted for ${purchaseRef}.`,
    data: { purchase: String(purchase._id), paymentRecord: String(record._id) },
    link: `/admin/billing`,
  });

  return record;
}

/**
 * Authorized Dealer or Admin verifies or rejects a pending PaymentRecord.
 */
async function verifyPaymentRecord({ paymentRecordId, decision, note = '', actor, actorRole = 'admin', ip = '' }) {
  const record = await PaymentRecord.findById(paymentRecordId);
  if (!record) throw ApiError.notFound('Payment record not found');
  if (record.verificationStatus !== 'pending_verification') {
    throw ApiError.badRequest('Only pending payment records can be verified or rejected');
  }
  if (!['verified', 'rejected'].includes(decision)) {
    throw ApiError.badRequest('Decision must be verified or rejected');
  }
  const cleanNote = String(note || '').trim();
  if (decision === 'rejected' && cleanNote.length < 3) {
    throw ApiError.badRequest('A rejection reason is required');
  }

  const from = record.verificationStatus;
  record.verificationStatus = decision;
  record.verifiedBy = actor;
  record.verifiedAt = new Date();
  if (decision === 'rejected') {
    record.rejectionReason = cleanNote;
  } else {
    const year = new Date().getFullYear();
    const shortId = String(record._id).slice(-8).toUpperCase();
    const prefix = record.paymentType === 'advance' ? 'RCP-ADV' : 'RCP-REM';
    record.receiptNumber = `${prefix}-${year}-${shortId}`;
    record.receiptIssuedAt = new Date();
  }

  record.history.push({
    at: new Date(),
    actor,
    actorRole,
    action: decision === 'verified' ? 'payment_verified' : 'payment_rejected',
    fromStatus: from,
    toStatus: decision,
    note: cleanNote,
  });
  await record.save();

  await audit({
    actor,
    action: `payment_record.${decision}`,
    targetType: 'PaymentRecord',
    targetId: String(record._id),
    metadata: { purchase: String(record.purchase), amount: record.amount, decision, note: cleanNote },
    ip,
  });

  await notify(record.buyer, {
    type: decision === 'verified' ? 'payment_verified' : 'payment_rejected',
    title: decision === 'verified' ? 'Payment verified & receipt issued' : 'Payment verification rejected',
    message:
      decision === 'verified'
        ? `Your payment of ${Number(record.amount).toLocaleString('en-PK')} ${record.currency} (${record.receiptNumber}) has been verified.`
        : `Your payment submission for ${record.purchaseReferenceId} was rejected: ${cleanNote}`,
    data: { purchase: String(record.purchase), paymentRecord: String(record._id) },
    link: `/app/billing`,
  });

  return record;
}

/**
 * Builds the scope filter for Purchase / PaymentRecord queries based on user role.
 */
function buildScopeFilter({ role, userId, dealerId }) {
  if (role === 'admin') return {};
  if (role === 'dealer') return { dealer: dealerId };
  return { buyer: userId };
}

/**
 * Real-time calculated Billing Dashboard summaries from actual database records.
 */
async function getBillingSummary({ role, userId, dealerId }) {
  const scope = buildScopeFilter({ role, userId, dealerId });
  const [purchases, advanceInvoices, paymentRecords] = await Promise.all([
    Purchase.find({ ...scope, status: { $ne: 'cancelled' } })
      .select('_id totalAmount unitPrice quotationSnapshot status delivery.status')
      .lean(),
    AdvanceInvoice.find(scope).select('purchase advanceAmount paymentStatus').lean(),
    PaymentRecord.find(scope).select('purchase paymentType amount verificationStatus').lean(),
  ]);

  const advByPurchase = new Map(advanceInvoices.map((a) => [String(a.purchase), a]));
  const paymentsByPurchase = new Map();
  for (const pr of paymentRecords) {
    const key = String(pr.purchase);
    if (!paymentsByPurchase.has(key)) paymentsByPurchase.set(key, []);
    paymentsByPurchase.get(key).push(pr);
  }

  let totalInvoiced = 0;
  let totalVerifiedReceived = 0;
  let totalAdvancePayments = 0;
  let totalRemainingPayments = 0;
  let totalOutstanding = 0;
  let completedTransactions = 0;

  for (const p of purchases) {
    const adv = advByPurchase.get(String(p._id));
    const verified = (paymentsByPurchase.get(String(p._id)) || []).filter(
      (pr) => pr.verificationStatus === 'verified'
    );
    const t = computePurchaseTotals(p, adv, verified);
    totalInvoiced += t.totalPayable;
    totalVerifiedReceived += t.totalVerifiedPaid;
    totalAdvancePayments += t.verifiedAdvance;
    totalRemainingPayments += t.verifiedRemaining;
    totalOutstanding += t.remainingBalance;
    if (t.remainingBalance === 0 && (p.delivery?.status === 'completed' || p.status === 'completed')) {
      completedTransactions += 1;
    }
  }

  const pendingAdvance = advanceInvoices.filter((a) => a.paymentStatus === 'verification_pending').length;
  const pendingRecords = paymentRecords.filter((pr) => pr.verificationStatus === 'pending_verification').length;

  return {
    totalInvoiced: round2(totalInvoiced),
    totalVerifiedReceived: round2(totalVerifiedReceived),
    totalOutstanding: round2(totalOutstanding),
    totalAdvancePayments: round2(totalAdvancePayments),
    totalRemainingPayments: round2(totalRemainingPayments),
    pendingVerifications: pendingAdvance + pendingRecords,
    completedTransactions,
    purchaseCount: purchases.length,
    currency: DEFAULT_CURRENCY,
  };
}

/**
 * Paginated individual buyer billing records connected to Purchase Reference IDs.
 */
async function getBillingRecords({ role, userId, dealerId, page = 1, limit = 10, search = '' }) {
  const scope = buildScopeFilter({ role, userId, dealerId });
  const filter = { ...scope };
  if (search && String(search).trim()) {
    const term = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(term, 'i');
    const [buyers, dealers] = await Promise.all([
      User.find({ name: rx }).distinct('_id'),
      Dealer.find({ businessName: rx }).distinct('_id'),
    ]);
    const or = [{ purchaseReferenceId: rx }, { buyer: { $in: buyers } }, { dealer: { $in: dealers } }];
    if (mongoose.Types.ObjectId.isValid(String(search).trim())) {
      or.push({ _id: String(search).trim() });
    }
    filter.$or = or;
  }

  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(50, Math.max(1, Number(limit) || 10));

  const [purchases, total] = await Promise.all([
    Purchase.find(filter)
      .populate('buyer', 'name email phone cnicNumber')
      .populate('dealer', 'businessName phone address')
      .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name' } })
      .populate('group', 'title')
      .populate('advanceInvoice')
      .populate('invoice')
      .sort({ createdAt: -1 })
      .skip((p - 1) * l)
      .limit(l)
      .lean(),
    Purchase.countDocuments(filter),
  ]);

  const purchaseIds = purchases.map((item) => item._id);
  const allPayments = await PaymentRecord.find({ purchase: { $in: purchaseIds } })
    .populate('verifiedBy', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  const paymentsByPurchase = new Map();
  for (const pay of allPayments) {
    const key = String(pay.purchase);
    if (!paymentsByPurchase.has(key)) paymentsByPurchase.set(key, []);
    paymentsByPurchase.get(key).push(pay);
  }

  const records = purchases.map((purchase) => {
    const payments = paymentsByPurchase.get(String(purchase._id)) || [];
    const verifiedPayments = payments.filter((pr) => pr.verificationStatus === 'verified');
    const totals = computePurchaseTotals(purchase, purchase.advanceInvoice, verifiedPayments);
    const purchaseRef =
      purchase.purchaseReferenceId ||
      `PUR-${new Date(purchase.createdAt).getFullYear()}-${String(purchase._id).slice(-8).toUpperCase()}`;

    return {
      purchaseId: purchase._id,
      purchaseReferenceId: purchaseRef,
      status: purchase.status,
      deliveryStatus: purchase.delivery?.status || 'not_started',
      createdAt: purchase.createdAt,
      buyer: purchase.buyer,
      dealer: purchase.dealer,
      vehicle: purchase.vehicle,
      group: purchase.group,
      advanceInvoice: purchase.advanceInvoice || null,
      dealerInvoice: purchase.invoice || null,
      ...totals,
      payments,
    };
  });

  return { records, meta: { page: p, limit: l, total, totalPages: Math.ceil(total / l) || 1 } };
}

async function getBillingRecordForPurchase(purchaseId) {
  const purchase = await Purchase.findById(purchaseId)
    .populate('buyer', 'name email phone cnicNumber')
    .populate('dealer', 'businessName phone address gstin')
    .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name' } })
    .populate('group', 'title')
    .populate('advanceInvoice')
    .populate('invoice')
    .lean();
  if (!purchase) return null;

  const payments = await PaymentRecord.find({ purchase: purchase._id })
    .populate('verifiedBy', 'name email')
    .sort({ createdAt: -1 })
    .lean();
  const verifiedPayments = payments.filter((pr) => pr.verificationStatus === 'verified');
  const totals = computePurchaseTotals(purchase, purchase.advanceInvoice, verifiedPayments);
  const purchaseRef =
    purchase.purchaseReferenceId ||
    `PUR-${new Date(purchase.createdAt).getFullYear()}-${String(purchase._id).slice(-8).toUpperCase()}`;

  return {
    purchaseId: purchase._id,
    purchaseReferenceId: purchaseRef,
    status: purchase.status,
    deliveryStatus: purchase.delivery?.status || 'not_started',
    createdAt: purchase.createdAt,
    buyer: purchase.buyer,
    dealer: purchase.dealer,
    vehicle: purchase.vehicle,
    group: purchase.group,
    advanceInvoice: purchase.advanceInvoice || null,
    dealerInvoice: purchase.invoice || null,
    ...totals,
    payments,
  };
}

/* ----------------------------- PDF Builders ----------------------------- */

const INK = [0.07, 0.1, 0.15];
const MUTED = [0.42, 0.46, 0.52];
const LINE = [0.86, 0.88, 0.91];
const GOLD = [0.78, 0.64, 0.29];
const RIGHT = PAGE.width - 40;

function buildPaymentReceiptPdf(record, purchase) {
  if (!record || record.verificationStatus !== 'verified') {
    throw ApiError.badRequest('A payment receipt is only available after the payment is verified');
  }
  const pdf = new PdfDocument();
  const currency = record.currency || DEFAULT_CURRENCY;
  const money = (v) => pdf.money(Number(v || 0), currency);
  const isAdvance = record.paymentType === 'advance';
  const title = isAdvance ? 'ADVANCE PAYMENT RECEIPT' : 'REMAINING PAYMENT RECEIPT';

  pdf.rect(0, 0, PAGE.width, 96, { fill: INK });
  pdf.rect(0, 96, PAGE.width, 3, { fill: GOLD });
  pdf.text(40, 36, 'WISHLIST', { font: 'F2', size: 20, color: [1, 1, 1] });
  pdf.text(40, 58, title, { font: 'F2', size: 10, color: GOLD });
  pdf.text(RIGHT, 34, record.receiptNumber || String(record._id).slice(-8).toUpperCase(), { font: 'F2', size: 12, color: [1, 1, 1], align: 'right' });
  pdf.text(RIGHT, 54, `Issued ${new Date(record.receiptIssuedAt || record.verifiedAt).toISOString().slice(0, 10)}`, { size: 9, color: [0.74, 0.78, 0.84], align: 'right' });
  pdf.text(RIGHT, 72, 'VERIFIED RECEIPT', { font: 'F2', size: 8.5, color: [0.4, 0.85, 0.55], align: 'right' });

  const buyerName = purchase?.buyer?.name || 'Buyer';
  const dealerName = purchase?.dealer?.businessName || 'Dealer';
  const vehicleLabel = [
    purchase?.vehicle?.manufacturer?.name,
    purchase?.vehicle?.model,
    purchase?.vehicle?.variant,
  ].filter(Boolean).join(' ') || 'Vehicle';

  pdf.text(40, 130, 'RECEIVED FROM', { font: 'F2', size: 9, color: MUTED });
  pdf.text(40, 148, buyerName, { font: 'F2', size: 12 });
  if (purchase?.buyer?.email) pdf.text(40, 164, purchase.buyer.email, { size: 9, color: MUTED });

  pdf.text(316, 130, 'RECEIVED BY (DEALERSHIP)', { font: 'F2', size: 9, color: MUTED });
  pdf.text(316, 148, dealerName, { font: 'F2', size: 12 });
  if (purchase?.dealer?.phone) pdf.text(316, 164, purchase.dealer.phone, { size: 9, color: MUTED });

  pdf.line(40, 194, RIGHT, 194, { color: LINE });

  const rows = [
    ['Purchase Reference ID', record.purchaseReferenceId],
    ['Vehicle', vehicleLabel],
    ['Payment Type', isAdvance ? 'Advance Payment' : 'Remaining Balance Payment'],
    ['Payment Method', String(record.paymentMethod || 'bank_transfer').replace(/_/g, ' ').toUpperCase()],
    ['Transaction Reference', record.transactionReference || '—'],
    ['Payment Date', new Date(record.paymentDate || record.createdAt).toISOString().slice(0, 10)],
    ['Verified Date', new Date(record.verifiedAt).toISOString().slice(0, 10)],
  ];
  rows.forEach(([l, v], i) => {
    const y = 220 + i * 20;
    pdf.text(40, y, l, { size: 9.5, color: MUTED });
    pdf.text(210, y, String(v || '—'), { size: 9.5 });
  });

  pdf.rect(40, 380, RIGHT - 40, 52, { fill: [0.95, 0.99, 0.96], stroke: [0.7, 0.88, 0.75] });
  pdf.text(52, 400, 'VERIFIED AMOUNT RECEIVED', { font: 'F2', size: 10, color: [0.1, 0.45, 0.25] });
  pdf.text(RIGHT - 12, 416, money(record.amount), { font: 'F2', size: 16, color: INK, align: 'right' });

  pdf.line(40, PAGE.height - 70, RIGHT, PAGE.height - 70, { color: LINE });
  pdf.text(40, PAGE.height - 50, 'This receipt confirms that the payment above has been verified and recorded in the Wishlist billing ledger.', { size: 8, color: MUTED });
  pdf.text(RIGHT, PAGE.height - 32, record.receiptNumber || '', { size: 8, color: MUTED, align: 'right' });

  return pdf.build();
}

function buildFinancialStatementPdf(record) {
  const pdf = new PdfDocument();
  const currency = record.currency || DEFAULT_CURRENCY;
  const money = (v) => pdf.money(Number(v || 0), currency);

  pdf.rect(0, 0, PAGE.width, 96, { fill: INK });
  pdf.rect(0, 96, PAGE.width, 3, { fill: GOLD });
  pdf.text(40, 36, 'WISHLIST', { font: 'F2', size: 20, color: [1, 1, 1] });
  pdf.text(40, 58, 'FINAL FINANCIAL STATEMENT', { font: 'F2', size: 10, color: GOLD });
  pdf.text(RIGHT, 34, record.purchaseReferenceId, { font: 'F2', size: 12, color: [1, 1, 1], align: 'right' });
  pdf.text(RIGHT, 54, `Generated ${new Date().toISOString().slice(0, 10)}`, { size: 9, color: [0.74, 0.78, 0.84], align: 'right' });

  pdf.text(40, 126, 'BUYER', { font: 'F2', size: 9, color: MUTED });
  pdf.text(40, 142, record.buyer?.name || 'Buyer', { font: 'F2', size: 11 });
  pdf.text(40, 158, record.buyer?.email || '', { size: 8.5, color: MUTED });

  pdf.text(316, 126, 'DEALER', { font: 'F2', size: 9, color: MUTED });
  pdf.text(316, 142, record.dealer?.businessName || 'Dealer', { font: 'F2', size: 11 });
  pdf.text(316, 158, record.dealer?.phone || '', { size: 8.5, color: MUTED });

  const vehicleName = [record.vehicle?.manufacturer?.name, record.vehicle?.model, record.vehicle?.variant].filter(Boolean).join(' ') || 'Vehicle';
  pdf.text(40, 186, `Vehicle: ${vehicleName}`, { font: 'F2', size: 9.5 });
  pdf.line(40, 200, RIGHT, 200, { color: LINE });

  pdf.text(40, 222, 'FINANCIAL SUMMARY', { font: 'F2', size: 10, color: INK });
  const summaryRows = [
    ['Original vehicle price', money(record.originalPrice)],
    ...(record.discountAmount > 0 ? [['Group-buying discount', `- ${money(record.discountAmount)}`]] : []),
    ['Agreed vehicle purchase price', money(record.agreedPrice)],
    ...(record.onRoadCharges > 0 ? [['On-Road Charges (dealer-stated)', money(record.onRoadCharges)]] : []),
    ...(record.taxes > 0 ? [['Applicable taxes', money(record.taxes)]] : []),
    ...(record.registrationCharges > 0 ? [['Registration charges', money(record.registrationCharges)]] : []),
    ...(record.insuranceCharges > 0 ? [['Insurance charges', money(record.insuranceCharges)]] : []),
    ...(record.deliveryCharges > 0 ? [['Delivery charges', money(record.deliveryCharges)]] : []),
    ...(record.otherMandatoryCharges > 0 ? [['Other additional charges', money(record.otherMandatoryCharges)]] : []),
    ['Total agreed payable', money(record.totalPayable)],
    ['Advance invoiced', money(record.advanceAmount)],
    ['Verified advance received', money(record.verifiedAdvance)],
    ['Verified remaining received', money(record.verifiedRemaining)],
    ['Total verified payments received', money(record.totalVerifiedPaid)],
  ];
  const totalIndex = summaryRows.findIndex(([label]) => label === 'Total agreed payable');
  const verifiedTotalIndex = summaryRows.length - 1;
  let y = 244;
  summaryRows.forEach(([l, v], idx) => {
    const bold = idx === totalIndex || idx === verifiedTotalIndex;
    pdf.text(40, y, l, { font: bold ? 'F2' : 'F1', size: 9.5 });
    pdf.text(RIGHT, y, v, { font: bold ? 'F2' : 'F1', size: 9.5, align: 'right' });
    y += 18;
  });

  pdf.rect(40, y + 6, RIGHT - 40, 34, { fill: [0.99, 0.975, 0.925], stroke: [0.9, 0.82, 0.62] });
  pdf.text(50, y + 27, 'OUTSTANDING BALANCE', { font: 'F2', size: 10, color: [0.35, 0.27, 0.1] });
  pdf.text(RIGHT - 10, y + 27, money(record.remainingBalance), { font: 'F2', size: 13, color: INK, align: 'right' });

  y += 62;
  pdf.text(40, y, 'VERIFIED PAYMENT HISTORY', { font: 'F2', size: 10, color: INK });
  y += 18;
  const verifiedList = (record.payments || []).filter((p) => p.verificationStatus === 'verified');
  if (!verifiedList.length) {
    pdf.text(40, y, 'No verified payments recorded yet.', { size: 9, color: MUTED });
  } else {
    verifiedList.slice(0, 10).forEach((p) => {
      const dateStr = new Date(p.verifiedAt || p.paymentDate).toISOString().slice(0, 10);
      pdf.text(40, y, `${dateStr} · ${String(p.paymentType).toUpperCase()} · ${p.receiptNumber || p.transactionReference || 'Verified'}`, { size: 8.5 });
      pdf.text(RIGHT, y, money(p.amount), { font: 'F2', size: 8.5, align: 'right' });
      y += 16;
    });
  }

  pdf.text(40, PAGE.height - 30, 'Issued by Wishlist · Auditable Financial Statement', { size: 8, color: MUTED });
  return pdf.build();
}

module.exports = {
  computePurchaseTotals,
  recordAdvancePaymentVerified,
  submitRemainingPayment,
  verifyPaymentRecord,
  getBillingSummary,
  getBillingRecords,
  getBillingRecordForPurchase,
  buildPaymentReceiptPdf,
  buildFinancialStatementPdf,
};
