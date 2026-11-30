const Purchase = require('../models/Purchase');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const Dealer = require('../models/Dealer');
const User = require('../models/User');
const { uploadBuffer } = require('../config/cloudinary');
const { notify, notifyMany } = require('./notification.service');
const { isActiveMember, checkCompletion } = require('./group.service');
const { generateBillForPurchase } = require('./billing.service');
const ApiError = require('../utils/ApiError');

async function notifyAdmins(payload) {
  const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();
  await notifyMany(admins.map((a) => a._id), payload);
}

/** Buyer initiates an individual purchase against the group's selected offer. */
async function initiate({ group, offer, buyer, note = '' }) {
  if (group.isDeleted) {
    throw ApiError.badRequest('This group is no longer active');
  }
  if (group.status !== 'deal_selected') {
    throw ApiError.badRequest('Purchases can only be started after a deal is selected');
  }
  if (String(group.selectedOffer) !== String(offer._id)) {
    throw ApiError.badRequest('Only the selected offer can be purchased');
  }
  if (group.purchaseDeadline && group.purchaseDeadline.getTime() < Date.now()) {
    throw ApiError.badRequest('The purchase window for this group has closed');
  }
  if (!(await isActiveMember(group._id, buyer._id))) {
    throw ApiError.forbidden('Only active group members can make a purchase');
  }
  const existing = await Purchase.findOne({ group: group._id, buyer: buyer._id });
  if (existing) throw ApiError.conflict('You already have a purchase record for this group');

  const unitPrice = offer.finalPrice;
  const purchase = await Purchase.create({
    group: group._id,
    offer: offer._id,
    dealer: offer.dealer,
    buyer: buyer._id,
    vehicle: group.vehicle,
    unitPrice,
    totalAmount: unitPrice,
    status: 'pending_dealer_confirmation',
    dealerNote: note,
    purchaseDate: new Date(),
  });

  const dealer = await Dealer.findById(offer.dealer).populate('user', '_id').lean();
  if (dealer?.user) {
    await notify(dealer.user._id, {
      type: 'purchase_initiated',
      title: 'New purchase to confirm',
      message: `A buyer initiated a purchase for "${group.title}". Please confirm it.`,
      data: { purchase: String(purchase._id), group: String(group._id) },
      link: `/dealer/purchases`,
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
  return purchase;
}

/** Dealer confirms an initiated purchase. */
async function dealerConfirm(purchase, note) {
  if (purchase.status !== 'pending_dealer_confirmation') {
    throw ApiError.badRequest('This purchase cannot be confirmed in its current state');
  }
  purchase.status = 'confirmed';
  if (note) purchase.dealerNote = note;
  await purchase.save();
  await notify(purchase.buyer, {
    type: 'purchase_status',
    title: 'Purchase confirmed by dealer',
    message: 'Your dealer confirmed your purchase. Please upload proof of sale for admin verification.',
    data: { purchase: String(purchase._id) },
    link: `/purchases/${purchase._id}`,
    email: true,
  });
  return purchase;
}

/** Buyer uploads evidence (booking receipt / invoice). */
async function addEvidence(purchase, file, note) {
  if (!file) throw ApiError.badRequest('Please choose a file to upload');
  if (!['confirmed', 'evidence_submitted'].includes(purchase.status)) {
    throw ApiError.badRequest('Evidence can only be uploaded for a confirmed purchase');
  }
  const result = await uploadBuffer(file.buffer, {
    folder: 'purchase-evidence',
    resourceType: 'auto',
    originalName: file.originalname,
  });
  purchase.evidence.push({
    url: result.secure_url,
    publicId: result.public_id,
    resourceType: result.resource_type || 'image',
    originalName: file.originalname,
    note: note || '',
  });
  purchase.status = 'evidence_submitted';
  await purchase.save();
  await notifyAdmins({
    type: 'purchase_status',
    title: 'Purchase evidence submitted',
    message: 'A buyer submitted sale evidence awaiting verification.',
    data: { purchase: String(purchase._id) },
    link: `/admin/purchases`,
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

/** Admin moves a purchase through verification and, on success, raises a bill. */
async function adminSetStatus(purchase, status, note, adminId) {
  if (!['under_verification', 'verified'].includes(status)) {
    throw ApiError.badRequest('Unsupported verification status');
  }
  if (purchase.status === 'cancelled') {
    throw ApiError.badRequest('A cancelled purchase cannot be verified');
  }
  if (status === 'verified' && purchase.status === 'verified') {
    throw ApiError.badRequest('This purchase is already verified');
  }
  purchase.status = status;
  if (note) purchase.adminNote = note;

  if (status === 'verified') {
    purchase.verifiedBy = adminId;
    purchase.verifiedAt = new Date();
  }
  await purchase.save();

  if (status === 'verified') {
    await Dealer.updateOne({ _id: purchase.dealer }, { $inc: { totalVerifiedSales: 1 } });
    await generateBillForPurchase(purchase);
    await checkCompletion(await Group.findById(purchase.group));
    await notify(purchase.buyer, {
      type: 'purchase_verified',
      title: 'Purchase verified',
      message: 'Your purchase was verified. Thank you for buying through Wishlist.',
      data: { purchase: String(purchase._id) },
      link: `/purchases/${purchase._id}`,
      email: true,
    });
    const dealer = await Dealer.findById(purchase.dealer).populate('user', '_id').lean();
    if (dealer?.user) {
      await notify(dealer.user._id, {
        type: 'purchase_verified',
        title: 'Sale verified — invoice raised',
        message: 'A sale was verified and a success-fee invoice was added to your billing.',
        data: { purchase: String(purchase._id) },
        link: `/dealer/billing`,
        email: true,
      });
    }
  } else {
    await notify(purchase.buyer, {
      type: 'purchase_status',
      title: 'Verification in progress',
      message: 'An administrator is reviewing your purchase evidence.',
      data: { purchase: String(purchase._id) },
      link: `/purchases/${purchase._id}`,
    });
  }
  return purchase;
}

async function cancel(purchase, reason, actor) {
  if (purchase.status === 'verified') {
    throw ApiError.badRequest('A verified purchase cannot be cancelled');
  }
  if (purchase.status === 'cancelled') {
    throw ApiError.badRequest('This purchase is already cancelled');
  }
  purchase.status = 'cancelled';
  purchase.cancelReason = reason;
  purchase.cancelledAt = new Date();
  await purchase.save();
  await notify(purchase.buyer, {
    type: 'purchase_status',
    title: 'Purchase cancelled',
    message: `Your purchase was cancelled. Reason: ${reason}`,
    data: { purchase: String(purchase._id) },
    link: `/purchases/${purchase._id}`,
  });
  return purchase;
}

module.exports = { initiate, dealerConfirm, addEvidence, adminSetStatus, cancel, notifyAdmins };
