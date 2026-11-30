const mongoose = require('mongoose');

/**
 * Immutable dealer sale invoice raised automatically when a purchase is
 * verified. This is the dealer → buyer sale document, distinct from
 * DealerBilling (the platform's success-fee invoice to the dealer).
 *
 * Issued invoices are never edited. Corrections are appended as credit notes.
 */
const dealerInvoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true, maxlength: 60 },
    purchase: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', required: true, unique: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'DealerOffer', required: true },
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    snapshots: {
      dealer: {
        businessName: String,
        businessType: String,
        gstin: String,
        phone: String,
        address: String,
      },
      buyer: { name: String, email: String },
      group: { title: String },
      vehicle: { manufacturer: String, model: String, variant: String, year: Number },
    },

    currency: { type: String, default: 'INR', maxlength: 8 },
    description: { type: String, default: 'Vehicle sale — group purchase', maxlength: 300 },
    quantity: { type: Number, default: 1, min: 1, max: 10 },
    unitPrice: { type: Number, required: true, min: 0 },
    deliveryCharges: { type: Number, default: 0, min: 0 },
    taxes: { type: Number, default: 0, min: 0 },
    taxNote: { type: String, default: '', maxlength: 300 },
    totalPayable: { type: Number, required: true, min: 0 },
    totalPayableSource: { type: String, default: '' },

    verifiedAt: { type: Date, required: true },
    generatedAt: { type: Date, default: Date.now },
    paymentStatus: { type: String, enum: ['pending', 'paid', 'written_off'], default: 'pending' },
    paymentNote: { type: String, default: '', maxlength: 500 },

    /** Append-only correction records — never mutate an issued invoice. */
    adjustments: [
      {
        type: { type: String, enum: ['credit_note'], default: 'credit_note' },
        reference: { type: String, required: true, maxlength: 60 },
        amount: { type: Number, required: true, min: 0 },
        reason: { type: String, required: true, maxlength: 1000 },
        createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    immutable: { type: Boolean, default: true },
  },
  { timestamps: true }
);

dealerInvoiceSchema.index({ dealer: 1, generatedAt: -1 });
dealerInvoiceSchema.index({ buyer: 1, generatedAt: -1 });
dealerInvoiceSchema.index({ generatedAt: -1 });

module.exports = mongoose.model('DealerInvoice', dealerInvoiceSchema);
