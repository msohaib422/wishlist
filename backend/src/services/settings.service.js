const PlatformSetting = require('../models/PlatformSetting');

/** Defaults are the source of truth until an admin overrides a key. */
const DEFAULT_SETTINGS = {
  successFeePercent: 5,
  quoteWindowDays: 3,
  voteWindowDays: 3,
  purchaseWindowDays: 7,
  maxVotingRounds: 5,
  minGroupSize: 5,
  maxGroupSize: 50,
  maxJoinDays: 30,
  // Advance payment feature. Opt-in: an existing deployment keeps its current
  // behaviour until an administrator explicitly enables it.
  advancePaymentEnabled: false,
  advanceDefaultPercent: 2,
  advanceMaxPercent: 10,
};

async function getSetting(key) {
  const doc = await PlatformSetting.findOne({ key }).lean();
  if (doc) return doc.value;
  return DEFAULT_SETTINGS[key];
}

async function getSettings() {
  const docs = await PlatformSetting.find({}).lean();
  const values = Object.fromEntries(docs.map((d) => [d.key, d.value]));
  return { ...DEFAULT_SETTINGS, ...values };
}

async function setSettings(entries, actorId) {
  const ops = entries.map(({ key, value }) => ({
    updateOne: {
      filter: { key },
      update: { $set: { value, updatedBy: actorId || null } },
      upsert: true,
    },
  }));
  if (ops.length) await PlatformSetting.bulkWrite(ops);
  return getSettings();
}

/** Seed any missing settings so the collection exists in a fresh database. */
async function ensureDefaults() {
  const ops = Object.entries(DEFAULT_SETTINGS)
    .filter(([key]) => !['minGroupSize', 'maxGroupSize', 'maxJoinDays', 'maxVotingRounds'].includes(key))
    .map(([key, value]) => ({
      updateOne: {
        filter: { key },
        update: { $setOnInsert: { key, value, description: `Default for ${key}` } },
        upsert: true,
      },
    }));
  await PlatformSetting.bulkWrite(ops);
}

module.exports = { DEFAULT_SETTINGS, getSetting, getSettings, setSettings, ensureDefaults };
