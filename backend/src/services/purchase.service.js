const mongoose = require('mongoose');
const Purchase = require('../models/Purchase');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const DealerOffer = require('../models/DealerOffer');
const Dealer = require('../models/Dealer');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const DealerInvoice = require('../models/DealerInvoice');
const AdvanceInvoice = require('../models/AdvanceInvoice');
const { generateInvoice: generateAdvanceInvoice } = require('./advancePayment.service');
const { uploadBuffer } = require('../config/cloudinary');
const { notify, notifyMany, notifyAdmins } = require('./notification.service');
const { isActiveMember, checkCompletion } = require('./group.service');
const { generateBillForPurchase } = require('./billing.service');
const { generateDealerInvoice } = require('./invoice.service');
const { withPurchaseTransaction } = require('../utils/dbTransaction');
const { audit } = require('../utils/audit');
const ApiError = require('../utils/ApiError');
const { DEFAULT_CURRENCY } = require('../utils/money');
const { buildPurchaseProgress, countPurchaseEvidence, effectiveVehicleDetails } = require('../utils/purchaseProgress');

const PURCHASE_POPULATE = [
  { path: 'group', select: 'title status city state vehicle memberCount targetSize minMembers maxCapacity maxCapacityUnlimited selectedOffer purchaseDeadline createdAt updatedAt', populate: [{ path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } }, { path: 'createdBy', select: 'name email' }] },
  { path: 'offer', select: 'finalPrice pricePerUnit currency priceType onRoadPrice deliveryDays estimatedDeliveryTimeframe availability status revisionCount expiresAt taxes deliveryCharges totalPayable totalPayableSource' },
  { path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } },
  { path: 'dealer', select: 'businessName businessType gstin phone address rating verificationStatus', populate: { path: 'user', select: 'name email phone' } },
  { path: 'buyer', select: 'name email phone cnicNumber' },
  { path: 'verifiedBy', select: 'name email' },
  { path: 'invoice' },
  { path: 'advanceInvoice' },
  { path: 'activeAgreement', select: 'documentId version status qrToken generatedAt' },
];

async function dealerUser(dealerId) {
  const dealer = await Dealer.findById(dealerId).populate('user', '_id').lean();
  return dealer?.user?._id || null;
}

function hasValue(v) {
  return v !== undefined && v !== null && v !== '';
}

/** Snapshot of the exact quotation terms in force when the purchase is initiated. */
function snapshotTerms(offer, group) {
  // A purchase inherits the selected quotation's currency. Legacy quotations
  // in another currency must never be silently relabelled as PKR: there is no
  // configured conversion workflow, so such purchases are explicitly blocked.
  const currency = offer.currency || DEFAULT_CURRENCY;
  if (currency !== DEFAULT_CURRENCY) {
    throw ApiError.badRequest(
      `This quotation is denominated in ${currency}. PKR purchases require a PKR quotation; no implicit conversion is applied.`
    );
  }
  const mandatory = ['taxes', 'registrationCharges', 'insuranceCharges', 'deliveryCharges', 'otherMandatoryCharges']
    .reduce((sum, key) => sum + (Number(offer[key]) || 0), 0);
  const explicit = hasValue(offer.totalPayable) ? Number(offer.totalPayable) : hasValue(offer.onRoadPrice) ? Number(offer.onRoadPrice) : null;
  const unitPrice = Number(offer.finalPrice) || 0;
  const totalPayable = explicit ?? unitPrice + mandatory;
  return {
    offer: offer._id,
    revision: (offer.revisionCount || 0) + 1,
    finalPrice: unitPrice,
    pricePerUnit: Number(offer.pricePerUnit) || unitPrice,
    currency: offer.currency || 'PKR',
    priceType: offer.priceType || 'unspecified',
    deliveryDays: offer.deliveryDays,
    estimatedDeliveryTimeframe: offer.estimatedDeliveryTimeframe || '',
    availability: offer.availability || 'unspecified',
    taxes: Number(offer.taxes) || 0,
    deliveryCharges: Number(offer.deliveryCharges) || 0,
    registrationCharges: Number(offer.registrationCharges) || 0,
    insuranceCharges: Number(offer.insuranceCharges) || 0,
    otherMandatoryCharges: Number(offer.otherMandatoryCharges) || 0,
    onRoadPrice: hasValue(offer.onRoadPrice) ? Number(offer.onRoadPrice) : undefined,
    totalPayable,
    totalPayableSource: explicit != null ? (offer.totalPayableSource || 'quotation_total') : 'agreed_amount_plus_declared_charges',
    capturedAt: new Date(),
  };
}

