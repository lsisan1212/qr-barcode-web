import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  gtinCheckDigit, validateBarcode, convertScanned,
  makeInviteCode, normalizeInviteCode, isUrl,
} from '../logic.js';

test('GTIN check digits (known values)', () => {
  assert.equal(gtinCheckDigit('590123412345'), '7'); // EAN-13
  assert.equal(gtinCheckDigit('9638507'), '4');      // EAN-8
  assert.equal(gtinCheckDigit('03600029145'), '2');  // UPC-A
  assert.equal(gtinCheckDigit('1001234500001'), '7'); // ITF-14 body
});

test('numeric barcodes auto-complete and verify check digit', () => {
  assert.deepEqual(validateBarcode('EAN13', '590123412345'), { ok: true, value: '5901234123457' });
  assert.deepEqual(validateBarcode('EAN13', '5901234123457'), { ok: true, value: '5901234123457' });
  assert.equal(validateBarcode('EAN13', '5901234123450').ok, false);
  assert.deepEqual(validateBarcode('EAN8', '9638507'), { ok: true, value: '96385074' });
  assert.deepEqual(validateBarcode('UPC', '03600029145'), { ok: true, value: '036000291452' });
  assert.deepEqual(validateBarcode('ITF14', '1001234500001'), { ok: true, value: '10012345000017' });
  assert.equal(validateBarcode('EAN13', '123').ok, false);
  assert.equal(validateBarcode('EAN13', '59012341234a').ok, false);
  assert.equal(validateBarcode('UPC', '').ok, false);
});

test('text barcode validation', () => {
  assert.deepEqual(validateBarcode('CODE128', 'HELLO-1234'), { ok: true, value: 'HELLO-1234' });
  assert.equal(validateBarcode('CODE128', '掃我').ok, false);
  assert.deepEqual(validateBarcode('CODE39', 'abc-123'), { ok: true, value: 'ABC-123' });
  assert.equal(validateBarcode('CODE39', 'a_b').ok, false);
  assert.deepEqual(validateBarcode('codabar', 'a12345b'), { ok: true, value: 'A12345B' });
  assert.equal(validateBarcode('codabar', '12345').ok, false);
});

test('scanned format conversion', () => {
  assert.deepEqual(convertScanned('QR_CODE', 'x'), { kind: 'qr', format: 'QR', content: 'x', detected: 'QR Code', note: '' });
  assert.equal(convertScanned('EAN_13', '5901234123457').format, 'EAN13');
  assert.equal(convertScanned('ITF', '10012345000017').format, 'ITF14');
  const c93 = convertScanned('CODE_93', 'ABC');
  assert.equal(c93.format, 'CODE128'); assert.match(c93.note, /Code 93/);
  assert.equal(convertScanned('UPC_E', '01234565').format, 'CODE128');
  assert.equal(convertScanned('ITF', '123456').format, 'CODE128');
  const dm = convertScanned('DATA_MATRIX', 'hello');
  assert.equal(dm.kind, 'qr'); assert.match(dm.note, /Data Matrix/);
  assert.equal(convertScanned('PDF_417', 'hello').kind, 'qr');
  assert.equal(convertScanned('AZTEC', 'hello').kind, 'qr');
});

test('invite codes', () => {
  assert.equal(makeInviteCode(() => 0), 'AAAAAAAA');
  const code = makeInviteCode();
  assert.match(code, /^[A-HJ-KM-NP-Z2-9]{8}$/);
  assert.equal(normalizeInviteCode(' ab-cd 2345 '), 'ABCD2345');
});

test('isUrl', () => {
  assert.equal(isUrl('https://example.com/x'), true);
  assert.equal(isUrl('hello'), false);
});
