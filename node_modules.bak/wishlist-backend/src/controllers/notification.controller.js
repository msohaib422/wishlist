const Notification = require('../models/Notification');
const { ok, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { markRead, markAllRead } = require('../services/notification.service');
const ApiError = require('../utils/ApiError');

const list = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = { recipient: req.user._id };
  if (q.unread === true || q.unread === 'true') filter.read = false;
  const page = q.page || 1;
  const limit = q.limit || 20;
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipient: req.user._id, read: false }),
  ]);
  return paginated(res, { items, page, limit, total, unreadCount });
});

const unreadCount = asyncHandler(async (req, res) => {
  const count = await Notification.countDocuments({ recipient: req.user._id, read: false });
  return ok(res, { count });
});

const readOne = asyncHandler(async (req, res) => {
  const doc = await markRead(req.params.id, req.user._id);
  if (!doc) throw ApiError.notFound('Notification not found');
  return ok(res, { notification: doc });
});

const readAll = asyncHandler(async (req, res) => {
  await markAllRead(req.user._id);
  return ok(res, null, 'All notifications marked as read');
});

const remove = asyncHandler(async (req, res) => {
  const doc = await Notification.findOneAndDelete({ _id: req.params.id, recipient: req.user._id });
  if (!doc) throw ApiError.notFound('Notification not found');
  return ok(res, null, 'Notification removed');
});

module.exports = { list, unreadCount, readOne, readAll, remove };