async function recordHistory(purchase, { action, fromStatus, toStatus, actor, actorRole = 'system', note = '', session = null }) {
  purchase.history.push({
    at: new Date(),
    actor: actor || undefined,
    actorRole,
    action,
    fromStatus,
    toStatus,
    note: String(note || '').slice(0, 1000),
  });
}

async function recordVerification(purchase, { action, fromStatus, toStatus, actor, notes = '', session = null }) {
  purchase.verificationHistory.push({
    at: new Date(),
    actor: actor || undefined,
    action,
    fromStatus,
    toStatus,
    notes: String(notes || '').slice(0, 2000),
  });
}

async function writeAudit({ actor, action, purchase, note, ip, metadata = {} }) {
  await audit({
    actor,
    action,
    targetType: 'Purchase',
    targetId: String(purchase._id),
    metadata: { note: note || '', fromStatus: metadata.fromStatus, toStatus: metadata.toStatus, ...metadata },
    ip,
  });
}

/**
 * Group advance-invoice distribution.
 *
 * The dealer raises the first advance invoice for the group (initially only
 * the creator has a purchase, so only the creator receives it). From that
 * point on, any member who initiates their own purchase gets their own advance
 * invoice immediately — no extra verification or dealer action. Generation is
 * delegated to the existing advance-payment service, so calculations,
 * numbering and document details are unchanged; only the buyer/purchase the
 * invoice belongs to differs.
 */
async function distributeGroupAdvanceInvoice(purchase) {
  const groupInvoice = await AdvanceInvoice.findOne({ group: purchase.group }).select('generatedBy').lean();
  if (!groupInvoice) return null;
  try {
    const invoice = await generateAdvanceInvoice({ purchase, actor: groupInvoice.generatedBy || purchase.buyer });
    purchase.advanceInvoice = invoice._id;
    return invoice;
  } catch (err) {
    // Automatic issuance must never block a valid purchase initiation.
    return null;
  }
}

/** Buyer (or admin on behalf of a member) initiates a purchase against the selected offer. */
async function initiate({ group, offer, buyer, note = '', actor = null, ip = '' }) {
  if (group.isDeleted) throw ApiError.badRequest('This group is no longer active');
  if (group.status !== 'deal_selected') throw ApiError.badRequest('Purchases can only be started after a deal is selected');
  if (String(group.selectedOffer) !== String(offer._id)) throw ApiError.badRequest('Only the selected offer can be purchased');
  if (offer.status !== 'selected' && offer.status !== 'active') throw ApiError.badRequest('The selected quotation is no longer eligible');
  if (group.purchaseDeadline && group.purchaseDeadline.getTime() < Date.now()) throw ApiError.badRequest('The purchase window for this group has closed');
  if (!(await isActiveMember(group._id, buyer._id))) throw ApiError.forbidden('Only active group members can make a purchase');

  const existing = await Purchase.findOne({ group: group._id, buyer: buyer._id }).lean();
  if (existing) throw ApiError.conflict('A purchase already exists for this buyer in this group');

  const snapshot = snapshotTerms(offer, group);
  const unitPrice = snapshot.finalPrice;
  let purchase;
  try {
    purchase = await Purchase.create({
      group: group._id,
      offer: offer._id,
      dealer: offer.dealer,
      buyer: buyer._id,
      vehicle: group.vehicle,
      quantity: 1,
      unitPrice,
      totalAmount: unitPrice,
      quotationSnapshot: snapshot,
      agreedTerms: {
        unitPrice,
        quantity: 1,
        totalAmount: unitPrice,
        currency: snapshot.currency,
        totalPayable: snapshot.totalPayable,
        totalPayableSource: snapshot.totalPayableSource,
        deliveryDays: snapshot.deliveryDays,
      },
      status: 'pending_dealer_confirmation',
      dealerNote: note,
      purchaseDate: new Date(),
      history: [{
        at: new Date(),
        actor: actor || buyer._id,
        actorRole: actor ? 'admin' : 'buyer',
        action: 'purchase_initiated',
        fromStatus: null,
        toStatus: 'pending_dealer_confirmation',
        note: note || '',
      }],
    });
  } catch (err) {
    // The unique (group, buyer) index is the final guard against a concurrent
    // double-submit. Never create a second purchase row for the same buyer.
    if (err.code === 11000) throw ApiError.conflict('A purchase already exists for this buyer in this group');
    throw err;
  }

  const dealerRecipient = await dealerUser(offer.dealer);
  if (dealerRecipient) {
    await notify(dealerRecipient, {
      type: 'purchase_initiated',
      title: 'New purchase to confirm',
      message: `A buyer initiated a purchase for "${group.title}". Please confirm it.`,
      data: { purchase: String(purchase._id), group: String(group._id) },
      link: '/dealer/purchases',
      email: true,
    });
  }
  await notify(buyer._id, {
    type: 'purchase_status',
    title: 'Purchase initiated',
    message: `Your purchase for "${group.title}" was created and sent to the dealer for confirmation.`,
    data: { purchase: String(purchase._id) },
    link: `/purchases/${purchase._id}`,
  });
  await notifyAdmins({
    type: 'purchase_initiated',
    title: 'Purchase initiated',
    message: `A purchase for "${group.title}" was initiated and sent to the dealer for confirmation.`,
    data: { purchase: String(purchase._id), group: String(purchase.group?._id || purchase.group || '') },
    link: '/admin/purchases',
    dedupeKey: `purchase-initiated:${purchase._id}`,
  });
  if (actor) {
    await writeAudit({ actor, action: 'purchase.admin_initiated', purchase, note, ip, metadata: { toStatus: 'pending_dealer_confirmation' } });
  }
  await distributeGroupAdvanceInvoice(purchase);
  return purchase;
}

