const DealerBilling = require('../models/DealerBilling');
const { computeSuccessFee, round2 } = require('../utils/money');
const { getSetting } = require('./settings.service');

/** Idempotent: one invoice per verified purchase. */
async function generateBillForPurchase(purchase) {
  const existing = await DealerBilling.findOne({ purchase: purchase._id });
  if (existing) return existing;

  const feePercent = Number(await getSetting('successFeePercent'));
  const saleAmount = round2(purchase.totalAmount);
  const successFee = computeSuccessFee(saleAmount, feePercent);
  const year = new Date().getFullYear();
  const suffix = String(purchase._id).slice(-6).toUpperCase();
  const invoiceNumber = `INV-${year}-${suffix}`;

  try {
    return await DealerBilling.create({
      dealer: purchase.dealer,
      purchase: purchase._id,
      group: purchase.group,
      invoiceNumber,
      saleAmount,
      feePercent,
      successFee,
      status: 'pending',
    });
  } catch (err) {
    // Concurrent verification: fetch the already-created invoice.
    if (err.code === 11000) return DealerBilling.findOne({ purchase: purchase._id });
    throw err;
  }
}

async function markBillStatus(billId, status) {
  return DealerBilling.findByIdAndUpdate(
    billId,
    { $set: { status, paidAt: status === 'paid' ? new Date() : undefined } },
    { new: true }
  );
}

async function revenueStats() {
  const [result] = await DealerBilling.aggregate([
    {
      $group: {
        _id: null,
        totalBilled: { $sum: '$successFee' },
        totalCollected: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, '$successFee', 0] } },
        totalOutstanding: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, '$successFee', 0] } },
        invoiceCount: { $sum: 1 },
        saleVolume: { $sum: '$saleAmount' },
      },
    },
  ]);
  return result || { totalBilled: 0, totalCollected: 0, totalOutstanding: 0, invoiceCount: 0, saleVolume: 0 };
}

module.exports = { generateBillForPurchase, markBillStatus, revenueStats };
