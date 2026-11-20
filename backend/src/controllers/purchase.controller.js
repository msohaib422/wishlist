const Purchase = require('../models/Purchase');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const Dealer = require('../models/Dealer');
const { destroyFile } = require('../config/cloudinary');
const ApiError = require('../utils/ApiError');
const { ok, created, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const purchaseService = require('../services/purchase.service');

const POPULATE = [
  { path: 'group', select: 'title status targetSize memberCount' },
  { path: 'offer', select: 'finalPrice onRoadPrice deliveryDays status' },
  { path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } },
  { path: 'dealer', select: 'businessName rating address', populate: { path: 'user', select: 'name' } },
];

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
  });
  return created(res, { purchase }, 'Purchase initiated');
});

const myPurchases = asyncHandler(async (req, res) => {
  const items = await Purchase.find({ buyer: req.user._id }).populate(POPULATE).sort({ createdAt: -1 }).lean();
  return ok(res, { items });
});

const getById = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id).populate(POPULATE).populate('buyer', 'name email phone').lean();
  if (!purchase) throw ApiError.notFound('Purchase not found');
  const isBuyer = String(purchase.buyer._id) === String(req.user._id);
  const isAdmin = req.user.role === 'admin';
  let isDealer = false;
  if (req.user.role === 'dealer') {
    const dealer = await Dealer.findOne({ user: req.user._id }).lean();
    isDealer = Boolean(dealer && String(dealer._id) === String(purchase.dealer._id));
  }
  if (!isBuyer && !isAdmin && !isDealer) throw ApiError.forbidden('You cannot view this purchase');
  return ok(res, { purchase });
});

const addEvidence = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (String(purchase.buyer) !== String(req.user._id)) throw ApiError.forbidden('Only the buyer can upload evidence');
  const purchaseWithEvidence = await purchaseService.addEvidence(purchase, req.file, req.body.note);
  return created(res, { purchase: purchaseWithEvidence }, 'Evidence uploaded');
});

const dealerPurchases = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = { dealer: req.dealer._id };
  if (q.status) filter.status = q.status;
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    Purchase.find(filter).populate(POPULATE).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Purchase.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
});

const dealerConfirm = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (String(purchase.dealer) !== String(req.dealer._id)) throw ApiError.forbidden('This purchase does not belong to your dealership');
  const updated = await purchaseService.dealerConfirm(purchase, req.body.note);
  return ok(res, { purchase: updated }, 'Purchase confirmed');
});

const adminList = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.search) {
    filter.$or = [{ _id: new RegExp(`^${String(q.search).slice(0, 24)}`, 'i') }];
  }
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    Purchase.find(filter).populate(POPULATE).populate('buyer', 'name email').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Purchase.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
});

const adminSetStatus = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  const updated = await purchaseService.adminSetStatus(purchase, req.body.status, req.body.note, req.user._id);
  await require('../utils/audit').audit({
    actor: req.user._id,
    action: `purchase.${req.body.status}`,
    targetType: 'Purchase',
    targetId: String(purchase._id),
    metadata: { note: req.body.note },
    ip: req.ip,
  });
  return ok(res, { purchase: updated }, 'Purchase status updated');
});

const cancel = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  const isBuyer = String(purchase.buyer) === String(req.user._id);
  const isAdmin = req.user.role === 'admin';
  if (!isBuyer && !isAdmin) throw ApiError.forbidden('You cannot cancel this purchase');
  const updated = await purchaseService.cancel(purchase, req.body.reason, req.user);
  return ok(res, { purchase: updated }, 'Purchase cancelled');
});

/** Remove a mistakenly uploaded evidence file (buyer, before verification). */
const removeEvidence = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) throw ApiError.notFound('Purchase not found');
  if (String(purchase.buyer) !== String(req.user._id)) throw ApiError.forbidden('Only the buyer can remove evidence');
  if (['verified', 'under_verification', 'cancelled'].includes(purchase.status)) {
    throw ApiError.badRequest('Evidence can no longer be removed');
  }
  const evidence = purchase.evidence.id(req.params.evidenceId);
  if (!evidence) throw ApiError.notFound('Evidence not found');
  await destroyFile(evidence.publicId, evidence.resourceType);
  evidence.deleteOne();
  if (!purchase.evidence.length) purchase.status = 'confirmed';
  await purchase.save();
  return ok(res, { purchase }, 'Evidence removed');
});

module.exports = {
  initiate,
  myPurchases,
  getById,
  addEvidence,
  dealerPurchases,
  dealerConfirm,
  adminList,
  adminSetStatus,
  cancel,
  removeEvidence,
};