/** Admin-only initiation: resolves an eligible group + selected offer + member. */
async function adminInitiate({ groupId, offerId, buyerId, note = '', adminId, ip = '' }) {
  const [group, offer, buyer] = await Promise.all([
    Group.findById(groupId),
    DealerOffer.findById(offerId),
    User.findById(buyerId),
  ]);
  if (!group) throw ApiError.notFound('Group not found');
  if (!offer) throw ApiError.notFound('Selected quotation not found');
  if (!buyer || buyer.role !== 'buyer') throw ApiError.notFound('Buyer not found');
  return initiate({ group, offer, buyer, note, actor: adminId, ip });
}

async function dealerConfirm(purchase, note, actor) {
  if (purchase.status !== 'pending_dealer_confirmation') {
    throw ApiError.badRequest('This purchase cannot be confirmed in its current state');
  }
  const from = purchase.status;
  purchase.status = 'confirmed';
  if (note) purchase.dealerNote = String(note).slice(0, 1000);
  await recordHistory(purchase, { action: 'dealer_confirmed', fromStatus: from, toStatus: 'confirmed', actor, actorRole: 'dealer', note });
  await purchase.save({ session: null });
  await notify(purchase.buyer, {
    type: 'purchase_status',
    title: 'Purchase confirmed by dealer',
    message: 'Your dealer confirmed your purchase. Please upload proof of sale for admin verification.',
    data: { purchase: String(purchase._id) },
    link: `/purchases/${purchase._id}`,
    email: true,
  });
  await notifyAdmins({
    type: 'purchase_confirmed',
    title: 'Dealer confirmed a purchase',
    message: `The dealer confirmed the purchase for "${purchase.group?.title || 'a group'}". Payment evidence is now expected.`,
    data: { purchase: String(purchase._id), group: String(purchase.group?._id || purchase.group || '') },
    link: '/admin/purchases',
    dedupeKey: `purchase-confirmed:${purchase._id}`,
  });
  return purchase;
}

async function dealerDecline(purchase, reason, actor, ip = '') {
  if (purchase.status !== 'pending_dealer_confirmation') {
    throw ApiError.badRequest('Only a pending purchase can be declined');
  }
  const from = purchase.status;
  purchase.status = 'cancelled';
  purchase.cancelReason = String(reason).slice(0, 500);
  purchase.declinedAt = new Date();
  purchase.declineReason = String(reason).slice(0, 500);
  await recordHistory(purchase, { action: 'dealer_declined', fromStatus: from, toStatus: 'cancelled', actor, actorRole: 'dealer', note: reason });
  await purchase.save();
  await writeAudit({ actor, action: 'purchase.dealer_declined', purchase, note: reason, ip, metadata: { fromStatus: from, toStatus: 'cancelled' } });
  await notify(purchase.buyer, {
    type: 'purchase_status',
    title: 'Purchase declined by dealer',
    message: `The dealer declined your purchase. Reason: ${reason}`,
    data: { purchase: String(purchase._id) },
    link: `/purchases/${purchase._id}`,
    email: true,
  });
  await notifyAdmins({
    type: 'purchase_status',
    title: 'Purchase declined by dealer',
    message: `A dealer declined a purchase. Reason: ${reason}`,
    data: { purchase: String(purchase._id), group: String(purchase.group) },
    link: '/admin/purchases',
    dedupeKey: `purchase-declined:${purchase._id}`,
  });
  return purchase;
}

function evidenceEntry(file, meta = {}, actor = null) {
  return {
    url: file.secure_url || file.url,
    publicId: file.public_id || '',
    resourceType: file.resource_type || 'image',
    originalName: file.originalname || file.originalName || 'Evidence',
    documentType: meta.documentType || 'other',
    note: meta.note || '',
    description: meta.description || '',
    uploadedBy: actor || undefined,
    uploadedAt: new Date(),
  };
}

