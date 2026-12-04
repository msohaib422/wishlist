const mongoose = require('mongoose');

const VERIFICATION_STATUSES = [
  'not_started',
  'in_progress',
  'submitted',
  'under_review',
  'action_required',
  'unverified',
  'pending',
  'verified',
  'rejected',
  'suspended',
  'expired',
];

const BUSINESS_TYPES = [
  'Authorized Dealer',
  'Independent Dealer',
  'Dealership Group',
  'Multi-brand Dealer',
  'Individual dealership',
  'Partnership',
  'Private limited company',
  'Sole proprietorship',
];

const notificationChannels = () => ({
  inApp: { type: Boolean, default: true },
  email: { type: Boolean, default: true },
});

const dealerSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    businessName: { type: String, required: [true, 'Business name is required'], trim: true, maxlength: 140 },
    businessType: { type: String, enum: BUSINESS_TYPES, default: 'Authorized Dealer' },
    gstin: { type: String, trim: true, maxlength: 20 },

    // Verified onboarding information. Sensitive representative details are kept
    // exclusively in DealerVerification and are never copied onto this document.
    legalName: { type: String, default: '', trim: true, maxlength: 140 },
    displayName: { type: String, default: '', trim: true, maxlength: 140 },
    registrationType: { type: String, default: '', trim: true, maxlength: 60 },
    registrationNumber: { type: String, default: '', trim: true, maxlength: 60 },
    yearEstablished: { type: Number, default: null },
    businessEmail: { type: String, default: '', trim: true, maxlength: 200 },
    showroomInfo: { type: String, default: '', trim: true, maxlength: 500 },
    dealershipType: { type: String, default: '', trim: true, maxlength: 80 },
    specialization: { type: String, default: '', trim: true, maxlength: 200 },
    vehicleCategories: { type: String, default: '', trim: true, maxlength: 500 },
    brands: { type: String, default: '', trim: true, maxlength: 500 },
    operatingHours: { type: String, default: '', trim: true, maxlength: 200 },

    phone: { type: String, required: true, trim: true, maxlength: 20 },
    address: {
      line1: { type: String, required: true, trim: true, maxlength: 200 },
      line2: { type: String, default: '', trim: true, maxlength: 200 },
      city: { type: String, required: true, trim: true, maxlength: 80 },
      state: { type: String, required: true, trim: true, maxlength: 80 },
      pincode: { type: String, required: true, trim: true, maxlength: 10 },
      country: { type: String, default: 'Pakistan', trim: true, maxlength: 60 },
    },
    serviceAreas: [{ type: String, trim: true, maxlength: 80 }],
    yearsInBusiness: { type: Number, default: 0, min: 0, max: 150 },
    website: { type: String, default: '', trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 2000 },

    // Dealer-controlled preferences (Settings module). Never holds credentials.
    settings: {
      notifications: {
        groups: notificationChannels(),
        quotations: notificationChannels(),
        purchases: notificationChannels(),
        confirmations: notificationChannels(),
        verification: notificationChannels(),
        announcements: notificationChannels(),
      },
      preferences: {
        language: { type: String, default: 'en', trim: true, maxlength: 20 },
        timezone: { type: String, default: 'Asia/Karachi', trim: true, maxlength: 60 },
        dateFormat: { type: String, default: 'DD/MM/YYYY', trim: true, maxlength: 30 },
        timeFormat: { type: String, default: '12h', enum: ['12h', '24h'] },
        currency: { type: String, default: 'PKR', trim: true, maxlength: 10 },
        density: { type: String, default: 'comfortable', enum: ['comfortable', 'compact'] },
      },
    },
    accountRequest: {
      type: { type: String, default: '', enum: ['', 'deactivation', 'deletion'] },
      status: { type: String, default: '', enum: ['', 'pending', 'approved', 'declined'] },
      reason: { type: String, default: '', trim: true, maxlength: 500 },
      requestedAt: { type: Date },
      reviewedAt: { type: Date },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },

    // Existing legal document records are preserved untouched. They are no longer
    // required by the information-based verification workflow.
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
      enum: VERIFICATION_STATUSES,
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
module.exports.VERIFICATION_STATUSES = VERIFICATION_STATUSES;
module.exports.BUSINESS_TYPES = BUSINESS_TYPES;
