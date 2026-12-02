const Review = require('../models/Review');
const Report = require('../models/Report');
const Dealer = require('../models/Dealer');
const Vehicle = require('../models/Vehicle');
const Purchase = require('../models/Purchase');
const Group = require('../models/Group');
const DealerOffer = require('../models/DealerOffer');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { ok, created, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { notify } = require('../services/notification.service');
const { audit } = require('../utils/audit');

async function recomputeDealerRating(dealerId) {
  const [agg] = await Review.aggregate([
    { $match: { targetType: 'dealer', dealer: dealerId, status: 'approved' } },
    { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  await Dealer.updateOne(
    { _id: dealerId },
    { $set: { rating: { average: agg ? Math.round(agg.average * 10) / 10 : 0, count: agg ? agg.count : 0 } } }
  );
}

/* ------------------------------- reviews ------------------------------ */

const createReview = asyncHandler(async (req, res) => {
  if (req.user.role !== 'buyer') throw ApiError.forbidden('Only buyers can submit reviews');
  const { targetType, dealer, vehicle, group, rating, title, comment } = req.body;
  if (targetType === 'dealer' && !(await Dealer.exists({ _id: dealer }))) throw ApiError.notFound('Dealer not found');
  if (targetType === 'vehicle' && !(await Vehicle.exists({ _id: vehicle }))) throw ApiError.notFound('Vehicle not found');

  const dupFilter = { reviewer: req.user._id, targetType };
  if (targetType === 'dealer') dupFilter.dealer = dealer;
  else dupFilter.vehicle = vehicle;
  if (await Review.exists(dupFilter)) throw ApiError.conflict('You have already reviewed this item');

  const purchaseFilter = { buyer: req.user._id, status: 'verified' };
  if (targetType === 'dealer') purchaseFilter.dealer = dealer;
  else purchaseFilter.vehicle = vehicle;
  if (group) purchaseFilter.group = group;
  const verifiedPurchase = await Purchase.findOne(purchaseFilter).select('dealer group').sort({ verifiedAt: -1 }).lean();
  const relatedDealer = targetType === 'dealer' ? dealer : verifiedPurchase?.dealer;
  const relatedGroup = group || verifiedPurchase?.group;

  const review = await Review.create({
    reviewer: req.user._id,
    targetType,
    dealer: relatedDealer,
    vehicle: targetType === 'vehicle' ? vehicle : undefined,
    group: relatedGroup,
    rating,
    title: title || '',
    comment,
    verifiedPurchase: Boolean(verifiedPurchase),
    status: 'pending',
  });

  if (relatedDealer) {
    const d = await Dealer.findById(relatedDealer).populate('user', '_id').lean();
    if (d?.user) {
      await notify(d.user._id, {
        type: 'review_received',
        title: 'New review received',
        message: targetType === 'vehicle'
          ? 'A buyer submitted a vehicle review related to your verified sale. It will appear once approved by an administrator.'
          : 'A buyer submitted a review. It will appear once approved by an administrator.',
        data: { review: String(review._id) },
        link: '/dealer/reviews',
      });
    }
  }
  return created(res, { review }, 'Review submitted for moderation');
});

const listTargetReviews = asyncHandler(async (req, res) => {
  const { targetType, targetId } = req.params;
  const filter = { targetType, status: 'approved' };
  if (targetType === 'dealer') {
    if (!(await Dealer.exists({ _id: targetId }))) throw ApiError.notFound('Dealer not found');
    filter.dealer = targetId;
  } else {
    if (!(await Vehicle.exists({ _id: targetId }))) throw ApiError.notFound('Vehicle not found');
    filter.vehicle = targetId;
  }
  const items = await Review.find(filter).populate('reviewer', 'name avatar').sort({ createdAt: -1 }).lean();
  return ok(res, { items });
});

const myReviews = asyncHandler(async (req, res) => {
  const items = await Review.find({ reviewer: req.user._id })
    .populate('dealer', 'businessName')
    .populate('vehicle', 'model variant')
    .sort({ createdAt: -1 })
    .lean();
  return ok(res, { items });
});

const moderateReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) throw ApiError.notFound('Review not found');
  if (!['approved', 'rejected'].includes(req.body.status)) throw ApiError.badRequest('Invalid moderation status');
  review.status = req.body.status;
  review.moderatedBy = req.user._id;
  review.moderatedAt = new Date();
  review.rejectionReason = req.body.reason || '';
  await review.save();
  if (review.targetType === 'dealer') await recomputeDealerRating(review.dealer);
  await audit({
    actor: req.user._id,
    action: `review.${req.body.status}`,
    targetType: 'Review',
    targetId: String(review._id),
    ip: req.ip,
  });
  if (review.dealer) {
    const d = await Dealer.findById(review.dealer).populate('user', '_id').lean();
    if (d?.user) {
      await notify(d.user._id, {
        type: 'review_received',
        title: req.body.status === 'approved' ? 'Review approved' : 'Review update',
        message:
          req.body.status === 'approved'
            ? `A buyer ${review.targetType === 'vehicle' ? 'vehicle ' : ''}review was approved and is now visible.`
            : `A review was not approved: ${review.rejectionReason || 'did not meet guidelines'}`,
        data: { review: String(review._id) },
        link: '/dealer/reviews',
      });
    }
  }
  return ok(res, { review }, 'Review moderated');
});

const pendingReviews = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const page = q.page || 1;
  const limit = q.limit || 12;
  const filter = {};
  if (['pending', 'approved', 'rejected'].includes(q.status)) filter.status = q.status;
  if (q.search) {
    const search = String(q.search).trim();
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: regex }, { comment: regex }, { rejectionReason: regex }];
    }
  }
  const [items, total] = await Promise.all([
    Review.find(filter)
      .populate('reviewer', 'name email')
      .populate('dealer', 'businessName')
      .populate('vehicle', 'model variant')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Review.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
});

