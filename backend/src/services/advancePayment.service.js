const AdvanceInvoice = require('../models/AdvanceInvoice');
const Dealer = require('../models/Dealer');
const User = require('../models/User');
const Group = require('../models/Group');
const Vehicle = require('../models/Vehicle');
const Purchase = require('../models/Purchase');
const { getSettings } = require('./settings.service');
const { notify } = require('./notification.service');
const { uploadBuffer } = require('../config/cloudinary');
const { audit } = require('../utils/audit');
const ApiError = require('../utils/ApiError');
const { round2, DEFAULT_CURRENCY } = require('../utils/money');
const { PdfDocument, PAGE } = require('../utils/pdf');

const FALLBACK_MAX_PERCENT = 10;
const FALLBACK_DEFAULT_PERCENT = 2;
const REQUIRED_BANK_FIELDS = ['bankName', 'accountHolderName', 'accountNumber'];

function hasValue(v) {
  return v !== undefined && v !== null && v !== '';
}

/** A usable percentage: finite, positive and within the platform cap. */
function safePercent(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= 100 ? round2(n) : fallback;
}

/**
 * Resolve admin configuration defensively. Missing/corrupt values fall back to
 * safe defaults; a corrupt `enabled` flag never enables the feature.
 */
async function getAdvanceConfig() {
  const settings = await getSettings();
  const maxPercent = safePercent(settings.advanceMaxPercent, FALLBACK_MAX_PERCENT);
  const defaultPercent = Math.min(safePercent(settings.advanceDefaultPercent, FALLBACK_DEFAULT_PERCENT), maxPercent);
  return {
    enabled: settings.advancePaymentEnabled === true || settings.advancePaymentEnabled === 'true',
    defaultPercent,
    maxPercent,
  };
}

function validatePercent(value, maxPercent) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw ApiError.badRequest('Advance percentage must be greater than 0');
  if (n > maxPercent) throw ApiError.badRequest(`Advance percentage cannot exceed the admin limit of ${maxPercent}%`);
  return round2(n);
}

/** null/omitted means "use platform default"; an out-of-range stored value blocks generation. */
function effectivePercent(dealer, config) {
  const configured = dealer?.advancePayment?.percent;
  if (configured === null || configured === undefined || configured === '') return config.defaultPercent;
  const n = Number(configured);
  if (!Number.isFinite(n) || n <= 0 || n > config.maxPercent) return null;
  return round2(n);
}

function hasCompleteBank(bank = {}) {
  return REQUIRED_BANK_FIELDS.every((field) => String(bank?.[field] ?? '').trim().length > 0);
}

function publicDealerConfig(dealer, config) {
  const bank = dealer?.advancePayment?.bank || {};
  const percent = effectivePercent(dealer, config);
  const enabled = Boolean(dealer?.advancePayment?.enabled);
  return {
    enabled,
    percent: dealer?.advancePayment?.percent ?? null,
    effectivePercent: percent,
    bankComplete: hasCompleteBank(bank),
    bank: {
      bankName: bank.bankName || '',
      accountHolderName: bank.accountHolderName || '',
      accountNumber: bank.accountNumber || '',
      iban: bank.iban || '',
      paymentInstructions: bank.paymentInstructions || '',
    },
    admin: {
      featureEnabled: config.enabled,
      defaultPercent: config.defaultPercent,
      maxPercent: config.maxPercent,
    },
    canGenerate: config.enabled && enabled && percent !== null && hasCompleteBank(bank),
  };
}

async function getDealerConfig(dealerId) {
  const [dealer, config] = await Promise.all([
    Dealer.findById(dealerId).lean(),
    getAdvanceConfig(),
  ]);
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  return publicDealerConfig(dealer, config);
}

