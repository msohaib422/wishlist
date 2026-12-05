const mongoose = require('mongoose');

const AGREEMENT_STATUSES = ['active', 'revised', 'superseded', 'cancelled'];

/**
 * Versioned official transaction & handover reference document:
 * "WISHLIST - VEHICLE PURCHASE & HANDOVER AGREEMENT".
 *
 * Historical versions are never overwritten; revisions create a new version
 * and mark prior versions as `revised` / `superseded`.
 */
const purchaseAgreementSchema = new mongoose.Schema(
  {
    documentId: { type: String, required: true, unique: true, maxlength: 60 },
    purchase: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', required: true },
    purchaseReferenceId: { type: String, required: true, maxlength: 40 },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerOffer', required: true },
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    advanceInvoice: { type: mongoose.Schema.Types.ObjectId, ref: 'AdvanceInvoice' },

    version: { type: Number, required: true, min: 1, default: 1 },
    status: { type: String, enum: AGREEMENT_STATUSES, default: 'active' },
    qrToken: { type: String, required: true, unique: true, maxlength: 80 },

    generatedAt: { type: Date, default: Date.now },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actionReason: { type: String, default: 'Advance payment verified', maxlength: 500 },
    supersededBy: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseAgreement' },
    supersededAt: { type: Date },

    /** Immutable snapshot of all sections A-H at the time this version was generated. */
    snapshots: {
      buyer: {
        name: String,
        email: String,
        phone: String,
        cnicNumber: String,
      },
      dealer: {
        businessName: String,
        contactName: String,
        phone: String,
        email: String,
        address: String,
        gstin: String,
      },
      vehicle: {
        manufacturer: String,
        model: String,
        variant: String,
        year: Number,
        color: String,
        engineCapacity: String,
        transmission: String,
        fuelType: String,
        chassisNumber: String,
        engineNumber: String,
      },
      financial: {
        currency: { type: String, default: 'PKR' },
        originalPrice: Number,
        agreedPrice: Number,
        discountAmount: Number,
        onRoadCharges: Number,
        totalPayableSource: String,
        advancePercent: Number,
        advanceAmount: Number,
        verifiedAdvanceReceived: Number,
        verifiedRemainingReceived: Number,
        totalVerifiedPaid: Number,
        remainingBalance: Number,
        taxes: Number,
        deliveryCharges: Number,
        registrationCharges: Number,
        insuranceCharges: Number,
        otherMandatoryCharges: Number,
        additionalChargesTotal: Number,
        totalPayable: Number,
        amountInvoiced: Number,
      },
      collection: {
        expectedDate: Date,
        deadline: Date,
        dealershipLocation: String,
        dealerContactPerson: String,
        remainingPaymentInstructions: String,
        requiredDocuments: String,
        collectionInstructions: String,
      },
      terms: [
        {
          heading: String,
          body: String,
        },
      ],
    },
  },
  { timestamps: true }
);

purchaseAgreementSchema.index({ purchase: 1, version: -1 }, { unique: true });
purchaseAgreementSchema.index({ purchase: 1, status: 1 });
purchaseAgreementSchema.index({ buyer: 1, createdAt: -1 });
purchaseAgreementSchema.index({ dealer: 1, createdAt: -1 });

module.exports = mongoose.model('PurchaseAgreement', purchaseAgreementSchema);
module.exports.AGREEMENT_STATUSES = AGREEMENT_STATUSES;
