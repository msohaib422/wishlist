const DealerInvoice = require('../models/DealerInvoice');
const Dealer = require('../models/Dealer');
const User = require('../models/User');
const Group = require('../models/Group');
const Vehicle = require('../models/Vehicle');
const Manufacturer = require('../models/Manufacturer');
const { PdfDocument, PAGE } = require('../utils/pdf');

function hasValue(value) {
  return value !== undefined && value !== null && value !== '';
}

/** Transparent total: explicit dealer total wins, otherwise agreed amount + actual charges. */
function computePayable(purchase) {
  const snapshot = purchase.quotationSnapshot || {};
  const agreed = Number(purchase.totalAmount) || 0;
  const deliveryCharges = Number(snapshot.deliveryCharges) || 0;
  const taxes = Number(snapshot.taxes) || 0;
  const explicit = hasValue(snapshot.totalPayable)
    ? Number(snapshot.totalPayable)
    : hasValue(snapshot.onRoadPrice)
      ? Number(snapshot.onRoadPrice)
      : null;
  return {
    unitPrice: Number(purchase.unitPrice) || 0,
    quantity: Number(purchase.quantity) || 1,
    deliveryCharges,
    taxes,
    taxNote: taxes ? 'Taxes as declared by the dealer in the selected quotation.' : 'Not applicable — no tax amount was declared in the quotation.',
    totalPayable: explicit ?? agreed + deliveryCharges + taxes,
    totalPayableSource: explicit != null ? (snapshot.totalPayableSource || 'quotation_total') : 'agreed_amount_plus_declared_charges',
  };
}

async function buildSnapshots(purchase) {
  const [dealer, buyer, group] = await Promise.all([
    Dealer.findById(purchase.dealer).lean(),
    User.findById(purchase.buyer).select('name email').lean(),
    Group.findById(purchase.group).select('title vehicle').lean(),
  ]);
  let vehicle = null;
  if (group?.vehicle) {
    vehicle = await Vehicle.findById(group.vehicle).populate({ path: 'manufacturer', select: 'name' }).lean();
  }
  const address = dealer?.address
    ? [dealer.address.line1, dealer.address.line2, dealer.address.city, dealer.address.state, dealer.address.pincode].filter(Boolean).join(', ')
    : '';
  return {
    dealer: {
      businessName: dealer?.businessName || 'Dealer',
      businessType: dealer?.businessType || '',
      gstin: dealer?.gstin || '',
      phone: dealer?.phone || '',
      address,
    },
    buyer: { name: buyer?.name || 'Buyer', email: buyer?.email || '' },
    group: { title: group?.title || '' },
    vehicle: {
      manufacturer: vehicle?.manufacturer?.name || (typeof vehicle?.manufacturer === 'string' ? vehicle.manufacturer : '') || '',
      model: vehicle?.model || '',
      variant: vehicle?.variant || '',
      year: vehicle?.year || null,
    },
  };
}

/** Idempotent: exactly one immutable dealer invoice per verified purchase. */
async function generateDealerInvoice(purchase, verifiedBy, session = null) {
  const existing = await DealerInvoice.findOne({ purchase: purchase._id }).session(session || null).lean();
  if (existing) return existing;

  const payable = computePayable(purchase);
  const snapshots = await buildSnapshots(purchase);
  const year = (purchase.verifiedAt || new Date()).getFullYear();
  const shortRef = String(purchase._id).slice(-8).toUpperCase();
  const description = [snapshots.vehicle.manufacturer, snapshots.vehicle.model, snapshots.vehicle.variant]
    .filter(Boolean)
    .join(' ') || 'Vehicle purchase';

  const create = (invoiceNumber) =>
    DealerInvoice.create(
      [{
        invoiceNumber,
        purchase: purchase._id,
        group: purchase.group,
        offer: purchase.offer,
        dealer: purchase.dealer,
        buyer: purchase.buyer,
        verifiedBy,
        snapshots,
        currency: purchase.quotationSnapshot?.currency || 'INR',
        description,
        quantity: payable.quantity,
        unitPrice: payable.unitPrice,
        deliveryCharges: payable.deliveryCharges,
        taxes: payable.taxes,
        taxNote: payable.taxNote,
        totalPayable: payable.totalPayable,
        totalPayableSource: payable.totalPayableSource,
        verifiedAt: purchase.verifiedAt || new Date(),
        generatedAt: new Date(),
      }],
      session ? { session } : {}
    ).then((rows) => rows[0]);

  try {
    return await create(`INV-${year}-${shortRef}`);
  } catch (err) {
    if (err.code === 11000) {
      const found = await DealerInvoice.findOne({ purchase: purchase._id }).session(session || null).lean();
      if (found) return found;
      // Extremely unlikely short-ref collision: retry with the full reference.
      return create(`INV-${year}-${String(purchase._id).toUpperCase()}`);
    }
    throw err;
  }
}