/** Dealer-controlled settings. Admin limits are always enforced server-side. */
async function updateDealerConfig(dealer, body = {}) {
  const config = await getAdvanceConfig();
  const current = dealer.advancePayment || {};
  const enabled = body.enabled === undefined ? Boolean(current.enabled) : body.enabled === true || body.enabled === 'true';

  let percent = current.percent ?? null;
  if (body.percent !== undefined) {
    if (body.percent === null || body.percent === '') percent = null;
    else percent = validatePercent(body.percent, config.maxPercent);
  } else if (percent !== null) {
    // An admin may have lowered the cap since the dealer last saved.
    percent = validatePercent(percent, config.maxPercent);
  }

  const bank = { ...(current.bank?.toObject ? current.bank.toObject() : current.bank || {}) };
  for (const field of ['bankName', 'accountHolderName', 'accountNumber', 'iban', 'paymentInstructions']) {
    if (body[field] !== undefined) bank[field] = String(body[field] ?? '').trim();
  }
  if (enabled && !hasCompleteBank(bank)) {
    throw ApiError.badRequest('Bank name, account holder name and account number are required to enable advance payments');
  }

  dealer.advancePayment = {
    enabled,
    percent,
    bank: {
      bankName: bank.bankName || '',
      accountHolderName: bank.accountHolderName || '',
      accountNumber: bank.accountNumber || '',
      iban: bank.iban || '',
      paymentInstructions: bank.paymentInstructions || '',
    },
    updatedAt: new Date(),
  };
  await dealer.save();
  await audit({
    actor: dealer.user,
    action: 'dealer.advance_settings_update',
    targetType: 'Dealer',
    targetId: String(dealer._id),
    metadata: { enabled, percent, bankComplete: hasCompleteBank(bank) },
  });
  return publicDealerConfig(dealer, config);
}

/**
 * Validate an admin settings write before it is persisted. Cross-field rules
 * are checked against the merged (current + incoming) configuration so a
 * partial update can never leave an invalid combination behind.
 */
async function assertValidAdminSettings(entries = []) {
  const keys = new Set(entries.map((e) => e.key));
  if (!['advancePaymentEnabled', 'advanceDefaultPercent', 'advanceMaxPercent'].some((k) => keys.has(k))) return;

  const merged = await getSettings();
  for (const { key, value } of entries) merged[key] = value;

  let maxPercent;
  if (keys.has('advanceMaxPercent')) {
    const n = Number(merged.advanceMaxPercent);
    if (!Number.isFinite(n) || n <= 0 || n > 100) {
      throw ApiError.badRequest('Maximum advance percentage must be greater than 0 and at most 100');
    }
    maxPercent = round2(n);
  } else {
    maxPercent = safePercent(merged.advanceMaxPercent, FALLBACK_MAX_PERCENT);
  }

  if (typeof merged.advancePaymentEnabled !== 'boolean') {
    throw ApiError.badRequest('Advance payment feature flag must be true or false');
  }

  // Validate the resulting combination, even when only one of the two
  // percentage keys was supplied in this write.
  if (keys.has('advanceDefaultPercent') || keys.has('advanceMaxPercent')) {
    const n = Number(merged.advanceDefaultPercent);
    if (!Number.isFinite(n) || n <= 0) throw ApiError.badRequest('Default advance percentage must be greater than 0');
    if (n > maxPercent) throw ApiError.badRequest(`Default advance percentage cannot exceed the maximum (${maxPercent}%)`);
  }
}

async function dealerUser(dealerId) {
  const dealer = await Dealer.findById(dealerId).populate('user', '_id name email').lean();
  return dealer?.user || null;
}

/**
 * The original vehicle price is the price snapshotted from the selected
 * quotation at purchase initiation — never a number supplied by a client.
 */
