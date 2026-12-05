const Purchase = require('../models/Purchase');
const AdvanceInvoice = require('../models/AdvanceInvoice');
const PaymentRecord = require('../models/PaymentRecord');
const DeliveryDispute = require('../models/DeliveryDispute');
const Dealer = require('../models/Dealer');
const { uploadBuffer } = require('../config/cloudinary');
const { notify, notifyAdmins } = require('./notification.service');
const { audit } = require('../utils/audit');
const { checkCompletion } = require('./group.service');
const Group = require('../models/Group');
const ApiError = require('../utils/ApiError');

async function dealerUser(dealerId) {
  const d = await Dealer.findById(dealerId).select('user').lean();
  return d?.user || null;
}

/**
 * Dealer or Admin updates vehicle identification (chassis, engine, stock ref, color)
 * and collection scheduling without mutating financial snapshots.
 */
async function updateHandoverDetails(purchase, payload = {}, actor, actorRole = 'dealer', ip = '') {
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (purchase.status === 'cancelled') {
    throw ApiError.badRequest('Cannot update handover details for a cancelled purchase');
  }

  purchase.vehicleDetails = purchase.vehicleDetails || {};
  for (const field of ['color', 'chassisNumber', 'engineNumber']) {
    if (payload[field] !== undefined) {
      purchase.vehicleDetails[field] = String(payload[field] || '').trim();
    }
  }
  purchase.markModified('vehicleDetails');

  purchase.collectionInfo = purchase.collectionInfo || {};
  if (payload.expectedDate !== undefined) {
    purchase.collectionInfo.expectedDate = payload.expectedDate ? new Date(payload.expectedDate) : undefined;
  }
  for (const field of ['contactPerson', 'instructions', 'requiredDocuments']) {
    if (payload[field] !== undefined) {
      purchase.collectionInfo[field] = String(payload[field] || '').trim();
    }
  }
  purchase.markModified('collectionInfo');

  purchase.history.push({
    at: new Date(),
    actor,
    actorRole,
    action: 'handover_details_updated',
    fromStatus: purchase.status,
    toStatus: purchase.status,
    note: 'Vehicle identification or collection details updated',
  });

  await purchase.save();
  await audit({
    actor,
    action: 'purchase.handover_details_updated',
    targetType: 'Purchase',
    targetId: String(purchase._id),
    metadata: { chassisNumber: purchase.vehicleDetails.chassisNumber },
    ip,
  });
  return purchase;
}

/**
 * Phase 6.1: Dealer marks vehicle as delivered.
 * Dealer's action alone NEVER completes the purchase.
 */