function assertEvidenceAllowed(purchase) {
  if (!['confirmed', 'evidence_submitted'].includes(purchase.status)) {
    throw ApiError.badRequest('Evidence can only be uploaded for a confirmed purchase');
  }
}

async function persistEvidence(purchase, files, meta, actor) {
  assertEvidenceAllowed(purchase);
  if (!files.length) throw ApiError.badRequest('Please choose at least one file to upload');
  const from = purchase.status;
  for (const file of files) {
    const result = await uploadBuffer(file.buffer, {
      folder: 'purchase-evidence',
      resourceType: 'auto',
      originalName: file.originalname,
    });
    purchase.evidence.push(evidenceEntry({ ...result, originalname: file.originalname }, meta, actor));
  }
  purchase.status = 'evidence_submitted';
  if (purchase.verification?.decision === 'requested_info' || purchase.verification?.decision === 'rejected') {
    purchase.verification.decision = 'pending';
  }
  await recordHistory(purchase, {
    action: 'evidence_submitted',
    fromStatus: from,
    toStatus: 'evidence_submitted',
    actor,
    actorRole: actor && String(actor) === String(purchase.buyer) ? 'buyer' : 'dealer',
    note: `${files.length} document(s)${meta.description ? ` · ${meta.description}` : ''}`,
  });
  await purchase.save();
  await notifyAdmins({
    type: 'purchase_status',
    title: 'Purchase evidence submitted',
    message: `${files.length} document(s) submitted for "${purchase.group?.title || 'a purchase'}", awaiting verification.`,
    data: { purchase: String(purchase._id) },
    link: '/admin/purchases',
    dedupeKey: `purchase-evidence:${purchase._id}:${purchase.evidence.length}`,
  });
  await notify(purchase.buyer, {
    type: 'purchase_status',
    title: 'Evidence uploaded',
    message: 'Your proof of sale was uploaded. An administrator will verify it shortly.',
    data: { purchase: String(purchase._id) },
    link: `/purchases/${purchase._id}`,
  });
  return purchase;
}

/** Backward-compatible single-file entry point. */
async function addEvidence(purchase, file, note, actor = null) {
  return persistEvidence(purchase, file ? [file] : [], { note }, actor || purchase.buyer);
}

/** Multi-document evidence submission with typed documents. */
async function addEvidenceBatch(purchase, files, meta = {}, actor = null) {
  return persistEvidence(purchase, files || [], meta, actor || purchase.buyer);
}

/** Supersede a mistakenly uploaded document — never hard-delete evidence. */
async function removeEvidence(purchase, evidenceId, actor) {
  if (['verified', 'under_verification', 'cancelled'].includes(purchase.status)) {
    throw ApiError.badRequest('Evidence can no longer be superseded after review');
  }
  const evidence = purchase.evidence.id(evidenceId);
  if (!evidence) throw ApiError.notFound('Evidence not found');
  if (evidence.status === 'superseded') throw ApiError.badRequest('This document is already superseded');
  evidence.status = 'superseded';
  const name = evidence.originalName;
  if (!purchase.evidence.some((e) => e.status !== 'superseded')) purchase.status = 'confirmed';
  await recordHistory(purchase, { action: 'evidence_superseded', fromStatus: purchase.status, toStatus: purchase.status, actor, actorRole: 'buyer', note: name });
  await purchase.save();
  return purchase;
}

const TRANSITIONS = {
  under_verification: ['evidence_submitted', 'under_verification'],
  verified: ['evidence_submitted', 'under_verification'],
};

