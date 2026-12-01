/** Money helpers — all amounts are INR rupees stored as numbers rounded to 2 decimals. */
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Success fee (dealer) for a verified sale. */
const computeSuccessFee = (saleAmount, feePercent) =>
  round2((Number(saleAmount) * Number(feePercent)) / 100);

module.exports = { round2, computeSuccessFee };