async function dealerMarkDelivered(purchase, { actualDeliveryDate, actualDeliveryTime, handoverNotes = '', file = null, actor, ip = '' }) {
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (purchase.status === 'cancelled') throw ApiError.badRequest('Cannot deliver a cancelled purchase');
  if (purchase.status === 'completed' || purchase.delivery?.status === 'completed') {
    throw ApiError.badRequest('This purchase is already completed');
  }
  if (['buyer_confirmation_pending', 'dealer_marked_delivered'].includes(purchase.delivery?.status)) {
    throw ApiError.conflict('Delivery has already been marked by the dealer and is awaiting buyer confirmation');
  }
  if (purchase.delivery?.status === 'disputed') {
    throw ApiError.badRequest('This delivery is currently under dispute and requires admin resolution');
  }

  // Ensure advance payment (if invoiced) is verified before physical handover
  const advInvoice = await AdvanceInvoice.findOne({ purchase: purchase._id }).lean();
  if (advInvoice && advInvoice.paymentStatus !== 'verified') {
    throw ApiError.badRequest('Advance payment must be verified before marking the vehicle as delivered');
  }

  let receipt = { url: '', publicId: '', resourceType: 'image', originalName: '' };
  if (file) {
    const uploaded = await uploadBuffer(file.buffer, {
      folder: 'handover-receipts',
      resourceType: 'auto',
      originalName: file.originalname,
    });
    receipt = {
      url: uploaded.secure_url || uploaded.url || '',
      publicId: uploaded.public_id || '',
      resourceType: uploaded.resource_type || 'image',
      originalName: file.originalname || 'Handover receipt',
    };
  }

  const fromDelivery = purchase.delivery?.status || 'not_started';
  const now = new Date();
  purchase.delivery = purchase.delivery || {};
  purchase.delivery.status = 'buyer_confirmation_pending';
  purchase.delivery.dealerConfirmedAt = now;
  purchase.delivery.dealerConfirmedBy = actor;
  purchase.delivery.actualDeliveryDate = String(actualDeliveryDate || now.toISOString().slice(0, 10)).trim();
  purchase.delivery.actualDeliveryTime = String(actualDeliveryTime || now.toISOString().slice(11, 16)).trim();
  purchase.delivery.handoverNotes = String(handoverNotes || '').trim();
  if (receipt.url) purchase.delivery.handoverReceipt = receipt;

  purchase.delivery.history = purchase.delivery.history || [];
  purchase.delivery.history.push({
    at: now,
    actor,
    actorRole: 'dealer',
    action: 'dealer_marked_delivered',
    fromStatus: fromDelivery,
    toStatus: 'buyer_confirmation_pending',
    note: `Delivered on ${purchase.delivery.actualDeliveryDate} at ${purchase.delivery.actualDeliveryTime}`,
  });

  purchase.history.push({
    at: now,
    actor,
    actorRole: 'dealer',
    action: 'dealer_marked_delivered',
    fromStatus: purchase.status,
    toStatus: purchase.status,
    note: handoverNotes || 'Dealer marked vehicle as delivered; awaiting buyer confirmation',
  });

  await purchase.save();

  await audit({
    actor,
    action: 'purchase.dealer_marked_delivered',
    targetType: 'Purchase',
    targetId: String(purchase._id),
    metadata: {
      actualDeliveryDate: purchase.delivery.actualDeliveryDate,
      actualDeliveryTime: purchase.delivery.actualDeliveryTime,
    },
    ip,
  });

  await notify(purchase.buyer, {
    type: 'delivery_confirmation_requested',
    title: 'Confirm vehicle delivery',
    message: 'Your dealer has marked your vehicle as delivered. Has the dealer physically handed over your vehicle?',
    data: { purchase: String(purchase._id) },
    link: `/purchases/${purchase._id}`,
    email: true,
    dedupeKey: `delivery-confirm-req:${purchase._id}`,
  });

  await notifyAdmins({
    type: 'delivery_marked',
    title: 'Dealer marked vehicle delivered',
    message: `Dealer marked purchase ${purchase.purchaseReferenceId || String(purchase._id).slice(-8).toUpperCase()} as delivered. Awaiting buyer confirmation.`,
    data: { purchase: String(purchase._id) },
    link: '/admin/purchases',
  });

  return purchase;
}

/**
 * Phase 6.2 & 6.3: Buyer confirms physical receipt of the vehicle.
 * Marks purchase as Completed only when both confirmations match, no open
 * dispute exists, and required financial conditions are satisfied.
 */
