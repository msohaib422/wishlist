const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');
const Dealer = require('../models/Dealer');
const { notifyMany } = require('./notification.service');
const { activeMemberIds } = require('./voting.service');

const SNAPSHOT_FIELDS = [
  'pricePerUnit',
  'discount',
  'finalPrice',
  'onRoadPrice',
  'deliveryDays',
  'expiresAt',
  'warranty',
  'freeServices',
  'extras',
  'termsAndConditions',
  'message',
];

function buildSnapshot(doc) {
  const source = doc.toObject ? doc.toObject() : doc;
  return Object.fromEntries(SNAPSHOT_FIELDS.map((f) => [f, source[f]]));
}

async function expireOffers() {
  return DealerOffer.updateMany(
    { status: 'active', expiresAt: { $lte: new Date() } },
    { $set: { status: 'expired' } }
  );
}

/** Create the first version of a dealer's quotation, with an immutable snapshot. */
async function submitOffer({ group, dealer, user, data }) {
  const existing = await DealerOffer.findOne({ group: group._id, dealer: dealer._id });
  if (existing) {
    const err = new Error('You already submitted an offer for this group. Use the revise endpoint to update it.');
    err.statusCode = 409;
    throw err;
  }
  const validityDays = Number(data.validityDays) || 7;
  const expiresAt = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000);
  const offer = await DealerOffer.create({
    group: group._id,
    dealer: dealer._id,
    ...data,
    expiresAt,
    status: 'active',
    revisionCount: 0,
  });
  await OfferRevision.create({
    offer: offer._id,
    revisionNumber: 1,
    isInitial: true,
    snapshot: buildSnapshot(offer),
    changeReason: 'Initial quotation',
    submittedBy: user._id,
  });
  await notifyMany(await activeMemberIds(group._id), {
    type: 'offer_submitted',
    title: 'New dealer quotation',
    message: `A verified dealer submitted a quotation for "${group.title}".`,
    data: { group: String(group._id), offer: String(offer._id) },
    link: `/groups/${group._id}/offers`,
  });
  return offer;
}

/** Append a new immutable revision and update the live offer in one call. */
async function reviseOffer({ offer, group, user, data }) {
  const nextRevision = (offer.revisionCount || 0) + 1;
  const validityDays = Number(data.validityDays) || offer.validityDays || 7;
  offer.set({
    ...data,
    expiresAt: new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000),
    revisionCount: nextRevision,
    status: 'active',
  });
  await offer.save();
  await OfferRevision.create({
    offer: offer._id,
    revisionNumber: nextRevision,
    isInitial: false,
    snapshot: buildSnapshot(offer),
    changeReason: data.changeReason || '',
    submittedBy: user._id,
  });
  await notifyMany(await activeMemberIds(group._id), {
    type: 'offer_revised',
    title: 'A quotation was revised',
    message: `A dealer updated their quotation for "${group.title}".`,
    data: { group: String(group._id), offer: String(offer._id), revision: nextRevision },
    link: `/groups/${group._id}/offers`,
  });
  return offer;
}

/** Side-by-side comparison data for the group. */
async function compareOffers(groupId, viewerIsDealer = false) {
  const offers = await DealerOffer.find({ group: groupId })
    .populate({
      path: 'dealer',
      select: 'businessName businessType rating serviceAreas address verificationStatus',
      populate: { path: 'user', select: 'name' },
    })
    .sort({ finalPrice: 1 })
    .lean();

  const publicOffers = offers
    .filter((o) => !viewerIsDealer || o.status !== 'withdrawn')
    .map((o) => ({
      ...o,
      dealerName: o.dealer?.businessName || 'Dealer',
      dealerRating: o.dealer?.rating?.average || 0,
      dealerRatingCount: o.dealer?.rating?.count || 0,
      dealerLocation: o.dealer?.address ? `${o.dealer.address.city}, ${o.dealer.address.state}` : '',
    }));

  const active = publicOffers.filter((o) => o.status === 'active' || o.status === 'selected');
  const prices = active.map((o) => o.finalPrice).filter(Number.isFinite);
  const bestPrice = prices.length ? Math.min(...prices) : null;
  const highestPrice = prices.length ? Math.max(...prices) : null;
  const fastestDelivery = active.length ? Math.min(...active.map((o) => o.deliveryDays)) : null;

  return {
    offers: publicOffers,
    summary: {
      count: active.length,
      bestPrice,
      highestPrice,
      maxSavings: bestPrice != null && highestPrice != null ? highestPrice - bestPrice : 0,
      fastestDelivery,
      currency: 'INR',
    },
  };
}

module.exports = { expireOffers, submitOffer, reviseOffer, compareOffers };
