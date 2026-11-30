const DealerOffer = require('../models/DealerOffer');
const OfferRevision = require('../models/OfferRevision');
const Dealer = require('../models/Dealer');
const User = require('../models/User');
const { notifyMany } = require('./notification.service');

/** Active admins receive persistent quotation oversight notifications. */
async function notifyAdmins(payload) {
  const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();
  if (!admins.length) return [];
  return notifyMany(admins.map((a) => String(a._id)), payload);
}
const { activeMemberIds } = require('./voting.service');

const SNAPSHOT_FIELDS = [
  'currency', 'priceType',
  'pricePerUnit', 'listPrice', 'originalPrice', 'discount', 'discountPercentage', 'finalPrice', 'onRoadPrice',
  'bookingAmount', 'taxes', 'registrationCharges', 'insuranceCharges', 'deliveryCharges', 'otherMandatoryCharges', 'optionalCharges', 'totalPayable',
  'priceInclusions', 'priceExclusions',
  'availability', 'deliveryDays', 'estimatedDeliveryTimeframe', 'expectedDeliveryDate', 'deliveryLocation', 'deliveryMethod',
  'availabilityConfirmationDate', 'deliveryConditions', 'validityDays', 'expiresAt',
  'paymentTerms', 'paymentMilestones', 'acceptedPaymentMethods', 'remainingPaymentRequirements', 'financingAvailability', 'financingConditions',
  'warranty', 'manufacturerWarranty', 'dealerWarranty', 'warrantyDuration', 'warrantyExclusions',
  'freeServices', 'servicePackage', 'maintenanceInclusions', 'roadsideAssistance', 'additionalBenefits',
  'minimumGroupSize', 'maximumGroupSize', 'priceChangeConditions', 'cancellationConditions', 'dealerSpecificConditions',
  'extras', 'termsAndConditions', 'message',
];

function buildSnapshot(doc) {
  const source = doc.toObject ? doc.toObject() : doc;
  return Object.fromEntries(SNAPSHOT_FIELDS.map((f) => [f, source[f]]));
}

async function expireOffers() {
  const now = new Date();
  const due = await DealerOffer.find({ status: 'active', expiresAt: { $lte: now } }).select('_id group').lean();
  if (!due.length) return { acknowledged: true, modifiedCount: 0, matchedCount: 0 };
  const ids = due.map((o) => o._id);
  const res = await DealerOffer.updateMany({ _id: { $in: ids }, status: 'active' }, { $set: { status: 'expired' } });
  await notifyAdmins({
    type: 'offer_expired',
    title: 'Quotation expired',
    message: `${due.length} quotation${due.length === 1 ? '' : 's'} reached validity and expired.`,
    data: { offers: ids.map(String) },
    link: '/admin/offers',
  });
  return res;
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
  await notifyAdmins({
    type: 'offer_submitted',
    title: 'New quotation submitted',
    message: `A verified dealer submitted a quotation for "${group.title}".`,
    data: { group: String(group._id), offer: String(offer._id) },
    link: '/admin/offers',
  });
  return offer;
}

/** Append a new immutable revision and update the live offer in one call. */
async function reviseOffer({ offer, group, user, data }) {
  // revisionCount is the number of *revisions after the initial submission*
  // (0 for the initial offer), while revisionNumber is 1-based. The initial
  // snapshot is therefore v1, the first revise is v2, etc. Deriving the next
  // number from the highest existing snapshot keeps numbering contiguous even
  // for legacy records written before this was enforced by the unique index.
  const previousCount = offer.revisionCount || 0;
  const lastRevision = await OfferRevision.findOne({ offer: offer._id }).sort({ revisionNumber: -1 }).lean();
  const nextRevisionNumber = Math.max(previousCount + 1, (lastRevision?.revisionNumber || 0) + 1);
  const validityDays = Number(data.validityDays) || offer.validityDays || 7;
  offer.set({
    ...data,
    expiresAt: new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000),
    revisionCount: previousCount + 1,
    status: 'active',
  });
  // Persist the immutable snapshot first so a failed history write can never
  // leave the live offer pointing at a revision that does not exist.
  await OfferRevision.create({
    offer: offer._id,
    revisionNumber: nextRevisionNumber,
    isInitial: false,
    snapshot: buildSnapshot(offer),
    changeReason: data.changeReason || '',
    submittedBy: user._id,
  });
  await offer.save();
  await notifyMany(await activeMemberIds(group._id), {
    type: 'offer_revised',
    title: 'A quotation was revised',
    message: `A dealer updated their quotation for "${group.title}".`,
    data: { group: String(group._id), offer: String(offer._id), revision: nextRevisionNumber },
    link: `/groups/${group._id}/offers`,
  });
  await notifyAdmins({
    type: 'offer_revised',
    title: 'Quotation revision submitted',
    message: `A dealer updated their quotation for "${group.title}" (v${nextRevisionNumber}).`,
    data: { group: String(group._id), offer: String(offer._id), revision: nextRevisionNumber },
    link: '/admin/offers',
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
      // Never invent or relabel a currency: report the actual offer currencies.
      currencies: [...new Set(active.map((o) => o.currency || 'PKR'))],
    },
  };
}

module.exports = { expireOffers, submitOffer, reviseOffer, compareOffers, notifyAdmins };