/** Admin verification. Strict guards; invoice + success fee raised atomically on approval. */
async function adminSetStatus(purchase, status, note, adminId, ip = '') {
  if (!TRANSITIONS[status]) throw ApiError.badRequest('Unsupported verification status');
  if (purchase.status === 'cancelled') throw ApiError.badRequest('A cancelled purchase cannot be verified');
  if (status === 'verified' && purchase.status === 'verified') throw ApiError.badRequest('This purchase is already verified');
  if (!TRANSITIONS[status].includes(purchase.status)) {
    throw ApiError.badRequest(`Cannot move from ${purchase.status} to ${status}`);
  }
  if (!purchase.evidence?.length) throw ApiError.badRequest('A purchase cannot be verified without submitted evidence');
  if (!adminId) throw ApiError.forbidden('Only an authorized administrator can verify a purchase');

  const from = purchase.status;
  const isVerification = status === 'under_verification';
  await recordVerification(purchase, {
    action: isVerification ? 'verification_started' : 'evidence_approved',
    fromStatus: from,
    toStatus: status,
    actor: adminId,
    notes: note || '',
  });

  if (isVerification) {
    purchase.status = 'under_verification';
    purchase.verification.reviewer = adminId;
    purchase.verification.startedAt = new Date();
    purchase.verification.decision = 'under_verification';
    if (note) purchase.verification.notes = String(note).slice(0, 2000);
    await recordHistory(purchase, { action: 'verification_started', fromStatus: from, toStatus: status, actor: adminId, actorRole: 'admin', note });
    await purchase.save();
    await writeAudit({ actor: adminId, action: 'purchase.under_verification', purchase, note, ip, metadata: { fromStatus: from, toStatus: status } });
    await notify(purchase.buyer, {
      type: 'purchase_status',
      title: 'Verification in progress',
      message: 'An administrator is reviewing your purchase evidence.',
      data: { purchase: String(purchase._id) },
      link: `/purchases/${purchase._id}`,
    });
    await notifyAdmins({
      type: 'purchase_status',
      title: 'Purchase verification started',
      message: `Evidence for "${purchase.group?.title || 'a purchase'}" is now under verification.`,
      data: { purchase: String(purchase._id) },
      link: '/admin/purchases',
      dedupeKey: `purchase-verification:${purchase._id}:under_verification:${purchase.verification?.resubmissionCount || 0}`,
    });
    return purchase;
  }

  // Approval: all financial writes happen in one transaction when supported.
  purchase.status = 'verified';
  purchase.verifiedBy = adminId;
  purchase.verifiedAt = new Date();
  purchase.verification.reviewer = adminId;
  purchase.verification.decidedAt = purchase.verifiedAt;
  purchase.verification.decision = 'approved';
  if (note) purchase.verification.notes = String(note).slice(0, 2000);
  await recordHistory(purchase, { action: 'evidence_approved', fromStatus: from, toStatus: 'verified', actor: adminId, actorRole: 'admin', note });

  const result = await withPurchaseTransaction(async (session) => {
    await purchase.save(session ? { session } : {});
    const invoice = await generateDealerInvoice(purchase, adminId, session);
    await Dealer.updateOne({ _id: purchase.dealer }, { $inc: { totalVerifiedSales: 1 } }, session ? { session } : {});
    await generateBillForPurchase(purchase);
    if (invoice && !purchase.invoice) {
      purchase.invoice = invoice._id;
      await purchase.save(session ? { session } : {});
    }
    return invoice;
  });
  await checkCompletion(await Group.findById(purchase.group));

  await writeAudit({ actor: adminId, action: 'purchase.verified', purchase, note, ip, metadata: { fromStatus: from, toStatus: 'verified', invoice: String(result?._id || '') } });
  await notify(purchase.buyer, {
    type: 'purchase_verified',
    title: 'Purchase verified',
    message: 'Your purchase was verified. Your dealer invoice is now available.',
    data: { purchase: String(purchase._id) },
    link: `/purchases/${purchase._id}`,
    email: true,
  });
  const recipient = await dealerUser(purchase.dealer);
  if (recipient) {
    await notify(recipient, {
      type: 'purchase_verified',
      title: 'Sale verified — invoice raised',
      message: 'A sale was verified and a dealer invoice was generated.',
      data: { purchase: String(purchase._id) },
      link: '/dealer/purchases',
      email: true,
    });
  }
  await notifyAdmins({
    type: 'purchase_verified',
    title: 'Purchase verified',
    message: `A purchase for "${purchase.group?.title || 'a group'}" was verified and its dealer invoice was issued.`,
    data: { purchase: String(purchase._id), invoice: String(result?._id || purchase.invoice || '') },
    link: '/admin/purchases',
    dedupeKey: `purchase-verified:${purchase._id}`,
  });
  return purchase;
}

/** Evidence rejected: return to confirmed for resubmission; history is preserved. */
async function requestEvidence(purchase, reason, adminId, ip = '') {
  if (!['evidence_submitted', 'under_verification'].includes(purchase.status)) {
    throw ApiError.badRequest('Additional evidence can only be requested for a submitted purchase');
  }
  const from = purchase.status;
  purchase.status = 'confirmed';
  purchase.verification.decision = 'requested_info';
  purchase.verification.requestReason = String(reason).slice(0, 1000);
  purchase.verification.reviewer = adminId;
  purchase.verification.decidedAt = new Date();
  purchase.verification.resubmissionCount = (purchase.verification.resubmissionCount || 0) + 1;
  await recordVerification(purchase, { action: 'evidence_requested', fromStatus: from, toStatus: 'confirmed', actor: adminId, notes: reason });
  await recordHistory(purchase, { action: 'evidence_requested', fromStatus: from, toStatus: 'confirmed', actor: adminId, actorRole: 'admin', note: reason });
  await purchase.save();
  await writeAudit({ actor: adminId, action: 'purchase.evidence_requested', purchase, note: reason, ip, metadata: { fromStatus: from, toStatus: 'confirmed' } });
  await notify(purchase.buyer, {
    type: 'purchase_status',
    title: 'Additional evidence requested',
    message: `An administrator requested more information: ${reason}`,
    data: { purchase: String(purchase._id) },
    link: `/purchases/${purchase._id}`,
    email: true,
  });
  await notifyAdmins({
    type: 'purchase_status',
    title: 'Additional evidence requested',
    message: `Evidence was requested for "${purchase.group?.title || 'a purchase'}". Reason: ${reason}`,
    data: { purchase: String(purchase._id) },
    link: '/admin/purchases',
    dedupeKey: `purchase-evidence-requested:${purchase._id}:${purchase.verification?.resubmissionCount || 0}`,
  });
  return purchase;
}

