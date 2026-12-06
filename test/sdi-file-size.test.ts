// The SdI rejects a file over 5 MB with 00003. validate warns on XML over 5.000.000 bytes of
// UTF-8: the sources say only "5MB", and 10⁶ is the lower of the two readings (5 × 1024 × 1024 is
// the other), so the warning covers both.
//
// Sources (pages are the printed ones):
// - Allegato A, Specifiche tecniche, versione 1.9.1 (31/03/2026), p. 14: "Il singolo file fattura
//   non può superare la dimensione di 5MB."; p. 113, 00003: "Le dimensioni del file superano
//   quelle ammesse",
//   https://www.agenziaentrate.gov.it/portale/documents/d/guest/allegato-a-specifiche-tecniche-vers-1-9-1
// - Elenco controlli SdI 2.0, p. 3, 00003,
//   https://www.fatturapa.gov.it/export/documenti/fatturapa/v1.4/Elenco-Controlli-versione-2.0.pdf
import { describe, expect, test } from 'vitest';
import { build, createAttachment, validate } from '../src/index.js';
import { firstBody, fpr12 } from './helpers/invoices.js';

const LIMIT = 5_000_000;
const example = build(fpr12());

/**
 * A valid invoice with a comment after the root, `size` bytes of UTF-8 in all; the comment is
 * made of `filler`, a character of 1 to 3 bytes.
 */
function invoiceOfSize(size: number, filler = 'x'): string {
  const room = size - new TextEncoder().encode(`${example}<!---->`).length;
  const fillerBytes = new TextEncoder().encode(filler).length;
  const padding = filler.repeat(Math.floor(room / fillerBytes)) + 'x'.repeat(room % fillerBytes);
  return `${example}<!--${padding}-->`;
}

function sizeWarnings(input: Parameters<typeof validate>[0]) {
  return validate(input).problems.filter((problem) => problem.code.startsWith('sdi.00003'));
}

describe('sdi.00003.warn: the file is over 5 MB', () => {
  test('a text of exactly 5.000.000 bytes passes', () => {
    expect(sizeWarnings(invoiceOfSize(LIMIT))).toEqual([]);
  });

  test('a text of 5.000.001 bytes is a warning on the whole document', () => {
    expect(sizeWarnings(invoiceOfSize(LIMIT + 1))).toEqual([
      {
        code: 'sdi.00003.warn',
        path: '',
        message: expect.stringContaining('5 MB'),
        severity: 'warning',
        source: 'Allegato A, Specifiche tecniche 1.9.1, pp. 14, 113',
      },
    ]);
  });

  test('bytes count, not characters: a text with € under 5.000.000 characters', () => {
    const xml = invoiceOfSize(LIMIT + 1, '€');
    expect(xml.length).toBeLessThan(LIMIT);
    expect(sizeWarnings(xml)).toHaveLength(1);
    expect(sizeWarnings(invoiceOfSize(LIMIT, '€'))).toEqual([]);
  });

  test('characters outside the BMP count 4 bytes', () => {
    expect(sizeWarnings(invoiceOfSize(LIMIT + 1, '😀'))).toHaveLength(1);
    expect(sizeWarnings(invoiceOfSize(LIMIT, '😀'))).toEqual([]);
  });

  test('on bytes, their number', () => {
    const encoder = new TextEncoder();
    expect(sizeWarnings(encoder.encode(invoiceOfSize(LIMIT)))).toEqual([]);
    expect(sizeWarnings(encoder.encode(invoiceOfSize(LIMIT + 1)))).toHaveLength(1);
  });

  test('the warning alone leaves the invoice valid', () => {
    expect(validate(invoiceOfSize(LIMIT + 1)).valid).toBe(true);
  });

  test('never on an object: its size as a file is unknown', () => {
    const fattura = fpr12();
    const bytes = new Uint8Array(4_000_000);
    firstBody(fattura).Allegati = [createAttachment({ NomeAttachment: 'grande.bin', bytes })];
    expect(sizeWarnings(fattura)).toEqual([]);
    expect(sizeWarnings(build(fattura))).toHaveLength(1);
  });
});