function originalVehiclePrice(purchase) {
  const snap = purchase.quotationSnapshot || {};
  const price = Number(hasValue(snap.finalPrice) ? snap.finalPrice : hasValue(purchase.agreedTerms?.totalAmount) ? purchase.agreedTerms.totalAmount : purchase.unitPrice);
  if (!Number.isFinite(price) || price <= 0) {
    throw ApiError.badRequest('This purchase has no authoritative vehicle price for an advance invoice');
  }
  if ((snap.currency || purchase.agreedTerms?.currency || DEFAULT_CURRENCY) !== DEFAULT_CURRENCY) {
    throw ApiError.badRequest('Advance invoices can only be issued for PKR purchases');
  }
  return round2(price);
}

async function buildSnapshots(purchase, dealer) {
  const [buyer, group] = await Promise.all([
    User.findById(purchase.buyer).select('name email').lean(),
    Group.findById(purchase.group).select('title vehicle').lean(),
  ]);
  const vehicle = await Vehicle.findById(purchase.vehicle || group?.vehicle)
    .populate({ path: 'manufacturer', select: 'name' })
    .lean();
  const dealerUserDoc = await User.findById(dealer.user).select('email').lean();
  const address = dealer.address
    ? [dealer.address.line1, dealer.address.line2, dealer.address.city, dealer.address.state, dealer.address.pincode].filter(Boolean).join(', ')
    : '';
  const vehicleDetails = [
    vehicle?.bodyType,
    vehicle?.fuelType,
    vehicle?.transmission,
    vehicle?.exShowroomPrice ? `Ex-showroom ${round2(vehicle.exShowroomPrice).toLocaleString('en-PK')} PKR` : '',
  ].filter(Boolean).join(' · ');

  return {
    dealer: {
      businessName: dealer.businessName || 'Dealer',
      businessType: dealer.businessType || '',
      gstin: dealer.gstin || '',
      phone: dealer.phone || '',
      email: dealerUserDoc?.email || '',
      address,
      bank: { ...(dealer.advancePayment?.bank || {}) },
    },
    buyer: { name: buyer?.name || 'Buyer', email: buyer?.email || '' },
    group: { title: group?.title || '' },
    vehicle: {
      manufacturer: vehicle?.manufacturer?.name || (typeof vehicle?.manufacturer === 'string' ? vehicle.manufacturer : '') || '',
      model: vehicle?.model || '',
      variant: vehicle?.variant || '',
      year: vehicle?.year || null,
      details: vehicleDetails,
    },
  };
}

async function createNumberedInvoice(payload) {
  const year = new Date().getFullYear();
  const shortRef = String(payload.purchase).slice(-8).toUpperCase();
  const make = (number) => AdvanceInvoice.create([{ ...payload, invoiceNumber: number }]).then((rows) => rows[0]);
  try {
    return await make(`AP-${year}-${shortRef}`);
  } catch (err) {
    if (err.code === 11000) {
      // Either a concurrent request created the purchase's invoice, or the
      // short reference collided. Never allow two invoices for one purchase.
      const found = await AdvanceInvoice.findOne({ purchase: payload.purchase }).lean();
      if (found) throw ApiError.conflict('An advance invoice has already been generated for this purchase');
      return make(`AP-${year}-${String(payload.purchase).toUpperCase()}`);
    }
    throw err;
  }
}

