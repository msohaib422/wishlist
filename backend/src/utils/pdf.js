/**
 * Minimal dependency-free PDF 1.4 writer for financial documents.
 * Supports Helvetica text, rules and filled rectangles — enough for a clean,
 * deterministic, print-ready invoice without adding a runtime dependency.
 */

const PAGE = { width: 595.28, height: 841.89 }; // A4 in points

function escapeText(value) {
  return String(value ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function approxWidth(value, size, bold = false) {
  return String(value ?? '').length * size * (bold ? 0.55 : 0.5);
}

class PdfDocument {
  constructor() {
    this.operations = [];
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

  money(value, currency = 'INR') {
    const n = Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    return `${currency} ${n}`;
  }

  build() {
    const content = this.operations.join('\n');
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>`,
      `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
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