async function getInvoiceForPurchase(purchaseId) {
  return DealerInvoice.findOne({ purchase: purchaseId }).lean();
}

/** Append-only credit note. The issued invoice's original amounts are untouched. */
async function addAdjustment(invoice, { amount, reason, actor }) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) throw new Error('Adjustment amount must be positive');
  if (!String(reason || '').trim()) throw new Error('Adjustment reason is required');
  const reference = `CN-${String(invoice._id).slice(-8).toUpperCase()}-${invoice.adjustments.length + 1}`;
  await DealerInvoice.updateOne(
    { _id: invoice._id },
    {
      $push: {
        adjustments: {
          type: 'credit_note',
          reference,
          amount: value,
          reason: String(reason).trim(),
          createdBy: actor,
          createdAt: new Date(),
        },
      },
    }
  );
  return DealerInvoice.findById(invoice._id).lean();
}

const INK = [0.09, 0.12, 0.16];
const MUTED = [0.42, 0.46, 0.52];
const LINE = [0.86, 0.88, 0.91];

function buildInvoicePdf(invoice) {
  const pdf = new PdfDocument();
  const currency = invoice.currency || 'INR';
  const s = invoice.snapshots || {};
  const right = PAGE.width - 40;

  // Masthead
  pdf.rect(0, 0, PAGE.width, 96, { fill: INK });
  pdf.text(40, 36, 'WISHLIST', { font: 'F2', size: 20, color: [1, 1, 1] });
  pdf.text(40, 58, 'DEALER SALE INVOICE', { size: 9, color: [0.72, 0.76, 0.82] });
  pdf.text(right, 34, invoice.invoiceNumber, { font: 'F2', size: 13, color: [1, 1, 1], align: 'right' });
  pdf.text(right, 54, `Generated ${new Date(invoice.generatedAt).toISOString().slice(0, 10)}`, { size: 9, color: [0.72, 0.76, 0.82], align: 'right' });

  // Parties
  pdf.text(40, 128, 'BILLED TO', { font: 'F2', size: 9, color: MUTED });
  pdf.text(40, 146, s.buyer?.name || 'Buyer', { font: 'F2', size: 12 });
  if (s.buyer?.email) pdf.text(40, 162, s.buyer.email, { size: 9, color: MUTED });
  if (s.group?.title) pdf.text(40, 178, `Group: ${s.group.title}`, { size: 9, color: MUTED });

  pdf.text(318, 128, 'SOLD BY', { font: 'F2', size: 9, color: MUTED });
  pdf.text(318, 146, s.dealer?.businessName || 'Dealer', { font: 'F2', size: 12 });
  const dealerLines = [s.dealer?.gstin ? `GSTIN: ${s.dealer.gstin}` : '', s.dealer?.phone || '', s.dealer?.address || ''].filter(Boolean);
  dealerLines.slice(0, 3).forEach((line, i) => pdf.text(318, 162 + i * 14, line, { size: 9, color: MUTED }));

  pdf.line(40, 214, right, 214, { color: LINE, lineWidth: 1 });

  // Metadata
  pdf.text(40, 236, 'Purchase reference', { size: 9, color: MUTED });
  pdf.text(200, 236, String(invoice.purchase), { size: 9 });
  pdf.text(40, 252, 'Quotation reference', { size: 9, color: MUTED });
  pdf.text(200, 252, String(invoice.offer), { size: 9 });
  pdf.text(40, 268, 'Verified on', { size: 9, color: MUTED });
  pdf.text(200, 268, new Date(invoice.verifiedAt).toISOString().slice(0, 10), { size: 9 });
  pdf.text(40, 284, 'Payment status', { size: 9, color: MUTED });
  pdf.text(200, 284, String(invoice.paymentStatus).toUpperCase(), { size: 9, font: 'F2' });

  // Line items
  const top = 320;
  pdf.rect(40, top, right - 40, 30, { fill: [0.96, 0.97, 0.98] });
  pdf.text(48, top + 19, 'DESCRIPTION', { font: 'F2', size: 9, color: MUTED });
  pdf.text(370, top + 19, 'QTY', { font: 'F2', size: 9, color: MUTED, align: 'right' });
  pdf.text(440, top + 19, 'UNIT PRICE', { font: 'F2', size: 9, color: MUTED, align: 'right' });
  pdf.text(right - 8, top + 19, 'AMOUNT', { font: 'F2', size: 9, color: MUTED, align: 'right' });

  const description = String(invoice.description || 'Vehicle purchase');
  const chunks = description.match(/.{1,52}(\s|$)/g) || [description];
  let y = top + 48;
  chunks.slice(0, 3).forEach((chunk, i) => pdf.text(48, y + i * 13, chunk.trim(), { size: 10 }));
  pdf.text(370, y, String(invoice.quantity), { size: 10, align: 'right' });
  pdf.text(440, y, pdf.money(invoice.unitPrice, currency), { size: 10, align: 'right' });
  pdf.text(right - 8, y, pdf.money(invoice.unitPrice * invoice.quantity, currency), { size: 10, align: 'right' });
  y += 26;
  pdf.line(40, y, right, y, { color: LINE });

  // Charges
  y += 22;
  pdf.text(430, y, 'Agreed vehicle amount', { size: 9, color: MUTED, align: 'right' });
  pdf.text(right - 8, y, pdf.money(invoice.unitPrice * invoice.quantity, currency), { size: 9, align: 'right' });
  y += 18;
  pdf.text(430, y, 'Delivery charges', { size: 9, color: MUTED, align: 'right' });
  pdf.text(right - 8, y, invoice.deliveryCharges ? pdf.money(invoice.deliveryCharges, currency) : 'Not applicable', { size: 9, align: 'right' });
  y += 18;
  pdf.text(430, y, 'Taxes', { size: 9, color: MUTED, align: 'right' });
  pdf.text(right - 8, y, invoice.taxes ? pdf.money(invoice.taxes, currency) : 'Not applicable', { size: 9, align: 'right' });
  y += 12;
  pdf.line(430, y, right, y, { color: INK, lineWidth: 1.2 });
  y += 22;
  pdf.text(430, y, 'TOTAL PAYABLE', { font: 'F2', size: 11, align: 'right' });
  pdf.text(right - 8, y, pdf.money(invoice.totalPayable, currency), { font: 'F2', size: 13, align: 'right' });
  y += 18;
  pdf.text(430, y, invoice.totalPayableSource.replace(/_/g, ' '), { size: 8, color: MUTED, align: 'right' });

  // Notes & adjustments
  y += 34;
  pdf.text(40, y, 'BASIS OF CHARGES', { font: 'F2', size: 9, color: MUTED });
  y += 15;
  pdf.text(40, y, String(invoice.taxNote || '').slice(0, 110), { size: 9, color: MUTED });
  if (invoice.adjustments?.length) {
    y += 30;
    pdf.text(40, y, 'CREDIT NOTES (POST-ISSUE ADJUSTMENTS)', { font: 'F2', size: 9, color: MUTED });
    invoice.adjustments.slice(0, 5).forEach((adj, i) => {
      y += 15;
      pdf.text(40, y, `${adj.reference} - ${pdf.money(adj.amount, currency)} - ${String(adj.reason).slice(0, 60)}`, { size: 8, color: MUTED });
    });
  }

  // Footer
  pdf.line(40, PAGE.height - 74, right, PAGE.height - 74, { color: LINE });
  pdf.text(40, PAGE.height - 56, 'Authorized verification reference', { size: 8, color: MUTED });
  pdf.text(40, PAGE.height - 42, String(invoice.verifiedBy), { size: 8 });
  pdf.text(right, PAGE.height - 42, 'Issued by Wishlist · immutable financial record', { size: 8, color: MUTED, align: 'right' });

  return pdf.build();
}

module.exports = {
  computePayable,
  generateDealerInvoice,
  getInvoiceForPurchase,
  addAdjustment,
  buildInvoicePdf,
};
