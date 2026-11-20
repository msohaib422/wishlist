const DealerBilling = require('../models/DealerBilling');
const { ok, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');

const myBills = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = { dealer: req.dealer._id };
  if (q.status) filter.status = q.status;
  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total, stats] = await Promise.all([
    DealerBilling.find(filter)
      .populate('group', 'title')
      .populate('purchase', 'totalAmount status')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    DealerBilling.countDocuments(filter),
    DealerBilling.aggregate([
      { $match: { dealer: req.dealer._id } },
      {
        $group: {
          _id: null,
          totalBilled: { $sum: '$successFee' },
          totalPaid: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, '$successFee', 0] } },
          outstanding: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, '$successFee', 0] } },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);
  return paginated(res, { items, page, limit, total, stats: stats[0] || { totalBilled: 0, totalPaid: 0, outstanding: 0, count: 0 } });
});

module.exports = { myBills };