async function buyerConfirmReceived(purchase, { note = '', actor, ip = '' }) {
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (purchase.status === 'cancelled') throw ApiError.badRequest('Cancelled purchases cannot be completed');
  if (purchase.delivery?.status !== 'buyer_confirmation_pending') {
    throw ApiError.badRequest('Buyer confirmation is only available after the dealer marks the vehicle as delivered');
  }
  if (!purchase.delivery?.dealerConfirmedAt) {
    throw ApiError.badRequest('Dealer delivery confirmation is missing');
  }

  const openDispute = await DeliveryDispute.exists({
    purchase: purchase._id,
    status: { $in: ['open', 'under_review', 'reopened'] },
  });
  if (openDispute) {
    throw ApiError.conflict('Cannot complete purchase while an unresolved delivery dispute exists');
  }

  const advInvoice = await AdvanceInvoice.findOne({ purchase: purchase._id }).lean();
  if (advInvoice && advInvoice.paymentStatus !== 'verified') {
    throw ApiError.badRequest('Advance payment verification is required before completing the purchase');
  }
  const pendingPayments = await PaymentRecord.exists({
    purchase: purchase._id,
    verificationStatus: 'pending_verification',
  });
  if (pendingPayments) {
    throw ApiError.badRequest('Pending payment verifications must be resolved before completing the purchase');
  }

  const now = new Date();
  const prevPurchaseStatus = purchase.status;
  purchase.delivery.status = 'completed';
  purchase.delivery.buyerConfirmedAt = now;
  purchase.delivery.buyerConfirmedBy = actor;
  purchase.delivery.buyerNote = String(note || '').trim();
  purchase.delivery.completedAt = now;
  purchase.delivery.history.push({
    at: now,
    actor,
    actorRole: 'buyer',
    action: 'buyer_confirmed_receipt',
    fromStatus: 'buyer_confirmation_pending',
    toStatus: 'completed',
    note: note || 'Buyer confirmed physical receipt of vehicle',
  });

  purchase.status = 'completed';
  purchase.history.push({
    at: now,
    actor,
    actorRole: 'buyer',
    action: 'purchase_completed',
    fromStatus: prevPurchaseStatus,
    toStatus: 'completed',
    note: 'Mutual delivery confirmation completed',
  });

  await purchase.save();
  await checkCompletion(await Group.findById(purchase.group));

  await audit({
    actor,
    action: 'purchase.completed',
    targetType: 'Purchase',
    targetId: String(purchase._id),
    metadata: { completedAt: now },
    ip,
  });

  const dealerUserId = await dealerUser(purchase.dealer);
  if (dealerUserId) {
    await notify(dealerUserId, {
      type: 'purchase_completed',
      title: 'Vehicle handover completed',
      message: `Buyer confirmed physical receipt for ${purchase.purchaseReferenceId || String(purchase._id).slice(-8).toUpperCase()}.`,
      data: { purchase: String(purchase._id) },
      link: `/dealer/purchases?purchase=${purchase._id}`,
    });
  }
  await notifyAdmins({
    type: 'purchase_completed',
    title: 'Purchase completed',
    message: `Mutual delivery confirmation completed for ${purchase.purchaseReferenceId || String(purchase._id).slice(-8).toUpperCase()}.`,
    data: { purchase: String(purchase._id) },
    link: '/admin/purchases',
  });

  return purchase;
}

/**
 * Phase 6.2 & 6.4: Buyer reports vehicle NOT received after dealer marked delivered.
 * Creates an open DeliveryDispute and flags the purchase for Admin review.
 */
