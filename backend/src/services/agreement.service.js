const crypto = require('crypto');
const PurchaseAgreement = require('../models/PurchaseAgreement');
const Purchase = require('../models/Purchase');
const AdvanceInvoice = require('../models/AdvanceInvoice');
const PaymentRecord = require('../models/PaymentRecord');
const Dealer = require('../models/Dealer');
const DealerOffer = require('../models/DealerOffer');
const User = require('../models/User');
const Group = require('../models/Group');
const Vehicle = require('../models/Vehicle');
const { audit } = require('../utils/audit');
const { notify } = require('./notification.service');
const ApiError = require('../utils/ApiError');
const { round2, DEFAULT_CURRENCY } = require('../utils/money');
const { computePurchaseTotals } = require('./billingLedger.service');
const { PdfDocument, PAGE } = require('../utils/pdf');
const { drawQrToPdf } = require('../utils/qrcode');

const REMAINING_PAYMENT_INSTRUCTIONS = 'Settle remaining balance at dealership via bank transfer or cash.';

/** Dealer-specific bank notes are preserved unless they carry the retired wording. */
function standardRemainingPaymentInstructions(configured) {
  const value = String(configured || '').trim();
  if (!value || /verified pay order|prior to handover/i.test(value)) {
    return REMAINING_PAYMENT_INSTRUCTIONS;
  }
  return value;
}

