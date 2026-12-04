const mongoose = require('mongoose');

const dealerSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    businessName: { type: String, required: [true, 'Business name is required'], trim: true, maxlength: 140 },
    businessType: {
      type: String,
      enum: ['Authorized Dealer', 'Independent Dealer', 'Dealership Group', 'Multi-brand Dealer'],
      default: 'Authorized Dealer',
    },
    gstin: { type: String, trim: true, maxlength: 20 },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    address: {
      line1: { type: String, required: true, trim: true, maxlength: 200 },
      line2: { type: String, default: '', trim: true, maxlength: 200 },
      city: { type: String, required: true, trim: true, maxlength: 80 },
      state: { type: String, required: true, trim: true, maxlength: 80 },
      pincode: { type: String, required: true, trim: true, maxlength: 10 },
    },
    serviceAreas: [{ type: String, trim: true, maxlength: 80 }],
    yearsInBusiness: { type: Number, default: 0, min: 0, max: 150 },
    website: { type: String, default: '', trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 2000 },
    documents: [
      {
        type: {
          type: String,
          enum: ['business_registration', 'gst_certificate', 'dealer_license', 'pan', 'showroom_photo', 'other'],
          required: true,
        },
        url: { type: String, required: true },
        publicId: { type: String, default: '' },
        resourceType: { type: String, default: 'image' },
        originalName: { type: String, default: '' },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    verificationStatus: {
      type: String,
      enum: ['unverified', 'pending', 'verified', 'rejected', 'suspended'],
      default: 'unverified',
    },
    verificationSubmittedAt: { type: Date },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    rejectionReason: { type: String, default: '', maxlength: 500 },
    rating: {
      average: { type: Number, default: 0, min: 0, max: 5 },
      count: { type: Number, default: 0 },
    },
    totalVerifiedSales: { type: Number, default: 0 },

    /**
     * Private advance-payment configuration. Never returned by public dealer
     * endpoints — the bank fields in particular are only used when a dealer
     * issues an invoice and are snapshotted onto that invoice.
     * `percent: null` means "use the platform default" (still capped by admin).
     */
    advancePayment: {
      enabled: { type: Boolean, default: false },
      percent: { type: Number, default: null, min: 0, max: 100 },
      bank: {
        bankName: { type: String, default: '', trim: true, maxlength: 120 },
        accountHolderName: { type: String, default: '', trim: true, maxlength: 140 },
        accountNumber: { type: String, default: '', trim: true, maxlength: 60 },
        iban: { type: String, default: '', trim: true, maxlength: 80 },
        paymentInstructions: { type: String, default: '', trim: true, maxlength: 1000 },
      },
      updatedAt: { type: Date },
    },
  },
  { timestamps: true }
);

dealerSchema.index({ verificationStatus: 1 });
dealerSchema.index({ 'address.state': 1, 'address.city': 1 });
dealerSchema.index({ serviceAreas: 1 });

/** A dealer may submit quotations only when verified and account active. */
dealerSchema.methods.canQuote = function canQuote(userIsActive = true) {
  return this.verificationStatus === 'verified' && userIsActive;
};

module.exports = mongoose.model('Dealer', dealerSchema);
