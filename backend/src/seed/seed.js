/**
 * Idempotent development seed. Run with: npm run seed
 * Creates an admin, manufacturers, vehicles, sample buyers, a verified dealer,
 * and groups in several lifecycle states so every UI can be explored.
 */
const bcrypt = require('bcryptjs');
const connectDB = require('../config/db');
const logger = require('../utils/logger');
const { ensureDefaults, setSettings } = require('../services/settings.service');

const User = require('../models/User');
const Dealer = require('../models/Dealer');
const Manufacturer = require('../models/Manufacturer');
const Vehicle = require('../models/Vehicle');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');
const Purchase = require('../models/Purchase');
const Notification = require('../models/Notification');

const IMG = {
  hatch: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=1200&q=80',
  sedan: 'https://images.unsplash.com/photo-1590362891991-f776e747a588?auto=format&fit=crop&w=1200&q=80',
  suv: 'https://images.unsplash.com/photo-1519641471654-76ce0107ad1b?auto=format&fit=crop&w=1200&q=80',
  ev: 'https://images.unsplash.com/photo-1560958089-b8a1929cea89?auto=format&fit=crop&w=1200&q=80',
  luxury: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80',
};

async function seed() {
  await connectDB();
  logger.info('Seed: connected');
  await ensureDefaults();
  logger.info('Seed: defaults ensured');
  await setSettings(
    [
      { key: 'successFeePercent', value: 5 },
      { key: 'quoteWindowDays', value: 3 },
      { key: 'voteWindowDays', value: 3 },
      { key: 'purchaseWindowDays', value: 7 },
    ],
    null
  );
  logger.info('Seed: settings written');

  // findOneAndUpdate does not run the model's pre('save') hash hook — hash explicitly.
  const [adminHash, buyerHash, dealerHash] = await Promise.all([
    bcrypt.hash(process.env.ADMIN_PASSWORD || 'Admin@1234', 12),
    bcrypt.hash('Buyer@1234', 12),
    bcrypt.hash('Dealer@1234', 12),
  ]);

  const adminEmail = process.env.ADMIN_EMAIL || 'admin@wishlist.in';
  const admin = await User.findOneAndUpdate(
    { email: adminEmail },
    {
      $setOnInsert: {
        name: 'Platform Admin',
        email: adminEmail,
        password: adminHash,
        role: 'admin',
        emailVerified: true,
        city: 'Mumbai',
        state: 'Maharashtra',
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  logger.info(`Admin ready: ${admin.email} / ${process.env.ADMIN_PASSWORD || 'Admin@1234'}`);

  const manufacturers = [
    ['Maruti Suzuki', 'India', true],
    ['Hyundai', 'South Korea', true],
    ['Tata Motors', 'India', true],
    ['Mahindra', 'India', true],
    ['Honda', 'Japan', false],
    ['Toyota', 'Japan', true],
    ['Kia', 'South Korea', false],
    ['BYD', 'China', false],
  ];
  for (const [name, country, isFeatured] of manufacturers) {
    await Manufacturer.updateOne({ name }, { $setOnInsert: { name, country, isFeatured, isActive: true } }, { upsert: true });
  }
  logger.info('Seed: manufacturers written');
  const m = {};
  for (const doc of await Manufacturer.find({})) m[doc.name] = doc._id;

  const vehicles = [
    ['Maruti Suzuki', 'Swift', 'VXI', 2024, 'Hatchback', 'Petrol', 'Manual', 875000, IMG.hatch, true],
    ['Maruti Suzuki', 'Baleno', 'Alpha', 2024, 'Hatchback', 'Petrol', 'AMT', 965000, IMG.hatch, false],
    ['Hyundai', 'Creta', 'SX(O)', 2024, 'SUV', 'Petrol', 'Automatic', 1690000, IMG.suv, true],
    ['Hyundai', 'Verna', 'SX', 2024, 'Sedan', 'Petrol', 'Automatic', 1480000, IMG.sedan, false],
    ['Tata Motors', 'Nexon', 'Accomplished', 2024, 'SUV', 'Diesel', 'Manual', 1450000, IMG.suv, true],
    ['Tata Motors', 'Punch', 'Accomplished', 2024, 'SUV', 'Petrol', 'AMT', 1120000, IMG.suv, false],
    ['Mahindra', 'XUV700', 'AX7 L', 2024, 'SUV', 'Diesel', 'Automatic', 2350000, IMG.luxury, true],
    ['Honda', 'City', 'ZX', 2024, 'Sedan', 'Petrol', 'Automatic', 1640000, IMG.sedan, false],
    ['Toyota', 'Innova Hycross', 'GX', 2024, 'MUV', 'Hybrid', 'Automatic', 1980000, IMG.luxury, true],
    ['BYD', 'Atto 3', 'Dynamic', 2024, 'SUV', 'Electric', 'Automatic', 2490000, IMG.ev, true],
  ];
  for (const [man, model, variant, year, bodyType, fuelType, transmission, price, img, featured] of vehicles) {
    await Vehicle.updateOne(
      { manufacturer: m[man], model, variant, year },
      {
        $setOnInsert: {
          manufacturer: m[man],
          model,
          variant,
          year,
          bodyType,
          fuelType,
          transmission,
          exShowroomPrice: price,
          seats: bodyType === 'MUV' ? 7 : 5,
          engine: '1.5 L',
          mileage: fuelType === 'Electric' ? '521 km/charge' : '17 km/l',
          power: '118 bhp',
          colors: ['White', 'Silver', 'Black'],
          features: ['ABS', 'Airbags', 'Touchscreen', 'Reverse Camera'],
          images: [{ url: img, publicId: '' }],
          isFeatured: featured,
          isPopular: featured,
          isActive: true,
        },
      },
      { upsert: true }
    );
  }
  logger.info('Manufacturers and vehicles seeded');

  // Buyers
  const buyers = [];
  for (const [name, email, city, state] of [
    ['Aarav Sharma', 'aarav@example.com', 'Mumbai', 'Maharashtra'],
    ['Priya Nair', 'priya@example.com', 'Mumbai', 'Maharashtra'],
    ['Rahul Verma', 'rahul@example.com', 'Pune', 'Maharashtra'],
    ['Sneha Iyer', 'sneha@example.com', 'Mumbai', 'Maharashtra'],
    ['Vikram Patil', 'vikram@example.com', 'Nashik', 'Maharashtra'],
    ['Ananya Rao', 'ananya@example.com', 'Mumbai', 'Maharashtra'],
  ]) {
    const u = await User.findOneAndUpdate(
      { email },
      { $setOnInsert: { name, email, password: buyerHash, role: 'buyer', city, state, emailVerified: true } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    buyers.push(u);
  }

  // Verified dealer
  const dealerUser = await User.findOneAndUpdate(
    { email: 'dealer@example.com' },
    {
      $setOnInsert: {
        name: 'Metro Motors',
        email: 'dealer@example.com',
        password: dealerHash,
        role: 'dealer',
        phone: '9876543210',
        city: 'Mumbai',
        state: 'Maharashtra',
        emailVerified: true,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  const dealer = await Dealer.findOneAndUpdate(
    { user: dealerUser._id },
    {
      $set: {
        businessName: 'Metro Motors',
        businessType: 'Authorized Dealer',
        phone: '9876543210',
        address: { line1: '12, Western Express Highway', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        serviceAreas: ['Mumbai', 'Pune'],
        verificationStatus: 'verified',
        reviewedAt: new Date(),
      },
      $setOnInsert: { documents: [] },
    },
    { upsert: true, new: true }
  );
  logger.info('Sample users and dealer ready');

  // Groups in different states
  const creta = await Vehicle.findOne({ model: 'Creta' });
  const nexon = await Vehicle.findOne({ model: 'Nexon' });
  const atto = await Vehicle.findOne({ model: 'Atto 3' });

  async function makeGroup(vehicle, title, creator, members, status, extra = {}) {
    let group = await Group.findOne({ title });
    if (!group) {
      group = await Group.create({
        vehicle: vehicle._id,
        createdBy: creator._id,
        title,
        description: 'Group buy coordinated on Wishlist for a better collective price.',
        targetSize: 5,
        memberCount: members.length + 1,
        city: 'Mumbai',
        state: 'Maharashtra',
        joinDeadline: new Date(Date.now() + 7 * 86400000),
        status,
        ...extra,
      });
      await GroupMember.create({ group: group._id, user: creator._id, role: 'creator', status: 'active' });
      for (const u of members) {
        if (String(u._id) === String(creator._id)) continue;
        await GroupMember.create({ group: group._id, user: u._id, role: 'member', status: 'active' });
      }
    }
    return group;
  }

  const g1 = await makeGroup(creta, 'Creta SX(O) group buy — Mumbai', buyers[0], buyers.slice(1, 5), 'forming');
  const g2 = await makeGroup(nexon, 'Nexon Diesel collective — Maharashtra', buyers[1], buyers.slice(0, 5), 'locked', {
    lockedAt: new Date(),
    quoteDeadline: new Date(Date.now() + 2 * 86400000),
  });

  let group = await Group.findOne({ title: 'Atto 3 early-bird group' });
  if (!group) {
    group = await Group.create({
      vehicle: atto._id,
      createdBy: buyers[2]._id,
      title: 'Atto 3 early-bird group',
      description: 'Electric mobility together.',
      targetSize: 5,
      memberCount: 5,
      city: 'Mumbai',
      state: 'Maharashtra',
      joinDeadline: new Date(Date.now() - 86400000),
      status: 'voting',
      lockedAt: new Date(Date.now() - 2 * 86400000),
      quoteDeadline: new Date(Date.now() - 86400000),
      votingOpenedAt: new Date(),
      voteDeadline: new Date(Date.now() + 2 * 86400000),
      votingRound: 1,
    });
    for (let i = 0; i < 5; i++) {
      await GroupMember.create({ group: group._id, user: buyers[i]._id, role: i === 0 ? 'creator' : 'member', status: 'active' });
    }
    const offer = await DealerOffer.create({
      group: group._id,
      dealer: dealer._id,
      pricePerUnit: 2490000,
      discount: 150000,
      finalPrice: 2340000,
      onRoadPrice: 2560000,
      deliveryDays: 21,
      validityDays: 7,
      expiresAt: new Date(Date.now() + 5 * 86400000),
      warranty: '3 years',
      freeServices: '2 free services',
      extras: ['Floor mats', 'Screen protector'],
      message: 'Special group-buy price for Wishlist members.',
      status: 'active',
    });
    await OfferRevision.create({
      offer: offer._id,
      revisionNumber: 1,
      isInitial: true,
      snapshot: {
        pricePerUnit: 2490000,
        discount: 150000,
        finalPrice: 2340000,
        onRoadPrice: 2560000,
        deliveryDays: 21,
        expiresAt: offer.expiresAt,
      },
      submittedBy: dealerUser._id,
    });
  }

  if (!(await Notification.exists({ recipient: buyers[0]._id }))) {
    await Notification.create({
      recipient: buyers[0]._id,
      type: 'system',
      title: 'Welcome to Wishlist',
      message: 'Your seeded account is ready. Join a group to get started.',
      link: '/groups',
    });
  }

  logger.info('Seed complete.');
  logger.info('Credentials → admin: admin@wishlist.in / Admin@1234 · dealer: dealer@example.com / Dealer@1234 · buyer: aarav@example.com / Buyer@1234');
  return { admin, buyers, dealer };
}

module.exports = { seed };

if (require.main === module) {
  seed()
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error('Seed failed:', err);
      process.exit(1);
    });
}