const reviewDetails = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id)
    .populate('reviewer', 'name email')
    .populate('dealer', 'businessName')
    .populate('vehicle', 'model variant')
    .populate('moderatedBy', 'name')
    .lean();
  if (!review) throw ApiError.notFound('Review not found');
  return ok(res, { review });
});

const updateReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) throw ApiError.notFound('Review not found');
  if (req.body.rating !== undefined) review.rating = req.body.rating;
  if (req.body.title !== undefined) review.title = req.body.title;
  if (req.body.comment !== undefined) review.comment = req.body.comment;
  await review.save();
  if (review.targetType === 'dealer' && review.dealer) await recomputeDealerRating(review.dealer);
  await audit({
    actor: req.user._id,
    action: 'review.updated',
    targetType: 'Review',
    targetId: String(review._id),
    ip: req.ip,
  });
  return ok(res, { review }, 'Review updated');
});

const deleteReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) throw ApiError.notFound('Review not found');
  const dealerId = review.targetType === 'dealer' ? review.dealer : null;
  await review.deleteOne();
  if (dealerId) await recomputeDealerRating(dealerId);
  await audit({
    actor: req.user._id,
    action: 'review.deleted',
    targetType: 'Review',
    targetId: String(review._id),
    ip: req.ip,
  });
  return ok(res, {}, 'Review deleted');
});

/* ------------------------------- reports ------------------------------ */

const createReport = asyncHandler(async (req, res) => {
  const targetModels = { dealer: Dealer, vehicle: Vehicle, group: Group, offer: DealerOffer, purchase: Purchase, user: User };
  const TargetModel = targetModels[req.body.targetType];
  if (!TargetModel || !(await TargetModel.exists({ _id: req.body.targetId }))) {
    throw ApiError.notFound(`${req.body.targetType} not found`);
  }
  const existing = await Report.exists({
    reporter: req.user._id,
    targetType: req.body.targetType,
    targetId: req.body.targetId,
    status: { $in: ['open', 'investigating'] },
  });
  if (existing) throw ApiError.conflict('You already have an open report for this item');
  const report = await Report.create({ reporter: req.user._id, ...req.body });
  return created(res, { report }, 'Report submitted. Our team will review it.');
});

const myReports = asyncHandler(async (req, res) => {
  const items = await Report.find({ reporter: req.user._id }).sort({ createdAt: -1 }).lean();
  return ok(res, { items });
});

const listReports = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.search) {
    const search = String(q.search).trim();
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ targetType: regex }, { reason: regex }, { description: regex }, { resolution: regex }];
    }
  }
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    Report.find(filter).populate('reporter', 'name email').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Report.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
});

const updateReport = asyncHandler(async (req, res) => {
  const report = await Report.findById(req.params.id);
  if (!report) throw ApiError.notFound('Report not found');
  report.status = req.body.status;
  report.handledBy = req.user._id;
  if (req.body.reason !== undefined) report.resolution = req.body.reason;
  if (['resolved', 'dismissed'].includes(req.body.status)) report.resolvedAt = new Date();
  else report.resolvedAt = undefined;
  await report.save();
  await audit({ actor: req.user._id, action: `report.${req.body.status}`, targetType: 'Report', targetId: String(report._id), ip: req.ip });
  const reporter = await User.findById(report.reporter).select('role').lean();
  await notify(report.reporter, {
    type: 'report_update',
    title: 'Your report was updated',
    message: `Report status: ${req.body.status}. ${report.resolution || ''}`.trim(),
    data: { report: String(report._id) },
    // Buyers can see their reports on the reviews page; other roles have no
    // reports view, so send them back to their inbox instead of a dead route.
    link: reporter?.role === 'buyer' ? '/app/reviews' : '/notifications',
  });
  return ok(res, { report }, 'Report updated');
});

const deleteReport = asyncHandler(async (req, res) => {
  const report = await Report.findById(req.params.id);
  if (!report) throw ApiError.notFound('Report not found');
  await report.deleteOne();
  await audit({
    actor: req.user._id,
    action: 'report.deleted',
    targetType: 'Report',
    targetId: String(report._id),
    ip: req.ip,
  });
  return ok(res, {}, 'Report deleted');
});

module.exports = {
  createReview,
  listTargetReviews,
  myReviews,
  moderateReview,
  pendingReviews,
  reviewDetails,
  updateReview,
  deleteReview,
  createReport,
  myReports,
  listReports,
  updateReport,
  deleteReport,
};
