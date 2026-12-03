const mongoose = require('mongoose');

/**
 * Dealer onboarding / verification application.
 *
 * Dealer.verificationStatus remains the canonical status used by all existing
 * authorization guards. This document holds the information-based application,
 * section progress, submission records, administrator feedback and a complete
 * append-only activity history. Legal document verification is deliberately not
 * part of this workflow.
 */
const VERIFICATION_STATUSES = [
  'not_started',
  'in_progress',
  'submitted',
  'under_review',
  'action_required',
  'verified',
  'rejected',
  'expired',
];

const SECTIONS = ['identity', 'representative', 'address', 'operations'];

const addressSchema = new mongoose.Schema(
  {
    line1: { type: String, default: '', trim: true, maxlength: 200 },
    line2: { type: String, default: '', trim: true, maxlength: 200 },
    city: { type: String, default: '', trim: true, maxlength: 80 },
    state: { type: String, default: '', trim: true, maxlength: 80 },
    postalCode: { type: String, default: '', trim: true, maxlength: 10 },
    country: { type: String, default: 'Pakistan', trim: true, maxlength: 60 },
    serviceAreas: { type: String, default: '', trim: true, maxlength: 500 },
    showroomInfo: { type: String, default: '', trim: true, maxlength: 500 },
  },
  { _id: false }
);

const dealerVerificationSchema = new mongoose.Schema(
  {
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: VERIFICATION_STATUSES, default: 'not_started', index: true },
    revision: { type: Number, default: 0, min: 0 },

    sections: {
      identity: {
        legalName: { type: String, default: '', trim: true, maxlength: 140 },
        displayName: { type: String, default: '', trim: true, maxlength: 140 },
        businessType: { type: String, default: '', trim: true, maxlength: 80 },
        registrationType: { type: String, default: '', trim: true, maxlength: 60 },
        registrationNumber: { type: String, default: '', trim: true, maxlength: 60 },
        yearEstablished: { type: Number, default: null },
        phone: { type: String, default: '', trim: true, maxlength: 20 },
        email: { type: String, default: '', trim: true, maxlength: 200 },
        website: { type: String, default: '', trim: true, maxlength: 200 },
      },
      representative: {
        fullName: { type: String, default: '', trim: true, maxlength: 120 },
        designation: { type: String, default: '', trim: true, maxlength: 80 },
        cnic: { type: String, default: '', trim: true, maxlength: 15 },
        contactNumber: { type: String, default: '', trim: true, maxlength: 20 },
        email: { type: String, default: '', trim: true, maxlength: 200 },
      },
      address: addressSchema,
      operations: {
        description: { type: String, default: '', trim: true, maxlength: 2000 },
        yearsInBusiness: { type: Number, default: null },
        dealershipType: { type: String, default: '', trim: true, maxlength: 80 },
        specialization: { type: String, default: '', trim: true, maxlength: 200 },
        vehicleCategories: { type: String, default: '', trim: true, maxlength: 500 },
        brands: { type: String, default: '', trim: true, maxlength: 500 },
        serviceAreas: { type: String, default: '', trim: true, maxlength: 500 },
        showroomInfo: { type: String, default: '', trim: true, maxlength: 500 },
        operatingHours: { type: String, default: '', trim: true, maxlength: 200 },
      },
    },

    completedSections: [{ type: String, enum: SECTIONS }],

    // Submission records (one per submission/resubmission).
    submissions: [
      {
        revision: { type: Number, required: true },
        submittedAt: { type: Date, default: Date.now },
        status: { type: String, enum: VERIFICATION_STATUSES, default: 'submitted' },
      },
    ],

    feedback: {
      section: { type: String, default: '', trim: true, maxlength: 40 },
      message: { type: String, default: '', trim: true, maxlength: 1000 },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      reviewedAt: { type: Date },
      decision: { type: String, default: '', trim: true, maxlength: 40 },
    },

    review: {
      startedAt: { type: Date },
      decidedAt: { type: Date },
      decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      decision: { type: String, default: '', trim: true, maxlength: 40 },
    },

    history: [
      {
        action: { type: String, required: true, maxlength: 80 },
        section: { type: String, default: '', trim: true, maxlength: 40 },
        fromStatus: { type: String, default: '', trim: true, maxlength: 40 },
        toStatus: { type: String, default: '', trim: true, maxlength: 40 },
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        actorRole: { type: String, default: 'dealer', trim: true, maxlength: 20 },
        message: { type: String, default: '', trim: true, maxlength: 1000 },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

dealerVerificationSchema.index({ status: 1, updatedAt: -1 });

/** Public-safe projection: never includes representative CNIC/contact details. */
dealerVerificationSchema.methods.publicView = function publicView() {
  return {
    status: this.status,
    revision: this.revision,
    sections: this.sections,
    completedSections: this.completedSections,
    submissions: this.submissions,
    feedback: this.feedback,
    review: this.review,
    history: this.history,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('DealerVerification', dealerVerificationSchema);
module.exports.VERIFICATION_STATUSES = VERIFICATION_STATUSES;
module.exports.SECTIONS = SECTIONS;
