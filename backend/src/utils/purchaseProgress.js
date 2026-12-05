/**
 * Single source of truth for the *derived* state of an individual purchase.
 *
 * Every flag is read from authoritative backend records — purchase status,
 * the dealer-issued advance invoice, linked payment records, generated
 * agreements and the mutual-delivery state — never from a frontend-only value.
 * This module is shared by the buyer detail, dealer list and billing views so
 * the two dashboards cannot disagree about what has actually happened.
 */

const PROGRESS_STEPS = [
  { key: 'purchase_initialized', label: 'Purchase Initialized' },
  { key: 'advance_payment_pending', label: 'Advance Payment Pending' },
  { key: 'evidence_submitted', label: 'Evidence Submitted' },
  { key: 'advance_payment_verified', label: 'Advance Payment Verified' },
  { key: 'agreement_generated', label: 'Purchase Agreement Generated' },
  { key: 'awaiting_vehicle_collection', label: 'Awaiting Vehicle Collection' },
  { key: 'vehicle_delivered', label: 'Vehicle Delivered' },
  { key: 'purchase_completed', label: 'Purchase Completed' },
];

const DELIVERED_STATES = ['dealer_marked_delivered', 'buyer_confirmation_pending', 'disputed', 'completed'];

function isActiveEvidence(entry) {
  return Boolean(entry) && entry.status !== 'superseded' && Boolean(entry.url || entry.publicId);
}

/** Evidence key is stable across an AdvanceInvoice and its verified PaymentRecord. */
function evidenceKey(entry) {
  return String(entry.publicId || entry.url || `${entry.originalName || 'evidence'}:${entry.uploadedAt || ''}`);
}

/** Count real documents linked to ONE purchase, deduplicating copied evidence. */
function countPurchaseEvidence(purchase, advanceInvoice, paymentRecords = []) {
  const seen = new Set();
  const add = (entry) => {
    if (isActiveEvidence(entry)) seen.add(evidenceKey(entry));
  };
  (purchase?.evidence || []).forEach(add);
  (advanceInvoice?.evidence || []).forEach(add);
  for (const record of paymentRecords || []) {
    if (record?.evidence) add(record.evidence);
    (record?.evidenceHistory || []).forEach(add);
  }
  return seen.size;
}

function verifiedAdvanceExists(paymentRecords = []) {
  return (paymentRecords || []).some(
    (record) => record?.verificationStatus === 'verified' && record?.paymentType === 'advance'
  );
}

/**
 * Build the progress model returned to both dashboards.
 * `purchase` is a plain/lean purchase document; related records are optional
 * so older call sites keep working while new ones send the full picture.
 */
function buildPurchaseProgress(purchase, { advanceInvoice = null, agreements = [], paymentRecords = [] } = {}) {
  if (!purchase) return { steps: [], completedCount: 0, total: 0, currentKey: null, currentLabel: '', cancelled: false };

  const delivery = purchase.delivery || {};
  const evidenceCount = countPurchaseEvidence(purchase, advanceInvoice, paymentRecords);
  const advanceVerified =
    advanceInvoice?.paymentStatus === 'verified' || verifiedAdvanceExists(paymentRecords);
  const agreementGenerated = Boolean(purchase.activeAgreement || (agreements && agreements.length));
  const delivered = Boolean(delivery.dealerConfirmedAt) || DELIVERED_STATES.includes(delivery.status);
  const completed = purchase.status === 'completed' && delivery.status === 'completed';

  const flags = {
    purchase_initialized: Boolean(purchase._id || purchase.createdAt),
    advance_payment_pending: Boolean(advanceInvoice) || evidenceCount > 0,
    evidence_submitted: evidenceCount > 0,
    advance_payment_verified: advanceVerified,
    agreement_generated: agreementGenerated,
    awaiting_vehicle_collection: agreementGenerated || DELIVERED_STATES.includes(delivery.status),
    vehicle_delivered: delivered,
    purchase_completed: completed,
  };

  const steps = PROGRESS_STEPS.map((step) => ({
    ...step,
    complete: Boolean(flags[step.key]),
    state: flags[step.key] ? 'complete' : 'pending',
  }));
  const completedCount = steps.filter((s) => s.complete).length;
  const current = steps.find((s) => !s.complete) || steps[steps.length - 1];
  const lastCompleted = [...steps].reverse().find((s) => s.complete);

  return {
    steps,
    completedCount,
    total: steps.length,
    currentKey: current?.key || null,
    currentLabel: current?.label || '',
    lastCompletedKey: lastCompleted?.key || null,
    lastCompletedLabel: lastCompleted?.label || 'Not started',
    cancelled: purchase.status === 'cancelled',
    evidenceCount,
    deliveryStatus: delivery.status || 'not_started',
  };
}

/** Actual vehicle identification available for this deal; missing values stay empty. */
function effectiveVehicleDetails(purchase) {
  const details = purchase?.vehicleDetails || {};
  const vehicle = purchase?.vehicle || {};
  const catalogColor = Array.isArray(vehicle.colors) ? vehicle.colors.find((c) => String(c || '').trim()) : '';
  return {
    color: String(details.color || '').trim() || String(catalogColor || '').trim(),
    colorSource: String(details.color || '').trim() ? 'selected' : catalogColor ? 'vehicle_catalog' : '',
    chassisNumber: String(details.chassisNumber || '').trim(),
    engineNumber: String(details.engineNumber || '').trim(),
  };
}

module.exports = {
  PROGRESS_STEPS,
  countPurchaseEvidence,
  buildPurchaseProgress,
  effectiveVehicleDetails,
};