/** Reject evidence with a mandatory reason and return it for resubmission.
 *  This never cancels or deletes the purchase; the decision and all prior
 *  documents remain in the permanent verification history. */
async function rejectEvidence(purchase, reason, adminId, ip = '') {
  if (!['evidence_submitted', 'under_verification', 'confirmed'].includes(purchase.status)) {
    throw ApiError.badRequest('This purchase cannot be rejected in its current state');
  }
  const from = purchase.status;
  purchase.status = 'confirmed';
  purchase.verification.decision = 'rejected';
  purchase.verification.requestReason = String(reason).slice(0, 1000);
  purchase.verification.reviewer = adminId;
  purchase.verification.decidedAt = new Date();
  purchase.verification.resubmissionCount = (purchase.verification.resubmissionCount || 0) + 1;
  await recordVerification(purchase, { action: 'evidence_rejected', fromStatus: from, toStatus: 'confirmed', actor: adminId, notes: reason });
  await recordHistory(purchase, { action: 'evidence_rejected', fromStatus: from, toStatus: 'confirmed', actor: adminId, actorRole: 'admin', note: reason });
  await purchase.save();
  await writeAudit({ actor: adminId, action: 'purchase.evidence_rejected', purchase, note: reason, ip, metadata: { fromStatus: from, toStatus: 'confirmed' } });
  await notify(purchase.buyer, {
    type: 'purchase_status',
    title: 'Purchase evidence rejected',
    message: `Your evidence was rejected. Submit corrected documents. Reason: ${reason}`,
    data: { purchase: String(purchase._id) },
    link: `/purchases/${purchase._id}`,
    email: true,
  });
  await notifyAdmins({
    type: 'purchase_status',
    title: 'Purchase evidence rejected',
    message: `Evidence for "${purchase.group?.title || 'a purchase'}" was rejected. Reason: ${reason}`,
    data: { purchase: String(purchase._id) },
    link: '/admin/purchases',
    dedupeKey: `purchase-evidence-rejected:${purchase._id}:${purchase.verification?.resubmissionCount || 0}`,
  });
  return purchase;
}

async function cancel(purchase, reason, actor, ip = '') {
  if (purchase.status === 'verified') throw ApiError.badRequest('A verified purchase cannot be cancelled');
  if (purchase.status === 'cancelled') throw ApiError.badRequest('This purchase is already cancelled');
  const from = purchase.status;
  purchase.status = 'cancelled';
  purchase.cancelReason = reason;
  purchase.cancelledAt = new Date();
  await recordHistory(purchase, { action: 'purchase_cancelled', fromStatus: from, toStatus: 'cancelled', actor: actor?._id, actorRole: actor?.role || 'system', note: reason });
  await purchase.save();
  if (actor?.role === 'admin') await writeAudit({ actor: actor._id, action: 'purchase.cancelled', purchase, note: reason, ip, metadata: { fromStatus: from, toStatus: 'cancelled' } });
  await notify(purchase.buyer, {
    type: 'purchase_status',
    title: 'Purchase cancelled',
    message: `Your purchase was cancelled. Reason: ${reason}`,
    data: { purchase: String(purchase._id) },
    link: `/purchases/${purchase._id}`,
  });
  await notifyAdmins({
    type: 'purchase_status',
    title: 'Purchase cancelled',
    message: `A purchase for "${purchase.group?.title || 'a group'}" was cancelled. Reason: ${reason}`,
    data: { purchase: String(purchase._id) },
    link: '/admin/purchases',
    dedupeKey: `purchase-cancelled:${purchase._id}:${purchase.cancelledAt?.getTime() || Date.now()}`,
  });
  return purchase;
}

/**
 * Safe dealer-side "delete": archive one purchase from operational listings.
 * The purchase, its invoices, evidence, payment records and audit history are
 * preserved — nothing is cascade-deleted.
 */
