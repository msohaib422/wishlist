const Wishlist = require('../models/Wishlist');
const Vehicle = require('../models/Vehicle');
const ApiError = require('../utils/ApiError');
const { ok, created } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');

const list = asyncHandler(async (req, res) => {
  const items = await Wishlist.find({ user: req.user._id })
    .populate({ path: 'vehicle', populate: { path: 'manufacturer', select: 'name logo' } })
    .sort({ createdAt: -1 })
    .lean();
  return ok(res, { items, count: items.length });
});

const add = asyncHandler(async (req, res) => {
  const { vehicle, note } = req.body;
  const exists = await Vehicle.exists({ _id: vehicle, isActive: true });
  if (!exists) throw ApiError.notFound('Vehicle not found');

  const existing = await Wishlist.findOne({ user: req.user._id, vehicle });
  if (existing) {
    if (note !== undefined) existing.note = note;
    await existing.save();
    return ok(res, { item: existing }, 'Already in your wishlist');
  }
  const item = await Wishlist.create({ user: req.user._id, vehicle, note: note || '' });
  return created(res, { item }, 'Added to wishlist');
});

const remove = asyncHandler(async (req, res) => {
  const item = await Wishlist.findOneAndDelete({ user: req.user._id, vehicle: req.params.id });
  if (!item) throw ApiError.notFound('Wishlist item not found');
  return ok(res, null, 'Removed from wishlist');
});

const check = asyncHandler(async (req, res) => {
  const item = await Wishlist.exists({ user: req.user._id, vehicle: req.params.id });
  return ok(res, { saved: Boolean(item) });
});

module.exports = { list, add, remove, check };
