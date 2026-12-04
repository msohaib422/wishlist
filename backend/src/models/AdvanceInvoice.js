const mongoose = require('mongoose');

/**
 * Dealer-issued advance payment invoice for one buyer's purchase.
 *
 * This is deliberately separate from DealerInvoice (the sale invoice raised
 * when an admin verifies a purchase). An advance invoice is raised earlier by
 * the dealer, carries its own immutable snapshot of bank details / percentage
 * / amounts, and has its own evidence + verification lifecycle.
 *
 * Issued invoices are never recalculated: later changes to dealer settings can
 * never alter a historical invoice.
 */
const PAYMENT_STATUS = ['awaiting_payment', 'verification_pending', 'verified', 'rejected'];

const EVIDENCE_STATUSES = ['active', 'superseded'];

const advanceInvoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true, maxlength: 60 },
    purchase: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', required: true, unique: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerOffer', required: true },
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    /** Everything the document displayed at issue time is frozen here. */
    snapshots: {
      dealer: {
        businessName: String,
        businessType: String,
        gstin: String,
        phone: String,
        email: String,
        address: String,
        bank: {
          bankName: String,
          accountHolderName: String,
          accountNumber: String,
          iban: String,
          paymentInstructions: String,
        },
      },
      buyer: { name: String, email: String },
      group: { title: String },
      vehicle: {
        manufacturer: String,
        model: String,
        variant: String,
        year: Number,
        details: String,
      },
    },

    currency: { type: String, default: 'PKR', maxlength: 8 },
    /** The authoritative original vehicle price at purchase initiation. */
    originalPrice: { type: Number, required: true, min: 0 },
    advancePercent: { type: Number, required: true, min: 0, max: 100 },
    advanceAmount: { type: Number, required: true, min: 0 },
    remainingBalance: { type: Number, required: true, min: 0 },

    issuedAt: { type: Date, default: Date.now },
    paymentStatus: { type: String, enum: PAYMENT_STATUS, default: 'awaiting_payment' },

    /** Buyer-uploaded transfer evidence. Old documents are superseded, never deleted. */
    evidence: [
      {
        url: { type: String, required: true },
        publicId: { type: String, default: '' },
        resourceType: { type: String, default: 'image' },
        originalName: { type: String, default: '' },
        note: { type: String, default: '', maxlength: 500 },
        uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        uploadedAt: { type: Date, default: Date.now },
        status: { type: String, enum: EVIDENCE_STATUSES, default: 'active' },
      },
    ],

    verification: {
      reviewer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      decidedAt: { type: Date },
      decision: { type: String, enum: ['verified', 'rejected'], default: null },
      note: { type: String, default: '', maxlength: 1000 },
      resubmissionCount: { type: Number, default: 0, min: 0 },
    },

    /** Append-only action history; every transition comes from a real action. */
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

    immutable: { type: Boolean, default: true },
  },
  { timestamps: true }
);

advanceInvoiceSchema.index({ dealer: 1, issuedAt: -1 });
advanceInvoiceSchema.index({ buyer: 1, issuedAt: -1 });
advanceInvoiceSchema.index({ issuedAt: -1 });

module.exports = mongoose.model('AdvanceInvoice', advanceInvoiceSchema);
module.exports.PAYMENT_STATUS = PAYMENT_STATUS;
