// Pure logic shared by the browser app and node tests. No DOM, no network.

export const BARCODE_FORMATS = [
  { id: 'CODE128', label: 'Code 128' },
  { id: 'EAN13', label: 'EAN-13' },
  { id: 'EAN8', label: 'EAN-8' },
  { id: 'UPC', label: 'UPC-A' },
  { id: 'CODE39', label: 'Code 39' },
  { id: 'ITF14', label: 'ITF-14' },
  { id: 'codabar', label: 'Codabar' },
];

export const formatLabel = id =>
  (BARCODE_FORMATS.find(f => f.id === id) || {}).label || id;

// GTIN check digit (EAN-13 / EAN-8 / UPC-A / ITF-14 all use it):
// from the rightmost body digit, weights alternate 3, 1, 3, 1…
export function gtinCheckDigit(body) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const d = Number(body[body.length - 1 - i]);
    sum += d * (i % 2 === 0 ? 3 : 1);
  }
  return String((10 - (sum % 10)) % 10);
}

const NUMERIC = { EAN13: 13, EAN8: 8, UPC: 12, ITF14: 14 };

// Validate content for a barcode format; auto-complete the check digit when
// the user typed one digit short. Returns { ok, value } or { ok:false, error }.
export function validateBarcode(format, raw) {
  const value = String(raw ?? '').trim();
  if (!value) return { ok: false, error: 'Enter some content first.' };

  if (NUMERIC[format]) {
    const len = NUMERIC[format];
    if (!/^\d+$/.test(value))
      return { ok: false, error: `${formatLabel(format)} needs digits only.` };
    if (value.length === len - 1)
      return { ok: true, value: value + gtinCheckDigit(value) };
    if (value.length === len) {
      const expected = gtinCheckDigit(value.slice(0, -1));
      if (value.endsWith(expected)) return { ok: true, value };
      return { ok: false, error: `Check digit should be ${expected}, not ${value.at(-1)}.` };
    }
    return { ok: false, error: `${formatLabel(format)} needs ${len - 1} or ${len} digits (you typed ${value.length}).` };
  }

  if (format === 'CODE128') {
    if (/[^\x20-\x7e]/.test(value))
      return { ok: false, error: 'Code 128 supports ASCII only — use QR Code for other text.' };
    return { ok: true, value };
  }
  if (format === 'CODE39') {
    const v = value.toUpperCase();
    if (!/^[0-9A-Z .$/+%-]+$/.test(v))
      return { ok: false, error: 'Code 39 allows A–Z, 0–9 and - . $ / + % space.' };
    return { ok: true, value: v };
  }
  if (format === 'codabar') {
    const v = value.toUpperCase();
    if (!/^[ABCD][0-9\-$:/.+]+[ABCD]$/.test(v))
      return { ok: false, error: 'Codabar must start and end with A, B, C or D, e.g. A12345B.' };
    return { ok: true, value: v };
  }
  return { ok: false, error: `Unknown barcode format: ${format}` };
}

// Map a scanned code (ZXing format name) to what we regenerate.
// Formats we cannot regenerate are converted, with a note for the user.
export function convertScanned(zxingFormat, content) {
  const direct = {
    QR_CODE: { kind: 'qr', format: 'QR' },
    CODE_128: { kind: 'barcode', format: 'CODE128' },
    EAN_13: { kind: 'barcode', format: 'EAN13' },
    EAN_8: { kind: 'barcode', format: 'EAN8' },
    UPC_A: { kind: 'barcode', format: 'UPC' },
    CODE_39: { kind: 'barcode', format: 'CODE39' },
    CODABAR: { kind: 'barcode', format: 'codabar' },
  };
  if (direct[zxingFormat])
    return { ...direct[zxingFormat], content, detected: labelOf(zxingFormat), note: '' };

  if (zxingFormat === 'ITF' && /^\d{14}$/.test(content))
    return { kind: 'barcode', format: 'ITF14', content, detected: 'ITF-14', note: '' };

  const toCode128 = ['CODE_93', 'UPC_E', 'ITF'];
  if (toCode128.includes(zxingFormat) && !/[^\x20-\x7e]/.test(content))
    return {
      kind: 'barcode', format: 'CODE128', content, detected: labelOf(zxingFormat),
      note: `${labelOf(zxingFormat)} can't be regenerated directly, so it was converted to Code 128 with the same content.`,
    };

  // Data Matrix / Aztec / PDF417 / anything else: keep content as a QR code.
  return {
    kind: 'qr', format: 'QR', content, detected: labelOf(zxingFormat),
    note: `${labelOf(zxingFormat)} can't be regenerated directly, so it was converted to a QR Code with the same content.`,
  };
}

export function labelOf(zxingFormat) {
  return {
    QR_CODE: 'QR Code', CODE_128: 'Code 128', CODE_93: 'Code 93', CODE_39: 'Code 39',
    EAN_13: 'EAN-13', EAN_8: 'EAN-8', UPC_A: 'UPC-A', UPC_E: 'UPC-E',
    ITF: 'ITF', CODABAR: 'Codabar', DATA_MATRIX: 'Data Matrix',
    AZTEC: 'Aztec', PDF_417: 'PDF417',
  }[zxingFormat] || zxingFormat;
}

// Invite code: 8 chars, no look-alikes (0/O, 1/I/L). rng injectable for tests.
export function makeInviteCode(rng = Math.random) {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 8 }, () => alphabet[Math.floor(rng() * alphabet.length)]).join('');
}

export const normalizeInviteCode = s => String(s ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

export const isUrl = s => /^https?:\/\/\S+$/i.test(String(s ?? '').trim());
