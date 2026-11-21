const Manufacturer = require('../models/Manufacturer');
const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const ApiError = require('../utils/ApiError');
const { ok, created, paginated } = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { audit } = require('../utils/audit');

/* ---------------------------- manufacturers --------------------------- */

const listManufacturers = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = {};
  if (q.featured === true || q.featured === 'true') filter.isFeatured = true;
  if (q.status === 'featured') filter.isFeatured = true;
  if (q.status === 'active') filter.isActive = true;
  if (q.status === 'inactive') filter.isActive = false;
  if (q.search) {
    const regex = new RegExp(String(q.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { country: regex }];
  }
  if (!req.user || req.user.role !== 'admin') filter.isActive = true;
  const page = Number(q.page) || 1;
  const limit = Number(q.limit) || 12;
  const [items, total] = await Promise.all([
    Manufacturer.find(filter).sort({ isFeatured: -1, name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Manufacturer.countDocuments(filter),
  ]);
  return paginated(res, { items, page, limit, total });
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

const normalizeVehicle = async (items) => {
  const ids = items
    .map((v) => v.manufacturer)
    .filter((m) => m && mongoose.Types.ObjectId.isValid(m));
  const manufacturers = ids.length
    ? await Manufacturer.find({ _id: { $in: ids } }).select('name logo country').lean()
    : [];
  const mfrMap = new Map(manufacturers.map((m) => [String(m._id), m]));
  const stringNames = items
    .map((v) => (typeof v.manufacturer === 'string' ? v.manufacturer.trim() : null))
    .filter(Boolean);
  const nameMatches = stringNames.length
    ? await Manufacturer.find({ name: { $in: stringNames } }).select('name logo country').lean()
    : [];
  const nameMap = new Map(nameMatches.map((m) => [m.name.toLowerCase(), m]));
  return items.map((v) => {
    const m = v.manufacturer;
    let manufacturer = null;
    if (m && mongoose.Types.ObjectId.isValid(m)) {
      const doc = mfrMap.get(String(m));
      manufacturer = doc ? { _id: doc._id, name: doc.name, logo: doc.logo, country: doc.country } : null;
    } else if (typeof m === 'string' && m.trim()) {
      const doc = nameMap.get(m.trim().toLowerCase());
      manufacturer = doc ? { _id: doc._id, name: doc.name, logo: doc.logo, country: doc.country } : { name: m.trim() };
    } else if (m && typeof m === 'object') {
      manufacturer = m;
    }
    return { ...v, manufacturer };
  });
};

const listVehicles = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const filter = {};
  if (!req.user || req.user.role !== 'admin') filter.isActive = true;
  if (q.status === 'active') filter.isActive = true;
  if (q.status === 'inactive') filter.isActive = false;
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
      .sort(VEHICLE_SORT[q.sort] || VEHICLE_SORT.newest)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Vehicle.countDocuments(filter),
  ]);
  const normalized = await normalizeVehicle(items);
  return paginated(res, { items: normalized, page, limit, total });
});

const getVehicle = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id).lean();
  if (!vehicle || (!vehicle.isActive && (!req.user || req.user.role !== 'admin'))) {
    throw ApiError.notFound('Vehicle not found');
  }
  const [normalized] = await normalizeVehicle([vehicle]);
  return ok(res, { vehicle: normalized });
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
