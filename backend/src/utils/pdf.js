/**
 * Minimal dependency-free PDF 1.4 writer for financial documents.
 * Supports Helvetica text, rules and filled rectangles — enough for a clean,
 * deterministic, print-ready invoice without adding a runtime dependency.
 */

const { formatMoney, DEFAULT_CURRENCY } = require('./money');

const PAGE = { width: 595.28, height: 841.89 }; // A4 in points

/**
 * Helvetica/WinAnsi can only draw ASCII reliably in this minimal writer.
 * Map common Unicode punctuation and currency marks to visible ASCII
 * equivalents instead of replacing them with '?' — that conversion was the
 * source of the stray question marks in the branding and headings.
 */
const UNICODE_ASCII = {
  '\u2018': "'", '\u2019': "'", '\u201A': "'", '\u201B': "'",
  '\u201C': '"', '\u201D': '"', '\u201E': '"', '\u201F': '"',
  '\u2013': '-', '\u2014': '-', '\u2015': '-', '\u2212': '-', '\u2010': '-',
  '\u2026': '...', '\u2022': '-', '\u00B7': '-', '\u00A0': ' ',
  '\u20A8': 'Rs.', '\u20B9': 'Rs.', '\u00A3': 'GBP ', '\u20AC': 'EUR ',
  '\u00AE': '(R)', '\u2122': '(TM)', '\u00B0': ' deg ', '\u00D7': 'x',
};

function escapeText(value) {
  const transliterated = String(value ?? '')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2010-\u2015\u2212\u2022\u00B7]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/\u20A8|\u20B9/g, 'Rs.')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');

  // Drop any remaining non-ASCII glyph rather than rendering a '?' artifact.
  const ascii = Array.from(transliterated)
    .map((ch) => {
      const code = ch.codePointAt(0);
      if (code < 128) return ch;
      return UNICODE_ASCII[ch] || '';
    })
    .join('');

  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function approxWidth(value, size, bold = false) {
  return String(value ?? '').length * size * (bold ? 0.55 : 0.5);
}

class PdfDocument {
  constructor() {
    this.pages = [[]];
  }

  get operations() {
    return this.pages[this.pages.length - 1];
  }

  addPage() {
    this.pages.push([]);
    return this;
  }

  text(x, y, value, { size = 10, font = 'F1', color = [0.08, 0.11, 0.16], align = 'left', width = 0 } = {}) {
    let tx = x;
    if (align === 'right') tx = x - approxWidth(value, size, font === 'F2');
    if (align === 'center') tx = x - approxWidth(value, size, font === 'F2') / 2;
    const [r, g, b] = color;
    this.operations.push(
      `BT /${font} ${size} Tf ${r} ${g} ${b} rg 1 0 0 1 ${tx.toFixed(2)} ${(PAGE.height - y).toFixed(2)} Tm (${escapeText(value)}) Tj ET`
    );
    return this;
  }

  rect(x, y, w, h, { fill = [1, 1, 1], stroke = null, lineWidth = 0.6 } = {}) {
    const [fr, fg, fb] = fill;
    this.operations.push(`${fr} ${fg} ${fb} rg ${x.toFixed(2)} ${(PAGE.height - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    if (stroke) {
      const [sr, sg, sb] = stroke;
      this.operations.push(`${sr} ${sg} ${sb} RG ${lineWidth} w ${x.toFixed(2)} ${(PAGE.height - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
    }
    return this;
  }

  line(x1, y1, x2, y2, { color = [0.86, 0.88, 0.91], lineWidth = 0.6 } = {}) {
    const [r, g, b] = color;
    this.operations.push(
      `${r} ${g} ${b} RG ${lineWidth} w ${x1.toFixed(2)} ${(PAGE.height - y1).toFixed(2)} m ${x2.toFixed(2)} ${(PAGE.height - y2).toFixed(2)} l S`
    );
    return this;
  }

  money(value, currency = DEFAULT_CURRENCY) {
    return formatMoney(value, currency);
  }

  build() {
    // Object 1: Catalog, Object 2: Pages, Object 3: Helvetica, Object 4: Helvetica-Bold
    // Followed by pairs of (Page, Content) for each page in this.pages
    const pageCount = this.pages.length;
    const pageObjectIds = [];
    const dynamicObjects = [];
    let nextId = 5;

    for (let i = 0; i < pageCount; i += 1) {
      const pageId = nextId++;
      const contentId = nextId++;
      pageObjectIds.push(`${pageId} 0 R`);
      const content = this.pages[i].join('\n');
      dynamicObjects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      dynamicObjects.push(
        `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`
      );
    }

    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids [${pageObjectIds.join(' ')}] /Count ${pageCount} >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      ...dynamicObjects,
    ];

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((object, index) => {
      offsets.push(Buffer.byteLength(pdf, 'latin1'));
      pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });
    const xrefPosition = Buffer.byteLength(pdf, 'latin1');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPosition}\n%%EOF`;
    return Buffer.from(pdf, 'latin1');
  }
}

module.exports = { PdfDocument, PAGE };
