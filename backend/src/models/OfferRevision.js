const mongoose = require('mongoose');

/**
 * Immutable snapshot of an offer at every submission (initial + revisions).
 * Offer history is never overwritten — revisions append new documents.
 */
const offerRevisionSchema = new mongoose.Schema(
  {
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerOffer', required: true },
    revisionNumber: { type: Number, required: true, min: 1 },
    isInitial: { type: Boolean, default: false },
    snapshot: {
      currency: String,
      priceType: String,
      pricePerUnit: Number,
      listPrice: Number,
      originalPrice: Number,
      discount: Number,
      discountPercentage: Number,
      finalPrice: Number,
      onRoadPrice: Number,
      bookingAmount: Number,
      taxes: Number,
      registrationCharges: Number,
      insuranceCharges: Number,
      deliveryCharges: Number,
      otherMandatoryCharges: Number,
      optionalCharges: Number,
      totalPayable: Number,
      priceInclusions: String,
      priceExclusions: String,
      availability: String,
      deliveryDays: Number,
      estimatedDeliveryTimeframe: String,
      expectedDeliveryDate: Date,
      deliveryLocation: String,
      deliveryMethod: String,
      availabilityConfirmationDate: Date,
      deliveryConditions: String,
      validityDays: Number,
      expiresAt: Date,
      paymentTerms: String,
      paymentMilestones: String,
      acceptedPaymentMethods: [String],
      remainingPaymentRequirements: String,
      financingAvailability: String,
      financingConditions: String,
      warranty: String,
      manufacturerWarranty: String,
      dealerWarranty: String,
      warrantyDuration: String,
      warrantyExclusions: String,
      freeServices: String,
      servicePackage: String,
      maintenanceInclusions: String,
      roadsideAssistance: String,
      additionalBenefits: String,
      minimumGroupSize: Number,
      maximumGroupSize: Number,
      priceChangeConditions: String,
      cancellationConditions: String,
      dealerSpecificConditions: String,
      extras: [String],
      termsAndConditions: String,
      message: String,
    },
    changeReason: { type: String, default: '', maxlength: 500 },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

offerRevisionSchema.index({ offer: 1, revisionNumber: 1 }, { unique: true });

module.exports = mongoose.model('OfferRevision', offerRevisionSchema);
