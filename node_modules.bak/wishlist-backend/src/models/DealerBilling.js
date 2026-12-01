const mongoose = require('mongoose');

/** Success-fee invoice raised against a dealership for each verified sale. */
const dealerBillingSchema = new mongoose.Schema(
  {
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', required: true },
    purchase: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', required: true, unique: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    invoiceNumber: { type: String, required: true, unique: true },
    saleAmount: { type: Number, required: true, min: 0 },
    feePercent: { type: Number, required: true, min: 0, max: 100 },
    successFee: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['pending', 'paid', 'cancelled'], default: 'pending' },
    billedAt: { type: Date, default: Date.now },
    paidAt: { type: Date },
    notes: { type: String, default: '', maxlength: 1000 },
  },
  { timestamps: true }
);

dealerBillingSchema.index({ dealer: 1, status: 1 });
dealerBillingSchema.index({ createdAt: -1 });

module.exports = mongoose.model('DealerBilling', dealerBillingSchema);