async function archiveForDealer(purchase, { dealerId, reason = '', actor, ip = '' } = {}) {
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (String(purchase.dealer) !== String(dealerId)) throw ApiError.forbidden('This purchase does not belong to your dealership');
  if (purchase.isDeleted) throw ApiError.conflict('This purchase has already been archived');
  const from = purchase.status;
  const now = new Date();
  purchase.isDeleted = true;
  purchase.deletedBy = actor;
  purchase.deletedAt = now;
  purchase.deleteReason = String(reason || '').slice(0, 500);
  await recordHistory(purchase, {
    action: 'purchase_archived',
    fromStatus: from,
    toStatus: from,
    actor,
    actorRole: 'dealer',
    note: purchase.deleteReason || 'Archived from dealer purchase list; financial records preserved',
  });
  await purchase.save();
  await writeAudit({ actor, action: 'purchase.archived', purchase, note: purchase.deleteReason, ip, metadata: { fromStatus: from, toStatus: from } });
  return purchase;
}

/** Groups whose deal is selected and still within the purchase window. */
async function eligibleGroups() {
  const now = new Date();
  const groups = await Group.find({
    isDeleted: { $ne: true },
    status: 'deal_selected',
    selectedOffer: { $ne: null },
    $or: [{ purchaseDeadline: { $gt: now } }, { purchaseDeadline: { $exists: false } }, { purchaseDeadline: null }],
  })
    .select('title status city state vehicle selectedOffer purchaseDeadline memberCount targetSize')
    .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name' } })
    .populate({
      path: 'selectedOffer',
      select: 'finalPrice currency deliveryDays estimatedDeliveryTimeframe availability status dealer revisionCount expiresAt',
      populate: { path: 'dealer', select: 'businessName verificationStatus', populate: { path: 'user', select: 'name email' } },
    })
    .sort({ createdAt: -1 })
    .lean();

  const rows = [];
  for (const group of groups) {
    if (!group.selectedOffer) continue;
    if ((group.selectedOffer.currency || DEFAULT_CURRENCY) !== DEFAULT_CURRENCY) continue;
    const members = await GroupMember.find({ group: group._id, status: 'active' }).populate({ path: 'user', select: 'name email' }).lean();
    for (const member of members) {
      const existing = await Purchase.exists({ group: group._id, buyer: member.user?._id });
      rows.push({
        group: group._id,
        groupTitle: group.title,
        vehicle: group.vehicle,
        offer: group.selectedOffer._id,
        offerRevision: (group.selectedOffer.revisionCount || 0) + 1,
        finalPrice: group.selectedOffer.finalPrice,
        currency: group.selectedOffer.currency || 'PKR',
        deliveryDays: group.selectedOffer.deliveryDays,
        estimatedDeliveryTimeframe: group.selectedOffer.estimatedDeliveryTimeframe || '',
        availability: group.selectedOffer.availability || 'unspecified',
        dealer: group.selectedOffer.dealer,
        purchaseDeadline: group.purchaseDeadline,
        buyer: member.user?._id || null,
        buyerName: member.user?.name || '',
        buyerEmail: member.user?.email || '',
        alreadyPurchased: Boolean(existing),
      });
    }
  }
  return rows;
}

async function dealerInvoiceAggregate() {
  const [row] = await DealerInvoice.aggregate([
    { $match: { status: { $ne: 'cancelled' } } },
    { $group: { _id: null, value: { $sum: '$totalPayable' } } },
  ]);
  return [{ value: row?.value || 0 }];
}

async function overview() {
  await require('./offer.service').expireOffers();
  const [total, counts, verifiedValue] = await Promise.all([
    Purchase.countDocuments({}),
    Purchase.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    // Verified value must agree with the issued financial records, including
    // declared delivery charges and taxes — not just the vehicle price.
    dealerInvoiceAggregate(),
  ]);
  const byStatus = {};
  for (const row of counts) byStatus[row._id] = row.count;
  return {
    total,
    initiated: byStatus.initiated || 0,
    pending_dealer_confirmation: byStatus.pending_dealer_confirmation || 0,
    confirmed: byStatus.confirmed || 0,
    evidence_submitted: byStatus.evidence_submitted || 0,
    under_verification: byStatus.under_verification || 0,
    verified: byStatus.verified || 0,
    completed: byStatus.completed || 0,
    cancelled: byStatus.cancelled || 0,
    totalVerifiedValue: verifiedValue[0]?.value || 0,
  };
}

