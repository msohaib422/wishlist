/**
 * Zero-dependency QR Code matrix generator (Byte mode, ECC Level L, Versions 1-6).
 * Generates a boolean 2D matrix (true = dark module) suitable for crisp vector
 * rendering in PDF documents and SVGs.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(deg) {
  let poly = [1];
  for (let i = 0; i < deg; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Array(data.length + ecCount).fill(0);
  for (let i = 0; i < data.length; i += 1) res[i] = data[i];
  for (let i = 0; i < data.length; i += 1) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Version specs for ECC Level L (single block for v1-v5, 2 blocks for v6)
const VERSIONS = [
  { version: 1, size: 21, dataBytes: 19, ecBytes: 7, blocks: 1, align: [] },
  { version: 2, size: 25, dataBytes: 34, ecBytes: 10, blocks: 1, align: [6, 18] },
  { version: 3, size: 29, dataBytes: 55, ecBytes: 15, blocks: 1, align: [6, 22] },
  { version: 4, size: 33, dataBytes: 80, ecBytes: 20, blocks: 1, align: [6, 26] },
  { version: 5, size: 37, dataBytes: 108, ecBytes: 26, blocks: 1, align: [6, 30] },
  { version: 6, size: 41, dataBytes: 136, ecBytes: 18, blocks: 2, align: [6, 34] },
];

// Format info for ECC Level L (01) + Mask 0..7, precomputed with BCH(15,5) + XOR 0x5412
const FORMAT_INFO_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976,
];

function encodeBytes(text) {
  const bytes = Array.from(Buffer.from(String(text || ''), 'utf8'));
  // 4 bits mode (0100 = byte) + 8 bits length + data + 4 bits terminator
  const spec = VERSIONS.find((v) => v.dataBytes >= Math.ceil((12 + bytes.length * 8 + 4) / 8)) || VERSIONS[VERSIONS.length - 1];
  const maxBytes = spec.dataBytes - 2; // conservative cap for 12-bit header + terminator
  const payload = bytes.slice(0, maxBytes);

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  const totalBits = spec.dataBytes * 8;
  for (let i = 0; i < 4 && bits.length < totalBits; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    codewords.push(byte);
  }
  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < spec.dataBytes) {
    codewords.push(pads[padIdx % 2]);
    padIdx += 1;
  }

  let finalBytes;
  if (spec.blocks === 1) {
    finalBytes = [...codewords, ...rsEncode(codewords, spec.ecBytes)];
  } else {
    const blockLen = spec.dataBytes / spec.blocks;
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < spec.blocks; b += 1) {
      const slice = codewords.slice(b * blockLen, (b + 1) * blockLen);
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, spec.ecBytes));
    }
    finalBytes = [];
    for (let i = 0; i < blockLen; i += 1) {
      for (let b = 0; b < spec.blocks; b += 1) finalBytes.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < spec.ecBytes; i += 1) {
      for (let b = 0; b < spec.blocks; b += 1) finalBytes.push(ecBlocks[b][i]);
    }
  }

  return { spec, finalBytes };
}

function generateQrMatrix(text) {
  const { spec, finalBytes } = encodeBytes(text);
  const n = spec.size;
  const modules = Array.from({ length: n }, () => new Array(n).fill(false));
  const reserved = Array.from({ length: n }, () => new Array(n).fill(false));

  const setModule = (r, c, val, isReserved = true) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    modules[r][c] = Boolean(val);
    if (isReserved) reserved[r][c] = true;
  };

  const drawFinder = (top, left) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setModule(rr, cc, inOuter && (onBorder || inCenter), true);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i += 1) {
    setModule(6, i, i % 2 === 0, true);
    setModule(i, 6, i % 2 === 0, true);
  }

  // Alignment patterns
  const centers = spec.align;
  for (const r of centers) {
    for (const c of centers) {
      if ((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setModule(r + dr, c + dc, dark, true);
        }
      }
    }
  }

  // Dark module & reserve format info areas
  setModule(n - 8, 8, true, true);
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][n - 1 - i] = true;
    reserved[n - 1 - i][8] = true;
  }

  // Data bit stream
  const dataBits = [];
  for (const byte of finalBytes) {
    for (let i = 7; i >= 0; i -= 1) dataBits.push((byte >> i) & 1);
  }

  // Place data bits in zig-zag columns
  let bitIdx = 0;
  let up = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1; // skip timing column
    for (let step = 0; step < n; step += 1) {
      const row = up ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = col - dx;
        if (reserved[row][c]) continue;
        const bit = bitIdx < dataBits.length ? dataBits[bitIdx++] : 0;
        // Mask 0: (row + col) % 2 === 0
        const masked = ((row + c) % 2 === 0) ? bit ^ 1 : bit;
        modules[row][c] = Boolean(masked);
      }
    }
    up = !up;
  }

  // Write format info for Mask 0, ECC L
  const fmt = FORMAT_INFO_L[0];
  for (let i = 0; i < 15; i += 1) {
    const bit = Boolean((fmt >> i) & 1);
    if (i < 6) modules[i][8] = bit;
    else if (i < 8) modules[i + 1][8] = bit;
    else modules[n - 15 + i][8] = bit;

    if (i < 8) modules[8][n - 1 - i] = bit;
    else if (i < 9) modules[8][7] = bit;
    else modules[8][14 - i] = bit;
  }

  return modules;
}

/** Draw a QR code directly into a PdfDocument as crisp vector rectangles. */
function drawQrToPdf(pdf, text, x, y, size = 76) {
  const matrix = generateQrMatrix(text);
  const count = matrix.length;
  const quiet = 2;
  const moduleSize = size / (count + quiet * 2);
  pdf.rect(x, y, size, size, { fill: [1, 1, 1], stroke: [0.86, 0.88, 0.91], lineWidth: 0.6 });
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (matrix[r][c]) {
        pdf.rect(
          x + (c + quiet) * moduleSize,
          y + (r + quiet) * moduleSize,
          moduleSize + 0.05,
          moduleSize + 0.05,
          { fill: [0.07, 0.1, 0.15] }
        );
      }
    }
  }
}

module.exports = { generateQrMatrix, drawQrToPdf };