/** Dealer raises one advance invoice for one buyer's purchase. */
async function generateInvoice({ purchase, actor, ip = '' }) {
  if (!['pending_dealer_confirmation', 'confirmed'].includes(purchase.status)) {
    throw ApiError.badRequest('An advance invoice can only be generated for a pending or confirmed purchase');
  }
  const config = await getAdvanceConfig();
  if (!config.enabled) throw ApiError.forbidden('Advance payments are currently disabled by the administrator');

  const dealer = await Dealer.findById(purchase.dealer).lean();
  if (!dealer) throw ApiError.notFound('Dealer profile not found');
  if (!dealer.advancePayment?.enabled) throw ApiError.badRequest('Enable advance payments in your dealer settings first');

  const percent = effectivePercent(dealer, config);
  if (percent === null) throw ApiError.badRequest('Your configured advance percentage is invalid or exceeds the admin limit');
  if (!hasCompleteBank(dealer.advancePayment?.bank)) {
    throw ApiError.badRequest('Complete your bank details in dealer settings before generating an invoice');
  }
  if (await AdvanceInvoice.exists({ purchase: purchase._id })) {
    throw ApiError.conflict('An advance invoice has already been generated for this purchase');
  }

  const originalPrice = originalVehiclePrice(purchase);
  const advanceAmount = round2((originalPrice * percent) / 100);
  const snapshots = await buildSnapshots(purchase, dealer);
  const vehicle = [snapshots.vehicle.manufacturer, snapshots.vehicle.model, snapshots.vehicle.variant].filter(Boolean).join(' ') || 'Vehicle purchase';

  const invoice = await createNumberedInvoice({
    purchase: purchase._id,
    group: purchase.group,
    offer: purchase.offer,
    dealer: purchase.dealer,
    buyer: purchase.buyer,
    vehicle: purchase.vehicle,
    generatedBy: actor,
    snapshots,
    currency: DEFAULT_CURRENCY,
    originalPrice,
    advancePercent: percent,
    advanceAmount,
    remainingBalance: round2(originalPrice - advanceAmount),
    issuedAt: new Date(),
    paymentStatus: 'awaiting_payment',
    history: [{
      at: new Date(),
      actor,
      actorRole: 'dealer',
      action: 'invoice_generated',
      fromStatus: null,
      toStatus: 'awaiting_payment',
      note: `${percent}% of ${originalPrice} PKR`,
    }],
  });

  await Purchase.updateOne({ _id: purchase._id }, { $set: { advanceInvoice: invoice._id } });
  await audit({
    actor,
    action: 'advance_invoice.generated',
    targetType: 'AdvanceInvoice',
    targetId: String(invoice._id),
    metadata: { purchase: String(purchase._id), advanceAmount, percent },
    ip,
  });

  await notify(purchase.buyer, {
    type: 'advance_invoice_generated',
    title: 'Advance payment invoice issued',
    message: `Your dealer issued an advance payment invoice of ${advanceAmount.toLocaleString('en-PK')} PKR for "${snapshots.group.title || 'your purchase'}".`,
    data: { purchase: String(purchase._id), invoice: String(invoice._id), advanceInvoice: String(invoice._id) },
    link: `/purchases/${purchase._id}`,
    email: true,
    dedupeKey: `advance-invoice-generated:${invoice._id}`,
  });

  return invoice;
}

/** Returns the live document so evidence/verification writes can be saved. */
async function getForPurchase(purchaseId) {
  return AdvanceInvoice.findOne({ purchase: purchaseId });
}