async function adminList(q = {}) {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.deliveryStatus) filter['delivery.status'] = q.deliveryStatus;
  if (hasValue(q.from) || hasValue(q.to)) {
    filter.createdAt = {};
    if (hasValue(q.from)) filter.createdAt.$gte = new Date(q.from);
    if (hasValue(q.to)) filter.createdAt.$lte = new Date(q.to);
  }
  if (q.search && String(q.search).trim()) {
    const term = String(q.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(term, 'i');
    const [groups, dealers, buyers] = await Promise.all([
      Group.find({ title: rx }).distinct('_id'),
      Dealer.find({ businessName: rx }).distinct('_id'),
      User.find({ name: rx }).distinct('_id'),
    ]);
    const or = [
      { $expr: { $regexMatch: { input: { $toString: '$_id' }, regex: term, options: 'i' } } },
      { purchaseReferenceId: rx },
      { group: { $in: groups } },
      { dealer: { $in: dealers } },
      { buyer: { $in: buyers } },
    ];
    if (mongoose.Types.ObjectId.isValid(String(q.search))) or.push({ _id: String(q.search) });
    filter.$or = or;
  }

  const page = Number(q.page) || 1;
  const limit = Number(q.limit) || 10;
  const sortField = ['createdAt', 'totalAmount', 'status'].includes(q.sort) ? q.sort : 'createdAt';
  const direction = q.order === 'asc' ? 1 : -1;
  const [items, total] = await Promise.all([
    Purchase.find(filter)
      .populate(PURCHASE_POPULATE)
      .sort({ [sortField]: direction, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Purchase.countDocuments(filter),
  ]);
  return { items, page, limit, total };
}

/** Shared derived fields for buyer/dealer list rows — same source as details. */
function decoratePurchaseViews(items, paymentsByPurchase = {}) {
  return items.map((purchase) => {
    const progress = buildPurchaseProgress(purchase, {
      advanceInvoice: purchase.advanceInvoice,
      agreements: purchase.activeAgreement ? [purchase.activeAgreement] : [],
      paymentRecords: paymentsByPurchase[String(purchase._id)] || [],
    });
    return {
      ...purchase,
      progress,
      evidenceCount: progress.evidenceCount,
      vehicleDetails: effectiveVehicleDetails(purchase),
    };
  });
}

async function getDetails(id) {
  const purchase = await Purchase.findById(id).populate(PURCHASE_POPULATE).lean();
  if (!purchase) return null;
  const PurchaseAgreement = require('../models/PurchaseAgreement');
  const PaymentRecord = require('../models/PaymentRecord');
  const DeliveryDispute = require('../models/DeliveryDispute');
  const { computePurchaseTotals } = require('./billingLedger.service');

  const [invoice, agreements, paymentRecords, disputes] = await Promise.all([
    purchase.invoice ? Promise.resolve(purchase.invoice) : require('./invoice.service').getInvoiceForPurchase(purchase._id),
    PurchaseAgreement.find({ purchase: purchase._id }).sort({ version: -1 }).lean(),
    PaymentRecord.find({ purchase: purchase._id }).populate('verifiedBy', 'name email').sort({ createdAt: -1 }).lean(),
    DeliveryDispute.find({ purchase: purchase._id }).populate('resolution.resolvedBy', 'name email').sort({ createdAt: -1 }).lean(),
  ]);

  const verifiedPayments = paymentRecords.filter((pr) => pr.verificationStatus === 'verified');
  const billingTotals = computePurchaseTotals(purchase, purchase.advanceInvoice, verifiedPayments);
  const progress = buildPurchaseProgress(purchase, {
    advanceInvoice: purchase.advanceInvoice,
    agreements,
    paymentRecords,
  });

  const activity = [
    ...(purchase.history || []).map((e) => ({ ...e, source: 'lifecycle' })),
    ...(purchase.verificationHistory || []).map((e) => ({ ...e, source: 'verification' })),
    ...(purchase.delivery?.history || []).map((e) => ({ ...e, source: 'delivery' })),
  ].sort((a, b) => new Date(a.at) - new Date(b.at));

  return {
    ...purchase,
    purchaseReferenceId: purchase.purchaseReferenceId || `PUR-${new Date(purchase.createdAt).getFullYear()}-${String(purchase._id).slice(-8).toUpperCase()}`,
    invoice: invoice || null,
    agreements,
    paymentRecords,
    billingTotals,
    disputes,
    activity,
    progress,
    evidenceCount: progress.evidenceCount,
    vehicleDetails: effectiveVehicleDetails(purchase),
  };
}

module.exports = {
  initiate,
  adminInitiate,
  dealerConfirm,
  dealerDecline,
  addEvidence,
  addEvidenceBatch,
  removeEvidence,
  adminSetStatus,
  requestEvidence,
  rejectEvidence,
  cancel,
  archiveForDealer,
  eligibleGroups,
  overview,
  adminList,
  decoratePurchaseViews,
  getDetails,
  notifyAdmins,
};
