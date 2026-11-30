const mongoose = require('mongoose');

const OFFER_STATUS = ['active', 'expired', 'withdrawn', 'selected', 'not_selected'];
const PRICE_TYPES = ['cash', 'financing', 'other', 'unspecified'];
const AVAILABILITY_STATUSES = ['in_stock', 'limited_stock', 'factory_order', 'booking_required', 'awaiting_manufacturer_confirmation', 'unavailable', 'unspecified'];
const WITHDRAWAL_ACTORS = ['dealer', 'admin', 'system'];

const dealerOfferSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true },

    // ---- core commercial pricing (all optional charges are explicit; nothing is invented) ----
    currency: { type: String, trim: true, maxlength: 8, default: 'INR' },
    priceType: { type: String, enum: PRICE_TYPES, default: 'unspecified' },
    pricePerUnit: { type: Number, required: true, min: 0 },
    listPrice: { type: Number, min: 0 }, // original / list price if dealer provides it
    originalPrice: { type: Number, min: 0 }, // alias preserved for callers; prefer listPrice
    discount: { type: Number, default: 0, min: 0 },
    discountPercentage: { type: Number, min: 0, max: 100 },
    finalPrice: { type: Number, required: true, min: 0 }, // what the buyer pays per unit (ex-showroom equivalent); purchases use this
    onRoadPrice: { type: Number, min: 0 },
    bookingAmount: { type: Number, min: 0 },
    taxes: { type: Number, min: 0 },
    registrationCharges: { type: Number, min: 0 },
    insuranceCharges: { type: Number, min: 0 },
    deliveryCharges: { type: Number, min: 0 },
    otherMandatoryCharges: { type: Number, min: 0 },
    optionalCharges: { type: Number, min: 0 },
    totalPayable: { type: Number, min: 0 }, // explicit total if dealer provides; otherwise clearly-labelled calculation
    priceInclusions: { type: String, default: '', maxlength: 2000 },
    priceExclusions: { type: String, default: '', maxlength: 2000 },

    // ---- availability & delivery ----
    availability: { type: String, enum: AVAILABILITY_STATUSES, default: 'unspecified' },
    deliveryDays: { type: Number, required: true, min: 0, max: 365 },
    estimatedDeliveryTimeframe: { type: String, default: '', maxlength: 200 },
    expectedDeliveryDate: { type: Date },
    deliveryLocation: { type: String, default: '', maxlength: 200 },
    deliveryMethod: { type: String, default: '', maxlength: 200 },
    availabilityConfirmationDate: { type: Date },
    deliveryConditions: { type: String, default: '', maxlength: 2000 },

    // ---- validity ----
    validityDays: { type: Number, default: 7, min: 1, max: 90 },
    expiresAt: { type: Date, required: true },

    // ---- payment terms ----
    paymentTerms: { type: String, default: '', maxlength: 2000 },
    paymentMilestones: { type: String, default: '', maxlength: 2000 },
    acceptedPaymentMethods: [{ type: String, trim: true, maxlength: 80 }],
    remainingPaymentRequirements: { type: String, default: '', maxlength: 2000 },
    financingAvailability: { type: String, default: '', maxlength: 200 }, // not assumed; empty = not provided
    financingConditions: { type: String, default: '', maxlength: 2000 },

    // ---- warranty & after-sales ----
    warranty: { type: String, default: '', maxlength: 200 },
    manufacturerWarranty: { type: String, default: '', maxlength: 200 },
    dealerWarranty: { type: String, default: '', maxlength: 200 },
    warrantyDuration: { type: String, default: '', maxlength: 200 },
    warrantyExclusions: { type: String, default: '', maxlength: 2000 },
    freeServices: { type: String, default: '', maxlength: 200 },
    servicePackage: { type: String, default: '', maxlength: 2000 },
    maintenanceInclusions: { type: String, default: '', maxlength: 2000 },
    roadsideAssistance: { type: String, default: '', maxlength: 200 },
    additionalBenefits: { type: String, default: '', maxlength: 2000 },

    // ---- offer conditions ----
    minimumGroupSize: { type: Number, min: 0 },
    maximumGroupSize: { type: Number, min: 0 },
    priceChangeConditions: { type: String, default: '', maxlength: 2000 },
    cancellationConditions: { type: String, default: '', maxlength: 2000 },
    dealerSpecificConditions: { type: String, default: '', maxlength: 2000 },
    extras: [{ type: String, trim: true, maxlength: 140 }],
    termsAndConditions: { type: String, default: '', maxlength: 4000 },
    message: { type: String, default: '', maxlength: 1000 },

    // ---- lifecycle ----
    status: { type: String, enum: OFFER_STATUS, default: 'active' },
    revisionCount: { type: Number, default: 0, min: 0 },
    selectedAt: { type: Date },

    // ---- withdrawal provenance (dealer vs administrative) ----
    withdrawnByType: { type: String, enum: WITHDRAWAL_ACTORS },
    withdrawnBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    withdrawnReason: { type: String, default: '', maxlength: 1000 },
    withdrawnAt: { type: Date },

    // ---- administrative oversight (does NOT change quotation lifecycle status) ----
    adminFlag: {
      active: { type: Boolean, default: false },
      category: { type: String, default: '', maxlength: 120 },
      reason: { type: String, default: '', maxlength: 2000 },
      flaggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      flaggedAt: { type: Date },
      resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      resolvedAt: { type: Date },
      resolutionNotes: { type: String, default: '', maxlength: 2000 },
    },
    // safe archival — no hard delete; operational visibility only
    archived: { type: Boolean, default: false },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    archivedAt: { type: Date },
  },
  { timestamps: true }
);

// One offer per dealer per group; revisions amend, never duplicate.
dealerOfferSchema.index({ group: 1, dealer: 1 }, { unique: true });
dealerOfferSchema.index({ group: 1, status: 1 });
dealerOfferSchema.index({ dealer: 1, status: 1 });
dealerOfferSchema.index({ expiresAt: 1 });
dealerOfferSchema.index({ createdAt: -1 });
dealerOfferSchema.index({ finalPrice: 1 });
dealerOfferSchema.index({ 'adminFlag.active': 1 });
dealerOfferSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('DealerOffer', dealerOfferSchema);
module.exports.OFFER_STATUS = OFFER_STATUS;
module.exports.PRICE_TYPES = PRICE_TYPES;
module.exports.AVAILABILITY_STATUSES = AVAILABILITY_STATUSES;