/** Buyer submits transfer evidence; previous documents are superseded, never deleted. */
async function submitEvidence(invoice, file, meta = {}, actor = null) {
  if (!file) throw ApiError.badRequest('Please choose a file to upload');
  if (!['awaiting_payment', 'rejected'].includes(invoice.paymentStatus)) {
    throw ApiError.badRequest('Payment evidence cannot be submitted in the current status');
  }
  const result = await uploadBuffer(file.buffer, {
    folder: 'advance-payment-evidence',
    resourceType: 'auto',
    originalName: file.originalname,
  });
  for (const item of invoice.evidence) {
    if (item.status === 'active') item.status = 'superseded';
  }
  const from = invoice.paymentStatus;
  invoice.evidence.push({
    url: result.secure_url || result.url,
    publicId: result.public_id || '',
    resourceType: result.resource_type || 'image',
    originalName: file.originalname || 'Payment evidence',
    note: String(meta.note || '').slice(0, 500),
    uploadedBy: actor || undefined,
    uploadedAt: new Date(),
    status: 'active',
  });
  if (from === 'rejected') invoice.verification.resubmissionCount = (invoice.verification.resubmissionCount || 0) + 1;
  invoice.paymentStatus = 'verification_pending';
  invoice.history.push({
    at: new Date(),
    actor,
    actorRole: 'buyer',
    action: 'payment_evidence_submitted',
    fromStatus: from,
    toStatus: 'verification_pending',
    note: file.originalname || '',
  });
  await invoice.save();

  const recipient = await dealerUser(invoice.dealer);
  if (recipient) {
    await notify(recipient._id, {
      type: 'advance_payment_submitted',
      title: 'Advance payment evidence submitted',
      message: `A buyer submitted transfer evidence for advance invoice ${invoice.invoiceNumber}. Please review it.`,
      data: { purchase: String(invoice.purchase), invoice: String(invoice._id) },
      link: `/dealer/purchases?purchase=${invoice.purchase}`,
      dedupeKey: `advance-evidence:${invoice._id}:${invoice.evidence.length}`,
    });
  }
  await audit({
    actor,
    action: 'advance_invoice.evidence_submitted',
    targetType: 'AdvanceInvoice',
    targetId: String(invoice._id),
    metadata: { evidenceCount: invoice.evidence.length },
  });
  return invoice;
}

/** Dealer verifies or rejects based on submitted evidence. Never touches the purchase. */
async function decideVerification(invoice, { decision, note = '' }, actor, ip = '') {
  if (invoice.paymentStatus !== 'verification_pending') {
    throw ApiError.badRequest('Only evidence awaiting verification can be reviewed');
  }
  if (!invoice.evidence.some((e) => e.status === 'active')) {
    throw ApiError.badRequest('There is no active payment evidence to review');
  }
  if (!['verified', 'rejected'].includes(decision)) throw ApiError.badRequest('Unsupported verification decision');
  const reason = String(note || '').trim();
  if (decision === 'rejected' && reason.length < 3) throw ApiError.badRequest('A rejection reason is required');

  const from = invoice.paymentStatus;
  invoice.paymentStatus = decision;
  invoice.verification.reviewer = actor;
  invoice.verification.decidedAt = new Date();
  invoice.verification.decision = decision;
  invoice.verification.note = reason.slice(0, 1000);
  invoice.history.push({
    at: new Date(),
    actor,
    actorRole: 'dealer',
    action: decision === 'verified' ? 'advance_payment_verified' : 'advance_evidence_rejected',
    fromStatus: from,
    toStatus: decision,
    note: reason,
  });
  await invoice.save();
  await audit({
    actor,
    action: `advance_invoice.${decision}`,
    targetType: 'AdvanceInvoice',
    targetId: String(invoice._id),
    metadata: { purchase: String(invoice.purchase), note: reason },
    ip,
  });

  await notify(invoice.buyer, {
    type: decision === 'verified' ? 'advance_payment_verified' : 'advance_payment_rejected',
    title: decision === 'verified' ? 'Advance payment verified' : 'Advance payment evidence rejected',
    message: decision === 'verified'
      ? `Your advance payment for invoice ${invoice.invoiceNumber} was verified by the dealer.`
      : `Your evidence for invoice ${invoice.invoiceNumber} was rejected. Reason: ${reason}. You may submit corrected evidence.`,
    data: { purchase: String(invoice.purchase), invoice: String(invoice._id) },
    link: `/purchases/${invoice.purchase}`,
    email: true,
    dedupeKey: `advance-decision:${invoice._id}:${invoice.verification.resubmissionCount}:${decision}`,
  });

  if (decision === 'verified') {
    const purchase = await Purchase.findById(invoice.purchase);
    if (purchase) {
      const { recordAdvancePaymentVerified } = require('./billingLedger.service');
      const { generateAgreementForPurchase } = require('./agreement.service');
      await recordAdvancePaymentVerified({ purchase, invoice, actor });
      await generateAgreementForPurchase({
        purchase,
        actor,
        reason: 'Advance payment verified',
        isRevision: false,
        ip,
      });
    }
  }

  return invoice;
}

