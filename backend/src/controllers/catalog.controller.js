const Manufacturer = require('../models/Manufacturer');
const Vehicle = require('../models/Vehicle');
const ApiError = require('../utils/ApiError');
const { ok, created, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { audit } = require('../utils/audit');

/* ---------------------------- manufacturers --------------------------- */

const listManufacturers = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.featured === true || req.query.featured === 'true') filter.isFeatured = true;
  if (!req.user || req.user.role !== 'admin') filter.isActive = true;
  const items = await Manufacturer.find(filter).sort({ isFeatured: -1, name: 1 }).lean();
  return ok(res, { items });
});

const createManufacturer = asyncHandler(async (req, res) => {
  const doc = await Manufacturer.create(req.body);
  await audit({ actor: req.user._id, action: 'manufacturer.create', targetType: 'Manufacturer', targetId: String(doc._id), ip: req.ip });
  return created(res, doc, 'Manufacturer created');
});

const updateManufacturer = asyncHandler(async (req, res) => {
  const doc = await Manufacturer.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!doc) throw ApiError.notFound('Manufacturer not found');
  await audit({ actor: req.user._id, action: 'manufacturer.update', targetType: 'Manufacturer', targetId: String(doc._id), ip: req.ip });
  return ok(res, doc, 'Manufacturer updated');
});

const deleteManufacturer = asyncHandler(async (req, res) => {
  const doc = await Manufacturer.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
  if (!doc) throw ApiError.notFound('Manufacturer not found');
  await audit({ actor: req.user._id, action: 'manufacturer.deactivate', targetType: 'Manufacturer', targetId: String(doc._id), ip: req.ip });
  return ok(res, doc, 'Manufacturer deactivated');
});

/* ------------------------------- vehicles ------------------------------ */

const VEHICLE_SORT = {
  newest: { createdAt: -1 },
  price_asc: { exShowroomPrice: 1 },
  price_desc: { exShowroomPrice: -1 },
  popular: { isPopular: -1, isFeatured: -1, createdAt: -1 },
};

const listVehicles = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = {};
  if (!req.user || req.user.role !== 'admin') filter.isActive = true;
  if (q.manufacturer) filter.manufacturer = q.manufacturer;
  if (q.bodyType) filter.bodyType = q.bodyType;
  if (q.fuelType) filter.fuelType = q.fuelType;
  if (q.transmission) filter.transmission = q.transmission;
  if (q.seats) filter.seats = { $gte: q.seats };
  if (q.featured === true || q.featured === 'true') filter.isFeatured = true;
  if (q.minPrice || q.maxPrice) {
    filter.exShowroomPrice = {};
    if (q.minPrice) filter.exShowroomPrice.$gte = q.minPrice;
    if (q.maxPrice) filter.exShowroomPrice.$lte = q.maxPrice;
  }
  if (q.search) {
    const regex = new RegExp(String(q.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ model: regex }, { variant: regex }, { engine: regex }];
  }

  const page = q.page || 1;
  const limit = q.limit || 12;
  const [items, total] = await Promise.all([
    Vehicle.find(filter)
      .populate('manufacturer', 'name logo country')
      .sort(VEHICLE_SORT[q.sort] || VEHICLE_SORT.newest)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Vehicle.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
});

const getVehicle = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id).populate('manufacturer', 'name logo country').lean();
  if (!vehicle || (!vehicle.isActive && (!req.user || req.user.role !== 'admin'))) {
    throw ApiError.notFound('Vehicle not found');
  }
  return ok(res, { vehicle });
});

const createVehicle = asyncHandler(async (req, res) => {
  const doc = await Vehicle.create(req.body);
  await audit({ actor: req.user._id, action: 'vehicle.create', targetType: 'Vehicle', targetId: String(doc._id), ip: req.ip });
  return created(res, doc, 'Vehicle created');
});

const updateVehicle = asyncHandler(async (req, res) => {
  const doc = await Vehicle.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!doc) throw ApiError.notFound('Vehicle not found');
  await audit({ actor: req.user._id, action: 'vehicle.update', targetType: 'Vehicle', targetId: String(doc._id), ip: req.ip });
  return ok(res, doc, 'Vehicle updated');
});

const deleteVehicle = asyncHandler(async (req, res) => {
  const doc = await Vehicle.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
  if (!doc) throw ApiError.notFound('Vehicle not found');
  await audit({ actor: req.user._id, action: 'vehicle.deactivate', targetType: 'Vehicle', targetId: String(doc._id), ip: req.ip });
  return ok(res, doc, 'Vehicle deactivated');
});

module.exports = {
  listManufacturers,
  createManufacturer,
  updateManufacturer,
  deleteManufacturer,
  listVehicles,
  getVehicle,
  createVehicle,
  updateVehicle,
  deleteVehicle,
};
