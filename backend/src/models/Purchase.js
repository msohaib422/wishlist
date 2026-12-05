const mongoose = require('mongoose');

/**
 * An individual buyer's purchase of the group-selected offer.
 * The group is NEVER completed just because an offer was selected — only when
 * every active member's purchase reaches `verified`.
 *
 * Financial terms are snapshotted at initiation: later changes to the source
 * quotation can never alter an initiated purchase.
 */
const PURCHASE_STATUS = [
  'initiated',
  'pending_dealer_confirmation',
  'confirmed',
  'evidence_submitted',
  'under_verification',
  'verified',
  'completed',
  'cancelled',
];

const DELIVERY_STATUS = [
  'not_started',
  'awaiting_collection',
  'dealer_marked_delivered',
  'buyer_confirmation_pending',
  'disputed',
  'completed',
];

const DOCUMENT_TYPES = [
  'sales_receipt',
  'payment_receipt',
  'bank_transfer',
  'delivery_document',
  'signed_agreement',
  'other',
];

const purchaseSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerOffer', required: true },
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    quantity: { type: Number, default: 1, min: 1, max: 10 },
    unitPrice: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: PURCHASE_STATUS, default: 'initiated' },

    /** Immutable snapshot of the exact quotation version used at initiation. */
    quotationSnapshot: {
      offer: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerOffer' },
      revision: { type: Number, default: 1, min: 1 },
      finalPrice: Number,
      pricePerUnit: Number,
      currency: { type: String, default: 'PKR' },
      priceType: { type: String, default: 'unspecified' },
      deliveryDays: Number,
      estimatedDeliveryTimeframe: { type: String, default: '' },
      availability: { type: String, default: 'unspecified' },
      taxes: { type: Number, default: 0, min: 0 },
      deliveryCharges: { type: Number, default: 0, min: 0 },
      registrationCharges: { type: Number, default: 0, min: 0 },
      insuranceCharges: { type: Number, default: 0, min: 0 },
      otherMandatoryCharges: { type: Number, default: 0, min: 0 },
      onRoadPrice: Number,
      totalPayable: Number,
      totalPayableSource: { type: String, default: '' },
      capturedAt: { type: Date, default: Date.now },
    },

    /** Agreed commercial terms — never recomputed from a later revision. */
    agreedTerms: {
      unitPrice: Number,
      quantity: { type: Number, default: 1 },
      totalAmount: Number,
      currency: { type: String, default: 'PKR' },
      totalPayable: Number,
      totalPayableSource: { type: String, default: '' },
      deliveryDays: Number,
    },

    evidence: [
      {
        url: { type: String, required: true },
        publicId: { type: String, default: '' },
        resourceType: { type: String, default: 'image' },
        originalName: { type: String, default: '' },
        documentType: { type: String, enum: DOCUMENT_TYPES, default: 'other' },
        note: { type: String, default: '', maxlength: 500 },
        description: { type: String, default: '', maxlength: 1000 },
        uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        uploadedAt: { type: Date, default: Date.now },
        status: { type: String, enum: ['active', 'superseded'], default: 'active' },
      },
    ],

    dealerNote: { type: String, default: '', maxlength: 1000 },
    adminNote: { type: String, default: '', maxlength: 1000 },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    verifiedAt: { type: Date },
    cancelledAt: { type: Date },
    cancelReason: { type: String, default: '', maxlength: 500 },
    declinedAt: { type: Date },
    declineReason: { type: String, default: '', maxlength: 500 },
    purchaseDate: { type: Date },

    /** Safe archival (soft delete). Financial and audit records are never removed. */
    isDeleted: { type: Boolean, default: false },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    deletedAt: { type: Date },
    deleteReason: { type: String, default: '', maxlength: 500 },

    /** Verification workspace state and full, append-only review history. */
    verification: {
      reviewer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      startedAt: { type: Date },
      decidedAt: { type: Date },
      decision: { type: String, enum: ['pending', 'under_verification', 'approved', 'requested_info', 'rejected'], default: 'pending' },
      notes: { type: String, default: '', maxlength: 2000 },
      requestReason: { type: String, default: '', maxlength: 1000 },
      resubmissionCount: { type: Number, default: 0, min: 0 },
    },
    verificationHistory: [
      {
        at: { type: Date, default: Date.now },
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        action: { type: String, required: true },
        notes: { type: String, default: '', maxlength: 2000 },
        fromStatus: String,
        toStatus: String,
      },
    ],

    /** Append-only lifecycle timeline; every event comes from a real action. */
    history: [
      {
        at: { type: Date, default: Date.now },
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        actorRole: { type: String, default: 'system' },
        action: { type: String, required: true },
        fromStatus: String,
        toStatus: String,
        note: { type: String, default: '', maxlength: 1000 },
      },
    ],

    /** Dealer sale invoice, raised exactly once when the purchase is verified. */
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerInvoice' },

    /** Dealer-issued advance payment invoice (independent of final sale invoice). */
    advanceInvoice: { type: mongoose.Schema.Types.ObjectId, ref: 'AdvanceInvoice' },

    /** Human-readable unique purchase reference ID (e.g. PUR-2026-XXXXXXXX). */
    purchaseReferenceId: { type: String, unique: true, sparse: true, maxlength: 40 },

    /** Vehicle handover identification details (populated by dealer/admin when available). */
    vehicleDetails: {
      color: { type: String, default: '', maxlength: 60 },
      chassisNumber: { type: String, default: '', maxlength: 80 },
      engineNumber: { type: String, default: '', maxlength: 80 },
    },

    /** Dealership collection scheduling and instructions. */
    collectionInfo: {
      expectedDate: { type: Date },
      deadline: { type: Date },
      contactPerson: { type: String, default: '', maxlength: 120 },
      instructions: { type: String, default: '', maxlength: 1000 },
      requiredDocuments: { type: String, default: 'Original CNIC, Purchase & Handover Agreement PDF, Remaining Payment Receipt', maxlength: 500 },
    },

    /** Latest active Purchase & Handover Agreement version. */
    activeAgreement: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseAgreement' },

    /** Physical vehicle handover & mutual delivery confirmation state (separate from payment). */
    delivery: {
      status: { type: String, enum: DELIVERY_STATUS, default: 'not_started' },
      dealerConfirmedAt: { type: Date },
      dealerConfirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      actualDeliveryDate: { type: String, default: '', maxlength: 30 },
      actualDeliveryTime: { type: String, default: '', maxlength: 30 },
      handoverNotes: { type: String, default: '', maxlength: 1000 },
      handoverReceipt: {
        url: { type: String, default: '' },
        publicId: { type: String, default: '' },
        resourceType: { type: String, default: 'image' },
        originalName: { type: String, default: '' },
      },
      buyerConfirmedAt: { type: Date },
      buyerConfirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      buyerNote: { type: String, default: '', maxlength: 1000 },
      completedAt: { type: Date },
      history: [
        {
          at: { type: Date, default: Date.now },
          actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
          actorRole: { type: String, default: 'system' },
          action: { type: String, required: true },
          fromStatus: String,
          toStatus: String,
          note: { type: String, default: '', maxlength: 1000 },
        },
      ],
    },
  },
  { timestamps: true }
);

purchaseSchema.pre('validate', function ensureReferenceId(next) {
  if (!this.purchaseReferenceId && this._id) {
    const year = (this.createdAt || new Date()).getFullYear();
    this.purchaseReferenceId = `PUR-${year}-${String(this._id).slice(-8).toUpperCase()}`;
  }
  next();
});

// One purchase per buyer per group.
purchaseSchema.index({ group: 1, buyer: 1 }, { unique: true });
purchaseSchema.index({ group: 1, status: 1 });
purchaseSchema.index({ dealer: 1, status: 1 });
purchaseSchema.index({ buyer: 1, createdAt: -1 });
purchaseSchema.index({ status: 1, createdAt: -1 });
purchaseSchema.index({ status: 1, totalAmount: 1 });
purchaseSchema.index({ createdAt: -1 });
purchaseSchema.index({ 'delivery.status': 1, createdAt: -1 });
purchaseSchema.index({ isDeleted: 1, dealer: 1, createdAt: -1 });

module.exports = mongoose.model('Purchase', purchaseSchema);
module.exports.PURCHASE_STATUS = PURCHASE_STATUS;
module.exports.DELIVERY_STATUS = DELIVERY_STATUS;
module.exports.DOCUMENT_TYPES = DOCUMENT_TYPES;