/* ----------------------------- PDF output ----------------------------- */

const INK = [0.07, 0.10, 0.15];
const MUTED = [0.42, 0.46, 0.52];
const LINE = [0.86, 0.88, 0.91];
const GOLD = [0.78, 0.64, 0.29];
const RIGHT = PAGE.width - 40;

function wrapText(value, maxChars, maxLines = 2) {
  const words = String(value || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, Math.max(0, maxChars - 3))}...`;
    return kept;
  }
  return lines;
}

/** Professional A4 advance invoice built only from the stored snapshot. */
function buildAdvanceInvoicePdf(invoice) {
  const pdf = new PdfDocument();
  const s = invoice.snapshots || {};
  const bank = s.dealer?.bank || {};
  const currency = invoice.currency || DEFAULT_CURRENCY;
  const money = (v) => pdf.money(v, currency);
  const status = String(invoice.paymentStatus || '').replace(/_/g, ' ').toUpperCase();

  // Masthead
  pdf.rect(0, 0, PAGE.width, 104, { fill: INK });
  pdf.rect(0, 104, PAGE.width, 3, { fill: GOLD });
  pdf.text(40, 38, 'WISHLIST', { font: 'F2', size: 21, color: [1, 1, 1] });
  pdf.text(40, 62, 'ADVANCE PAYMENT INVOICE', { size: 9, color: [0.74, 0.78, 0.84] });
  pdf.text(RIGHT, 34, String(invoice.invoiceNumber), { font: 'F2', size: 13, color: [1, 1, 1], align: 'right' });
  pdf.text(RIGHT, 54, `Issued ${new Date(invoice.issuedAt || invoice.createdAt).toISOString().slice(0, 10)}`, { size: 9, color: [0.74, 0.78, 0.84], align: 'right' });
  pdf.text(RIGHT, 74, status, { font: 'F2', size: 9, color: GOLD, align: 'right' });

  // Parties
  pdf.text(40, 136, 'ISSUED BY / PAY TO', { font: 'F2', size: 9, color: MUTED });
  pdf.text(40, 154, s.dealer?.businessName || 'Dealer', { font: 'F2', size: 12 });
  let y = 172;
  for (const line of [s.dealer?.gstin ? `GSTIN: ${s.dealer.gstin}` : '', s.dealer?.phone || '', s.dealer?.email || ''].filter(Boolean).slice(0, 3)) {
    pdf.text(40, y, line, { size: 9, color: MUTED });
    y += 14;
  }
  wrapText(s.dealer?.address, 42, 2).forEach((line, i) => pdf.text(40, y + i * 13, line, { size: 9, color: MUTED }));

  pdf.text(316, 136, 'BILL TO', { font: 'F2', size: 9, color: MUTED });
  pdf.text(316, 154, s.buyer?.name || 'Buyer', { font: 'F2', size: 12 });
  pdf.text(316, 172, s.buyer?.email || '', { size: 9, color: MUTED });
  if (s.group?.title) wrapText(`Group: ${s.group.title}`, 40, 2).forEach((line, i) => pdf.text(316, 190 + i * 13, line, { size: 9, color: MUTED }));

  pdf.line(40, 232, RIGHT, 232, { color: LINE });

  // Document metadata
  const meta = [
    ['Purchase reference', String(invoice.purchase || '').slice(-10).toUpperCase()],
    ['Group reference', String(invoice.group || '').slice(-10).toUpperCase()],
    ['Vehicle', [s.vehicle?.manufacturer, s.vehicle?.model, s.vehicle?.variant].filter(Boolean).join(' ') || 'Vehicle'],
    ['Currency', currency],
  ];
  meta.forEach(([label, value], i) => {
    const row = 254 + i * 18;
    pdf.text(40, row, label, { size: 9, color: MUTED });
    pdf.text(190, row, wrapText(value, 58, 1)[0] || '—', { size: 9 });
  });

  // Financial summary
  pdf.text(40, 338, 'PAYMENT SUMMARY', { font: 'F2', size: 10, color: INK });
  pdf.rect(40, 348, RIGHT - 40, 26, { fill: [0.96, 0.97, 0.98] });
  pdf.text(48, 365, 'DESCRIPTION', { font: 'F2', size: 9, color: MUTED });
  pdf.text(RIGHT - 8, 365, 'AMOUNT', { font: 'F2', size: 9, color: MUTED, align: 'right' });

  pdf.text(48, 392, 'Original vehicle price', { size: 10 });
  pdf.text(RIGHT - 8, 392, money(invoice.originalPrice), { size: 10, align: 'right' });
  pdf.text(48, 412, 'Advance percentage applied', { size: 10 });
  pdf.text(RIGHT - 8, 412, `${Number(invoice.advancePercent)}%`, { size: 10, align: 'right' });

  pdf.rect(40, 428, RIGHT - 40, 44, { fill: [0.99, 0.975, 0.925], stroke: [0.9, 0.82, 0.62] });
  pdf.text(48, 446, 'ADVANCE PAYMENT DUE', { font: 'F2', size: 10, color: [0.35, 0.27, 0.10] });
  pdf.text(RIGHT - 8, 463, money(invoice.advanceAmount), { font: 'F2', size: 15, color: INK, align: 'right' });

  pdf.text(48, 496, 'Remaining vehicle balance', { size: 10 });
  pdf.text(RIGHT - 8, 496, money(invoice.remainingBalance), { size: 10, align: 'right' });
  pdf.line(40, 508, RIGHT, 508, { color: LINE });

  // Bank transfer details
  pdf.rect(40, 528, RIGHT - 40, 172, { fill: [0.985, 0.988, 0.992], stroke: LINE });
  pdf.text(52, 550, 'BANK TRANSFER DETAILS', { font: 'F2', size: 10, color: INK });
  pdf.line(52, 558, RIGHT - 12, 558, { color: LINE });
  const fields = [
    ['Bank name', bank.bankName],
    ['Account holder', bank.accountHolderName],
    ['Account number', bank.accountNumber],
    ['IBAN', bank.iban],
  ];
  fields.forEach(([label, value], i) => {
    const row = 576 + i * 20;
    pdf.text(52, row, label, { size: 8, color: MUTED });
    pdf.text(190, row, String(value || '—'), { font: 'F2', size: 9 });
  });
  if (bank.paymentInstructions) {
    pdf.text(52, 660, 'Payment instructions', { size: 8, color: MUTED });
    wrapText(bank.paymentInstructions, 78, 3).forEach((line, i) => pdf.text(190, 660 + i * 13, line, { size: 9 }));
  }

  // Footer
  pdf.line(40, 736, RIGHT, 736, { color: LINE });
  pdf.text(40, 756, 'Please transfer the advance amount using the bank details above and quote the invoice number as reference.', { size: 8, color: MUTED });
  pdf.text(40, 772, 'This is a snapshot document: amounts and bank details are fixed at the time of issue.', { size: 8, color: MUTED });
  pdf.text(40, PAGE.height - 26, 'Issued by Wishlist · Group-buying automotive marketplace', { size: 8, color: MUTED });
  pdf.text(RIGHT, PAGE.height - 26, String(invoice.invoiceNumber), { size: 8, color: MUTED, align: 'right' });

  return pdf.build();
}

module.exports = {
  getAdvanceConfig,
  validatePercent,
  effectivePercent,
  hasCompleteBank,
  getDealerConfig,
  updateDealerConfig,
  assertValidAdminSettings,
  generateInvoice,
  getForPurchase,
  submitEvidence,
  decideVerification,
  buildAdvanceInvoicePdf,
};