async function buyerReportNotReceived(purchase, { statement, file = null, actor, ip = '' }) {
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (purchase.delivery?.status !== 'buyer_confirmation_pending') {
    throw ApiError.badRequest('Non-delivery can only be reported when delivery confirmation is pending');
  }
  const cleanStatement = String(statement || '').trim();
  if (cleanStatement.length < 5) {
    throw ApiError.badRequest('Please provide a clear explanation of why the vehicle was not received');
  }

  const existingOpen = await DeliveryDispute.findOne({
    purchase: purchase._id,
    status: { $in: ['open', 'under_review', 'reopened'] },
  });
  if (existingOpen) {
    throw ApiError.conflict('An active delivery dispute already exists for this purchase');
  }

  const evidence = [];
  if (file) {
    const uploaded = await uploadBuffer(file.buffer, {
      folder: 'delivery-disputes',
      resourceType: 'auto',
      originalName: file.originalname,
    });
    evidence.push({
      url: uploaded.secure_url || uploaded.url || '',
      publicId: uploaded.public_id || '',
      originalName: file.originalname || 'Dispute evidence',
      uploadedBy: actor,
      uploadedByRole: 'buyer',
      uploadedAt: new Date(),
    });
  }

  const year = new Date().getFullYear();
  const shortId = String(purchase._id).slice(-8).toUpperCase();
  const count = await DeliveryDispute.countDocuments({ purchase: purchase._id });
  const disputeRef = `DSP-${year}-${shortId}-${count + 1}`;
  const purchaseRef =
    purchase.purchaseReferenceId || `PUR-${year}-${shortId}`;

  const now = new Date();
  const dispute = await DeliveryDispute.create({
    disputeReferenceId: disputeRef,
    purchase: purchase._id,
    purchaseReferenceId: purchaseRef,
    group: purchase.group,
    buyer: purchase.buyer,
    dealer: purchase.dealer,
    status: 'open',
    buyerStatement: cleanStatement,
    buyerReportedAt: now,
    dealerStatement: purchase.delivery?.handoverNotes || '',
    dealerDeliverySnapshot: {
      actualDeliveryDate: purchase.delivery?.actualDeliveryDate || '',
      actualDeliveryTime: purchase.delivery?.actualDeliveryTime || '',
      handoverNotes: purchase.delivery?.handoverNotes || '',
      dealerConfirmedAt: purchase.delivery?.dealerConfirmedAt,
      handoverReceiptUrl: purchase.delivery?.handoverReceipt?.url || '',
    },
    evidence,
    history: [
      {
        at: now,
        actor,
        actorRole: 'buyer',
        action: 'dispute_opened',
        fromStatus: null,
        toStatus: 'open',
        note: cleanStatement,
      },
    ],
  });

  purchase.delivery.status = 'disputed';
  purchase.delivery.buyerNote = cleanStatement;
  purchase.delivery.history.push({
    at: now,
    actor,
    actorRole: 'buyer',
    action: 'buyer_reported_not_received',
    fromStatus: 'buyer_confirmation_pending',
    toStatus: 'disputed',
    note: `Dispute ${disputeRef}: ${cleanStatement}`,
  });
  purchase.history.push({
    at: now,
    actor,
    actorRole: 'buyer',
    action: 'delivery_disputed',
    fromStatus: purchase.status,
    toStatus: purchase.status,
    note: `Buyer reported vehicle not received (${disputeRef})`,
  });
  await purchase.save();

  await audit({
    actor,
    action: 'delivery_dispute.created',
    targetType: 'DeliveryDispute',
    targetId: String(dispute._id),
    metadata: { purchase: String(purchase._id), disputeReferenceId: disputeRef },
    ip,
  });

  await notifyAdmins({
    type: 'delivery_disputed',
    title: 'Delivery dispute opened',
    message: `Buyer reported vehicle not received for ${purchaseRef} (${disputeRef}). Admin review required.`,
    data: { purchase: String(purchase._id), dispute: String(dispute._id) },
    link: '/admin/purchases',
    email: true,
  });

  const dealerUserId = await dealerUser(purchase.dealer);
  if (dealerUserId) {
    await notify(dealerUserId, {
      type: 'delivery_disputed',
      title: 'Delivery disputed by buyer',
      message: `Buyer reported vehicle not received for ${purchaseRef}. An administrator will review the case.`,
      data: { purchase: String(purchase._id), dispute: String(dispute._id) },
      link: `/dealer/purchases?purchase=${purchase._id}`,
    });
  }

  return { purchase, dispute };
}

async function listDisputes({ status, page = 1, limit = 15 } = {}) {
  const filter = {};
  if (status) filter.status = status;
  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(50, Math.max(1, Number(limit) || 15));
  const [items, total] = await Promise.all([
    DeliveryDispute.find(filter)
      .populate('buyer', 'name email phone')
      .populate('dealer', 'businessName phone')
      .populate('purchase', 'purchaseReferenceId status delivery totalAmount')
      .sort({ createdAt: -1 })
      .skip((p - 1) * l)
      .limit(l)
      .lean(),
    DeliveryDispute.countDocuments(filter),
  ]);
  return { items, meta: { page: p, limit: l, total, totalPages: Math.ceil(total / l) || 1 } };
}

async function getDisputeById(disputeId) {
  return DeliveryDispute.findById(disputeId)
    .populate('buyer', 'name email phone cnicNumber')
    .populate('dealer', 'businessName phone address')
    .populate('purchase')
    .populate('resolution.resolvedBy', 'name email')
    .lean();
}

/**
 * Phase 6.4: Admin investigates and resolves a delivery dispute with a mandatory reason.
 */
