/**
 * Money helpers. Monetary amounts are stored as plain numbers (major units,
 * rounded to 2 decimals) with the currency code stored explicitly beside them.
 *
 * The platform standard is Pakistani Rupee (PKR). No implicit conversion or
 * exchange rate is ever applied — a non-PKR quotation cannot be relabelled as
 * PKR by a purchase.
 */
const DEFAULT_CURRENCY = 'PKR';
const CURRENCY_NAME = 'Pakistani Rupee';
const CURRENCY_SYMBOL = 'Rs.';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Rs. 1,250,000.00 — always grouped and always two decimals. */
function formatMoney(value, currency = DEFAULT_CURRENCY) {
  const code = currency || DEFAULT_CURRENCY;
  const n = Number(value || 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return code === DEFAULT_CURRENCY ? `${CURRENCY_SYMBOL} ${n}` : `${code} ${n}`;
}

/** Success fee (dealer) for a verified sale. */
const computeSuccessFee = (saleAmount, feePercent) =>
  round2((Number(saleAmount) * Number(feePercent)) / 100);

module.exports = { round2, computeSuccessFee, DEFAULT_CURRENCY, CURRENCY_NAME, CURRENCY_SYMBOL, formatMoney };