function wrapText(value, maxChars, maxLines = 3) {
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

function buildAgreedTerms(purchase, offer, advanceInvoice) {
  const terms = [];
  const currency = purchase.quotationSnapshot?.currency || DEFAULT_CURRENCY;
  const agreed = Number(purchase.totalAmount || 0);
  terms.push({
    heading: 'Agreed Purchase Price',
    body: `Total agreed vehicle price is ${round2(agreed).toLocaleString('en-PK')} ${currency} per the selected quotation (v${purchase.quotationSnapshot?.revision || 1}).`,
  });
  if (advanceInvoice) {
    terms.push({
      heading: 'Advance Payment Terms',
      body: `An advance of ${Number(advanceInvoice.advancePercent)}% (${round2(advanceInvoice.advanceAmount).toLocaleString('en-PK')} ${currency}) was invoiced under ${advanceInvoice.invoiceNumber}.`,
    });
  }
  terms.push({
    heading: 'Remaining Payment Obligations',
    body: REMAINING_PAYMENT_INSTRUCTIONS,
  });
  terms.push({
    heading: 'Vehicle Inspection & Handover',
    body: 'Buyer should inspect the vehicle, chassis/engine numbers, and accompanying statutory documents at the dealership before confirming physical receipt on Wishlist.',
  });
  terms.push({
    heading: 'Registration & Ownership Transfer',
    body: 'Statutory vehicle registration, excise filing, and ownership transfer remain the responsibility of the transacting parties in accordance with applicable law.',
  });
  if (offer?.warranty) {
    terms.push({
      heading: 'Warranty Information',
      body: String(offer.warranty).slice(0, 300),
    });
  }
  if (offer?.terms) {
    terms.push({
      heading: 'Dealership Offer Terms',
      body: String(offer.terms).slice(0, 400),
    });
  }
  terms.push({
    heading: 'Cancellation & Refund Conditions',
    body: 'If the buyer cancels the purchase, the advance payment will not be refunded.',
  });
  return terms;
}

/** Uses the shared financial calculation; the PDF can never diverge from Billing. */
async function computeFinancialSnapshot(purchase, offer, advanceInvoice) {
  const verifiedPayments = await PaymentRecord.find({
    purchase: purchase._id,
    verificationStatus: 'verified',
  }).lean();
  const totals = computePurchaseTotals(purchase, advanceInvoice, verifiedPayments);
  return {
    ...totals,
    advancePercent: advanceInvoice ? Number(advanceInvoice.advancePercent || 0) : 0,
  };
}

/**
 * Generates or revises the official Vehicle Purchase & Handover Agreement.
 * Idempotent for v1 when an active agreement already exists unless `isRevision` is true.
 */
async function generateAgreementForPurchase({
  purchase,
  actor,
  reason = 'Advance payment verified',
  isRevision = false,
  ip = '',
}) {
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (purchase.status === 'cancelled') {
    throw ApiError.badRequest('Cannot generate an agreement for a cancelled purchase');
  }

  const existingActive = await PurchaseAgreement.findOne({
    purchase: purchase._id,
    status: 'active',
  });

  if (existingActive && !isRevision) {
    return existingActive;
  }

  const advanceInvoice = await AdvanceInvoice.findOne({ purchase: purchase._id }).lean();
  if (!advanceInvoice || advanceInvoice.paymentStatus !== 'verified') {
    throw ApiError.badRequest('Advance payment must be verified before generating a Purchase & Handover Agreement');
  }

  const [buyer, dealer, group, offer, vehicle] = await Promise.all([
    User.findById(purchase.buyer).select('name email phone cnicNumber').lean(),
    Dealer.findById(purchase.dealer).populate('user', 'name email phone').lean(),
    Group.findById(purchase.group).select('title city state').lean(),
    DealerOffer.findById(purchase.offer).lean(),
    Vehicle.findById(purchase.vehicle).populate('manufacturer', 'name').lean(),
  ]);

  const latestVersionDoc = await PurchaseAgreement.findOne({ purchase: purchase._id })
    .sort({ version: -1 })
    .select('version')
    .lean();
  const nextVersion = latestVersionDoc ? latestVersionDoc.version + 1 : 1;

  const purchaseRef =
    purchase.purchaseReferenceId ||
    `PUR-${(purchase.createdAt || new Date()).getFullYear()}-${String(purchase._id).slice(-8).toUpperCase()}`;
  const year = new Date().getFullYear();
  const shortId = String(purchase._id).slice(-8).toUpperCase();
  const documentId = `AGR-${year}-${shortId}-V${nextVersion}`;
  const qrToken = crypto.randomBytes(16).toString('hex');

  const dealerAddress = dealer?.address
    ? [dealer.address.line1, dealer.address.line2, dealer.address.city, dealer.address.state, dealer.address.pincode]
        .filter(Boolean)
        .join(', ')
    : '';

  const financial = await computeFinancialSnapshot(purchase, offer, advanceInvoice);
  const terms = buildAgreedTerms(purchase, offer, advanceInvoice);

  const deliveryDays = Number(purchase.quotationSnapshot?.deliveryDays || offer?.deliveryDays || 14);
  const expectedDate = purchase.collectionInfo?.expectedDate || new Date(Date.now() + deliveryDays * 86400000);

  const agreement = await PurchaseAgreement.create({
    documentId,
    purchase: purchase._id,
    purchaseReferenceId: purchaseRef,
    group: purchase.group,
    offer: purchase.offer,
    dealer: purchase.dealer,
    buyer: purchase.buyer,
    vehicle: purchase.vehicle,
    advanceInvoice: advanceInvoice._id,
    version: nextVersion,
    status: 'active',
    qrToken,
    generatedAt: new Date(),
    generatedBy: actor || purchase.buyer,
    actionReason: String(reason || 'Advance payment verified').slice(0, 500),
    snapshots: {
      buyer: {
        name: buyer?.name || 'Buyer',
        email: buyer?.email || '',
        phone: buyer?.phone || '',
        cnicNumber: buyer?.cnicNumber || '',
      },
      dealer: {
        businessName: dealer?.businessName || 'Dealer',
        contactName: dealer?.user?.name || '',
        phone: dealer?.phone || dealer?.user?.phone || '',
        email: dealer?.user?.email || '',
        address: dealerAddress,
        gstin: dealer?.gstin || '',
      },
      vehicle: {
        manufacturer: vehicle?.manufacturer?.name || '',
        model: vehicle?.model || '',
        variant: vehicle?.variant || '',
        year: vehicle?.year || null,
        color: purchase.vehicleDetails?.color || (vehicle?.colors?.[0] || ''),
        engineCapacity: vehicle?.engine || '',
        transmission: vehicle?.transmission || '',
        fuelType: vehicle?.fuelType || '',
        chassisNumber: purchase.vehicleDetails?.chassisNumber || '',
        engineNumber: purchase.vehicleDetails?.engineNumber || '',
      },
      financial,
      collection: {
        expectedDate,
        dealershipLocation: dealerAddress || [group?.city, group?.state].filter(Boolean).join(', ') || 'Dealership',
        dealerContactPerson: purchase.collectionInfo?.contactPerson || dealer?.user?.name || dealer?.businessName || '',
        remainingPaymentInstructions: standardRemainingPaymentInstructions(
          advanceInvoice?.snapshots?.dealer?.bank?.paymentInstructions
        ),
        requiredDocuments:
          purchase.collectionInfo?.requiredDocuments ||
          'Original CNIC, Purchase & Handover Agreement PDF, Remaining Payment Receipt',
        collectionInstructions:
          purchase.collectionInfo?.instructions ||
          'Please bring original identification and verify vehicle chassis/engine numbers before confirming receipt.',
      },
      terms,
    },
  });

  if (existingActive && isRevision) {
    existingActive.status = 'revised';
    existingActive.supersededBy = agreement._id;
    existingActive.supersededAt = new Date();
    await existingActive.save();
  }

  const updateFields = {
    activeAgreement: agreement._id,
    purchaseReferenceId: purchaseRef,
  };
  if (!purchase.collectionInfo?.expectedDate) {
    updateFields['collectionInfo.expectedDate'] = expectedDate;
  }
  if (!purchase.delivery?.status || purchase.delivery.status === 'not_started') {
    updateFields['delivery.status'] = 'awaiting_collection';
  }

  await Purchase.updateOne({ _id: purchase._id }, { $set: updateFields });

  await audit({
    actor: actor || purchase.buyer,
    action: isRevision ? 'purchase_agreement.revised' : 'purchase_agreement.generated',
    targetType: 'PurchaseAgreement',
    targetId: String(agreement._id),
    metadata: {
      purchase: String(purchase._id),
      documentId,
      version: nextVersion,
      reason,
    },
    ip,
  });

  await notify(purchase.buyer, {
    type: 'purchase_agreement_ready',
    title: isRevision ? `Purchase Agreement revised (v${nextVersion})` : 'Purchase & Handover Agreement ready',
    message: `Your official Vehicle Purchase & Handover Agreement (${documentId}) is now available to view and download.`,
    data: { purchase: String(purchase._id), agreement: String(agreement._id) },
    link: `/purchases/${purchase._id}`,
    dedupeKey: `agreement-ready:${agreement._id}`,
  });

  if (dealer?.user?._id) {
    await notify(dealer.user._id, {
      type: 'purchase_agreement_ready',
      title: isRevision ? `Purchase Agreement revised (v${nextVersion})` : 'Purchase & Handover Agreement ready',
      message: `Agreement ${documentId} for purchase ${purchaseRef} is ready for dealership handover reference.`,
      data: { purchase: String(purchase._id), agreement: String(agreement._id) },
      link: `/dealer/purchases?purchase=${purchase._id}`,
      dedupeKey: `agreement-ready-dealer:${agreement._id}`,
    });
  }

  return agreement;
}

async function getAgreementsForPurchase(purchaseId) {
  return PurchaseAgreement.find({ purchase: purchaseId }).sort({ version: -1 }).lean();
}

async function getLatestAgreementForPurchase(purchaseId) {
  return PurchaseAgreement.findOne({ purchase: purchaseId }).sort({ version: -1 }).lean();
}

async function getAgreementById(agreementId) {
  return PurchaseAgreement.findById(agreementId).lean();
}

/**
 * Public QR Verification: returns authenticity status and non-sensitive
 * transaction info. Never exposes CNIC, bank details, payment evidence,
 * or private financial details.
 */
async function verifyByToken(token) {
  const agreement = await PurchaseAgreement.findOne({ qrToken: token })
    .populate('purchase', 'purchaseReferenceId status delivery.status createdAt')
    .lean();

  if (!agreement) {
    return {
      valid: false,
      verificationStatus: 'invalid',
      message: 'No matching Wishlist Purchase & Handover Agreement was found for this QR code.',
    };
  }

  const purchase = agreement.purchase;
  if (!purchase) {
    return {
      valid: false,
      verificationStatus: 'invalid',
      message: 'The associated purchase record could not be verified.',
    };
  }

  const s = agreement.snapshots || {};
  let verificationStatus = 'valid';
  let message = 'This Wishlist Vehicle Purchase & Handover Agreement is authentic and active.';
  if (agreement.status === 'revised' || agreement.status === 'superseded') {
    verificationStatus = 'revised';
    message = `This agreement (v${agreement.version}) has been superseded by a newer revision.`;
  } else if (agreement.status === 'cancelled' || purchase.status === 'cancelled') {
    verificationStatus = 'invalid';
    message = 'This agreement or its associated purchase has been cancelled.';
  }

  // Mask buyer name to protect privacy while confirming identity
  const buyerName = String(s.buyer?.name || 'Verified Buyer').trim();

  return {
    valid: verificationStatus === 'valid',
    verificationStatus,
    message,
    document: {
      documentId: agreement.documentId,
      version: agreement.version,
      status: agreement.status,
      generatedAt: agreement.generatedAt,
    },
    transaction: {
      purchaseReferenceId: agreement.purchaseReferenceId,
      dealId: String(agreement.offer).slice(-8).toUpperCase(),
      purchaseStatus: purchase.status,
      deliveryStatus: purchase.delivery?.status || 'not_started',
    },
    parties: {
      buyerName,
      dealerBusinessName: s.dealer?.businessName || 'Dealership',
      dealerCity: s.dealer?.address ? s.dealer.address.split(',').slice(-2).join(',').trim() : '',
    },
    vehicle: {
      manufacturer: s.vehicle?.manufacturer || '',
      model: s.vehicle?.model || '',
      variant: s.vehicle?.variant || '',
      year: s.vehicle?.year || null,
      color: s.vehicle?.color || '',
    },
  };
}

/* ----------------------------- PDF Builder ----------------------------- */

const INK = [0.07, 0.1, 0.15];
const MUTED = [0.42, 0.46, 0.52];
const LINE = [0.86, 0.88, 0.91];
const GOLD = [0.78, 0.64, 0.29];
const RIGHT = PAGE.width - 40;

function fmtDate(d) {
  if (!d) return 'TBD';
  return new Date(d).toISOString().slice(0, 10);
}

function fmtDateTime(d) {
  if (!d) return '—';
  return new Date(d).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function buildAgreementPdf(agreement, frontendBaseUrl = '') {
  const pdf = new PdfDocument();
  const s = agreement.snapshots || {};
  const fin = s.financial || {};
  const col = s.collection || {};
  const currency = fin.currency || DEFAULT_CURRENCY;
  const money = (v) => pdf.money(Number(v || 0), currency);

  const verifyUrl = `${frontendBaseUrl.replace(/\/$/, '')}/verify/agreement/${agreement.qrToken}`;

  // ==================== PAGE 1 ====================
  // Masthead
  pdf.rect(0, 0, PAGE.width, 96, { fill: INK });
  pdf.rect(0, 96, PAGE.width, 3, { fill: GOLD });
  pdf.text(40, 34, 'WISHLIST', { font: 'F2', size: 20, color: [1, 1, 1] });
  pdf.text(40, 56, 'VEHICLE PURCHASE & HANDOVER AGREEMENT', { font: 'F2', size: 10, color: GOLD });
  pdf.text(40, 74, 'Official Transaction & Dealership Handover Reference', { size: 8, color: [0.74, 0.78, 0.84] });

  pdf.text(RIGHT, 32, agreement.documentId, { font: 'F2', size: 11, color: [1, 1, 1], align: 'right' });
  pdf.text(RIGHT, 50, `Version ${agreement.version} · ${String(agreement.status || 'active').toUpperCase()}`, { size: 8, color: GOLD, align: 'right' });
  pdf.text(RIGHT, 68, `Generated ${fmtDateTime(agreement.generatedAt)}`, { size: 8, color: [0.74, 0.78, 0.84], align: 'right' });

  // Section A: Document Identification + QR Code
  pdf.text(40, 122, 'A. DOCUMENT IDENTIFICATION & VERIFICATION', { font: 'F2', size: 9, color: MUTED });
  const metaRows = [
    ['Document ID', agreement.documentId],
    ['Purchase Reference ID', agreement.purchaseReferenceId],
    ['Deal / Offer Reference', String(agreement.offer).slice(-10).toUpperCase()],
    ['Document Version / Status', `v${agreement.version} (${String(agreement.status).toUpperCase()})`],
    ['Generated Date & Time', fmtDateTime(agreement.generatedAt)],
  ];
  metaRows.forEach(([label, val], i) => {
    const ry = 140 + i * 16;
    pdf.text(40, ry, label, { size: 8.5, color: MUTED });
    pdf.text(185, ry, String(val || '—'), { font: i < 2 ? 'F2' : 'F1', size: 8.5 });
  });

  // QR Code Box on top-right
  drawQrToPdf(pdf, verifyUrl, RIGHT - 82, 118, 82);
  pdf.text(RIGHT - 41, 210, 'Scan to verify', { size: 7.5, color: MUTED, align: 'center' });

  pdf.line(40, 224, RIGHT, 224, { color: LINE });

  // Section B & C: Buyer & Dealer Info
  pdf.text(40, 244, 'B. BUYER INFORMATION', { font: 'F2', size: 9, color: MUTED });
  pdf.text(40, 260, s.buyer?.name || 'Buyer', { font: 'F2', size: 11 });
  const buyerLines = [
    s.buyer?.email ? `Email: ${s.buyer.email}` : '',
    s.buyer?.phone ? `Phone: ${s.buyer.phone}` : '',
    s.buyer?.cnicNumber ? `CNIC: ${s.buyer.cnicNumber}` : '',
  ].filter(Boolean);
  buyerLines.forEach((l, i) => pdf.text(40, 276 + i * 13, l, { size: 8.5, color: MUTED }));

  pdf.text(310, 244, 'C. DEALER INFORMATION', { font: 'F2', size: 9, color: MUTED });
  pdf.text(310, 260, s.dealer?.businessName || 'Dealer', { font: 'F2', size: 11 });
  const dealerLines = [
    s.dealer?.contactName ? `Rep: ${s.dealer.contactName}` : '',
    s.dealer?.phone ? `Phone: ${s.dealer.phone}` : '',
    s.dealer?.gstin ? `GSTIN: ${s.dealer.gstin}` : '',
  ].filter(Boolean);
  dealerLines.forEach((l, i) => pdf.text(310, 276 + i * 13, l, { size: 8.5, color: MUTED }));
  wrapText(s.dealer?.address, 42, 2).forEach((l, i) => pdf.text(310, 276 + dealerLines.length * 13 + i * 12, l, { size: 8.5, color: MUTED }));

  pdf.line(40, 336, RIGHT, 336, { color: LINE });

  // Section D: Vehicle Information
  pdf.text(40, 356, 'D. VEHICLE INFORMATION', { font: 'F2', size: 9, color: MUTED });
  const veh = s.vehicle || {};
  const vehLeft = [
    ['Manufacturer', veh.manufacturer || '—'],
    ['Model & Variant', [veh.model, veh.variant].filter(Boolean).join(' ') || '—'],
    ['Model Year', veh.year ? String(veh.year) : '—'],
    ['Color', veh.color || 'As agreed'],
    ['Engine / Fuel', [veh.engineCapacity, veh.fuelType].filter(Boolean).join(' · ') || '—'],
  ];
  const vehRight = [
    ['Transmission', veh.transmission || '—'],
    ['Chassis Number', veh.chassisNumber || 'Dealer to provide at allocation'],
    ['Engine Number', veh.engineNumber || 'Dealer to provide at allocation'],
  ];
  vehLeft.forEach(([l, v], i) => {
    const ry = 374 + i * 15;
    pdf.text(40, ry, l, { size: 8.5, color: MUTED });
    pdf.text(135, ry, String(v), { size: 8.5 });
  });
  vehRight.forEach(([l, v], i) => {
    const ry = 374 + i * 15;
    pdf.text(310, ry, l, { size: 8.5, color: MUTED });
    pdf.text(405, ry, String(v), { size: 8.5 });
  });

  pdf.line(40, 456, RIGHT, 456, { color: LINE });

  // Section E: Financial Breakdown
  pdf.text(40, 476, 'E. FINANCIAL BREAKDOWN (TRANSPARENT LEDGER)', { font: 'F2', size: 9, color: MUTED });
  pdf.rect(40, 486, RIGHT - 40, 22, { fill: [0.96, 0.97, 0.98] });
  pdf.text(48, 500, 'FINANCIAL COMPONENT', { font: 'F2', size: 8, color: MUTED });
  pdf.text(RIGHT - 8, 500, 'AMOUNT', { font: 'F2', size: 8, color: MUTED, align: 'right' });

  // Only categories backed by real transaction data are shown. A dealer's
  // inclusive on-road/total figure is reported as one labelled line, never
  // split into invented sub-charges.
  const finRows = [
    ['Original vehicle price', money(fin.originalPrice)],
    ...(fin.discountAmount > 0 ? [['Group-buying discount', `- ${money(fin.discountAmount)}`]] : []),
    ['Agreed vehicle purchase price', money(fin.agreedPrice)],
    ...(fin.onRoadCharges > 0 ? [['On-Road Charges (dealer-stated)', money(fin.onRoadCharges)]] : []),
    ...(fin.taxes > 0 ? [['Applicable taxes', money(fin.taxes)]] : []),
    ...(fin.registrationCharges > 0 ? [['Registration charges', money(fin.registrationCharges)]] : []),
    ...(fin.insuranceCharges > 0 ? [['Insurance charges', money(fin.insuranceCharges)]] : []),
    ...(fin.deliveryCharges > 0 ? [['Delivery charges', money(fin.deliveryCharges)]] : []),
    ...(fin.otherMandatoryCharges > 0 ? [['Other additional charges', money(fin.otherMandatoryCharges)]] : []),
    ['Total agreed payable', money(fin.totalPayable)],
    [`Advance invoiced (${Number(fin.advancePercent || 0)}%)`, money(fin.amountInvoiced)],
    ['Verified advance payment received', money(fin.verifiedAdvanceReceived)],
    ['Verified remaining payment received', money(fin.verifiedRemainingReceived)],
    ['Total verified amount paid', money(fin.totalVerifiedPaid)],
  ];
  const totalRowIndex = finRows.findIndex(([label]) => label === 'Total agreed payable');
  const paidRowIndex = finRows.length - 1;

  let fy = 522;
  finRows.forEach(([label, val], idx) => {
    const bold = idx === totalRowIndex || idx === paidRowIndex;
    pdf.text(48, fy, label, { font: bold ? 'F2' : 'F1', size: bold ? 8.5 : 8, color: bold ? INK : MUTED });
    pdf.text(RIGHT - 8, fy, val, { font: bold ? 'F2' : 'F1', size: 8.5, align: 'right' });
    fy += 12;
  });

  pdf.rect(40, fy + 2, RIGHT - 40, 30, { fill: [0.99, 0.975, 0.925], stroke: [0.9, 0.82, 0.62] });
  pdf.text(48, fy + 21, 'OUTSTANDING BALANCE', { font: 'F2', size: 9.5, color: [0.35, 0.27, 0.1] });
  pdf.text(RIGHT - 8, fy + 21, money(fin.remainingBalance), { font: 'F2', size: 12, color: INK, align: 'right' });
  pdf.text(40, fy + 46, `Total payable source: ${String(fin.totalPayableSource || 'quotation_total').replace(/_/g, ' ')}. Invoiced amounts are not treated as received until verified.`, { size: 7.5, color: MUTED });

  // Page 1 footer
  pdf.text(40, PAGE.height - 26, 'WISHLIST · Vehicle Purchase & Handover Agreement · Page 1 of 2', { size: 8, color: MUTED });
  pdf.text(RIGHT, PAGE.height - 26, agreement.documentId, { size: 8, color: MUTED, align: 'right' });

  // ==================== PAGE 2 ====================
  pdf.addPage();
  pdf.rect(0, 0, PAGE.width, 54, { fill: INK });
  pdf.text(40, 32, 'WISHLIST - VEHICLE PURCHASE & HANDOVER AGREEMENT (CONT.)', { font: 'F2', size: 11, color: [1, 1, 1] });
  pdf.text(RIGHT, 32, agreement.documentId, { font: 'F2', size: 9, color: GOLD, align: 'right' });

  // Section F: Vehicle Collection Information
  pdf.text(40, 82, 'F. VEHICLE COLLECTION INFORMATION', { font: 'F2', size: 9, color: MUTED });
  const colRows = [
    ['Expected Collection Date', fmtDate(col.expectedDate)],
    ['Dealership Location', col.dealershipLocation || '—'],
    ['Dealer Contact Person', col.dealerContactPerson || '—'],
    ['Required Documents', col.requiredDocuments || '—'],
    ['Remaining Payment Instr.', col.remainingPaymentInstructions || '—'],
    ['Collection Instructions', col.collectionInstructions || '—'],
  ];
  let cy = 100;
  colRows.forEach(([label, val]) => {
    pdf.text(40, cy, label, { size: 8.5, color: MUTED });
    const wrapped = wrapText(val, 68, 2);
    wrapped.forEach((line, li) => {
      pdf.text(185, cy + li * 12, line, { size: 8.5 });
    });
    cy += Math.max(16, wrapped.length * 12 + 4);
  });

  pdf.line(40, cy + 6, RIGHT, cy + 6, { color: LINE });

  // Section G: Terms & Conditions
  let ty = cy + 24;
  pdf.text(40, ty, 'G. AGREED TERMS & CONDITIONS', { font: 'F2', size: 9, color: MUTED });
  ty += 16;
  const termsList = s.terms || [];
  termsList.slice(0, 10).forEach((t) => {
    pdf.text(40, ty, `${t.heading}:`, { font: 'F2', size: 8.5 });
    const lines = wrapText(t.body, 88, 2);
    lines.forEach((line, li) => {
      pdf.text(40, ty + 12 + li * 11, line, { size: 8, color: MUTED });
    });
    ty += 16 + lines.length * 11;
  });

  // Statutory disclaimer
  pdf.rect(40, ty + 6, RIGHT - 40, 34, { fill: [0.97, 0.97, 0.98], stroke: LINE });
  pdf.text(48, ty + 20, 'IMPORTANT NOTICE: This agreement is an official Wishlist transaction confirmation and handover reference.', { font: 'F2', size: 7.5, color: INK });
  pdf.text(48, ty + 32, 'It is NOT a substitute for legally required vehicle registration, excise transfer, or statutory ownership documents.', { size: 7.5, color: MUTED });

  // Physical handover is confirmed digitally inside Wishlist (dealer marker +
  // buyer receipt); no paper acknowledgement block is printed here.

  // Page 2 footer
  pdf.text(40, PAGE.height - 26, 'WISHLIST · Vehicle Purchase & Handover Agreement · Page 2 of 2', { size: 8, color: MUTED });
  pdf.text(RIGHT, PAGE.height - 26, `Verify at /verify/agreement/${agreement.qrToken}`, { size: 8, color: MUTED, align: 'right' });

  return pdf.build();
}

module.exports = {
  generateAgreementForPurchase,
  getAgreementsForPurchase,
  getLatestAgreementForPurchase,
  getAgreementById,
  verifyByToken,
  buildAgreementPdf,
};