async function resolveDispute({ disputeId, decision, reason, actor, ip = '' }) {
  const dispute = await DeliveryDispute.findById(disputeId);
  if (!dispute) throw ApiError.notFound('Delivery dispute not found');
  if (!['open', 'under_review', 'reopened'].includes(dispute.status)) {
    throw ApiError.badRequest('This dispute has already been resolved');
  }
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 5) {
    throw ApiError.badRequest('A detailed resolution reason is required');
  }
  if (!['uphold_buyer', 'uphold_dealer', 'reopen_handover', 'cancel_purchase'].includes(decision)) {
    throw ApiError.badRequest('Unsupported dispute resolution decision');
  }

  const purchase = await Purchase.findById(dispute.purchase);
  if (!purchase) throw ApiError.notFound('Associated purchase not found');

  const now = new Date();
  const fromDisputeStatus = dispute.status;
  let toDisputeStatus = 'resolved_buyer';
  if (decision === 'uphold_dealer') toDisputeStatus = 'resolved_dealer';
  if (decision === 'reopen_handover') toDisputeStatus = 'reopened';
  if (decision === 'cancel_purchase') toDisputeStatus = 'cancelled';

  dispute.status = toDisputeStatus;
  dispute.resolution = {
    decision,
    reason: cleanReason,
    resolvedBy: actor,
    resolvedAt: now,
  };
  dispute.history.push({
    at: now,
    actor,
    actorRole: 'admin',
    action: `dispute_${decision}`,
    fromStatus: fromDisputeStatus,
    toStatus: toDisputeStatus,
    note: cleanReason,
  });
  await dispute.save();

  const fromDelivery = purchase.delivery?.status;
  if (decision === 'uphold_dealer') {
    purchase.delivery.status = 'completed';
    purchase.delivery.completedAt = now;
    purchase.status = 'completed';
  } else if (decision === 'uphold_buyer' || decision === 'reopen_handover') {
    purchase.delivery.status = 'awaiting_collection';
    purchase.delivery.dealerConfirmedAt = undefined;
    purchase.delivery.dealerConfirmedBy = undefined;
  } else if (decision === 'cancel_purchase') {
    purchase.delivery.status = 'disputed';
    purchase.status = 'cancelled';
    purchase.cancelReason = `Dispute ${dispute.disputeReferenceId}: ${cleanReason}`;
    purchase.cancelledAt = now;
  }

  purchase.delivery.history.push({
    at: now,
    actor,
    actorRole: 'admin',
    action: `admin_dispute_${decision}`,
    fromStatus: fromDelivery,
    toStatus: purchase.delivery.status,
    note: cleanReason,
  });
  purchase.history.push({
    at: now,
    actor,
    actorRole: 'admin',
    action: `dispute_${decision}`,
    fromStatus: purchase.status,
    toStatus: purchase.status,
    note: cleanReason,
  });
  await purchase.save();

  await audit({
    actor,
    action: `delivery_dispute.${decision}`,
    targetType: 'DeliveryDispute',
    targetId: String(dispute._id),
    metadata: { purchase: String(purchase._id), decision, reason: cleanReason },
    ip,
  });

  await notify(purchase.buyer, {
    type: 'delivery_dispute_resolved',
    title: 'Delivery dispute reviewed',
    message: `Admin resolved dispute ${dispute.disputeReferenceId} (${decision.replace(/_/g, ' ')}): ${cleanReason}`,
    data: { purchase: String(purchase._id), dispute: String(dispute._id) },
    link: `/purchases/${purchase._id}`,
  });

  const dealerUserId = await dealerUser(purchase.dealer);
  if (dealerUserId) {
    await notify(dealerUserId, {
      type: 'delivery_dispute_resolved',
      title: 'Delivery dispute reviewed',
      message: `Admin resolved dispute ${dispute.disputeReferenceId} (${decision.replace(/_/g, ' ')}): ${cleanReason}`,
      data: { purchase: String(purchase._id), dispute: String(dispute._id) },
      link: `/dealer/purchases?purchase=${purchase._id}`,
    });
  }

  return { dispute, purchase };
}

module.exports = {
  updateHandoverDetails,
  dealerMarkDelivered,
  buyerConfirmReceived,
  buyerReportNotReceived,
  listDisputes,
  getDisputeById,
  resolveDispute,
};
