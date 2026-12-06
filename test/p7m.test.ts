// extractP7m on the envelopes of test/fixtures/p7m, written by scripts/p7m-fixtures.ts: the
// official example FPR01 signed with OpenSSL.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parse } from '../src/index.js';
import { extractP7m, P7mError } from '../src/p7m/index.js';
import { officialBytes } from './helpers/fixtures.js';

const xml = officialBytes('IT01234567890_FPR01');

function fixture(name: string): Uint8Array {
  return readFileSync(new URL(`fixtures/p7m/${name}`, import.meta.url));
}

describe('extractP7m returns the signed XML, byte for byte', () => {
  test.each([
    'der.p7m',
    'ber-1000.p7m',
    'ber-8192.p7m',
    'cades.p7m',
    'parallel.p7m',
    'trailing-lf.p7m',
    'trailing-crlf.p7m',
    'trailing-garbage.p7m',
  ])('%s', (name) => {
    const result = extractP7m(fixture(name));
    expect(result).toEqual({ xml: new Uint8Array(xml), lenient: false });
    expect(parse(result.xml).FatturaElettronicaHeader.DatiTrasmissione.ProgressivoInvio).toBe(
      '00001',
    );
  });
});

describe('extractP7m refuses what is not an envelope with the XML', () => {
  const malformed = { name: 'P7mError', code: 'p7m.malformed' };

  test('an empty file', () => {
    expect(() => extractP7m(new Uint8Array())).toThrow(
      expect.objectContaining({ ...malformed, message: 'Il file è vuoto.' }),
    );
  });

  test('an XML passed by mistake, as bytes or as a string', () => {
    const error = expect.objectContaining({ ...malformed, message: expect.stringMatching(/XML/) });
    expect(() => extractP7m(xml)).toThrow(error);
    expect(() => extractP7m(new TextDecoder().decode(xml))).toThrow(error);
  });

  test('a structure other than SignedData: a ContentInfo of plain data', () => {
    // ContentInfo { id-data 1.2.840.113549.1.7.1, [0] OCTET STRING "<a/>" }
    const data = [0x06, 9, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x01];
    const content = [0xa0, 6, 0x04, 4, ...new TextEncoder().encode('<a/>')];
    const file = new Uint8Array([0x30, data.length + content.length, ...data, ...content]);
    expect(() => extractP7m(file)).toThrow(expect.objectContaining(malformed));
  });

  test('an envelope altered by a byte inserted in its structure', () => {
    const der = fixture('der.p7m');
    const half = der.length >> 1;
    const altered = new Uint8Array([...der.subarray(0, half), 0x00, ...der.subarray(half)]);
    expect(() => extractP7m(altered)).toThrow(expect.objectContaining(malformed));
  });

  test('a detached signature, without the signed XML', () => {
    expect(() => extractP7m(fixture('detached.p7m'))).toThrow(
      expect.objectContaining({
        name: 'P7mError',
        code: 'p7m.detached',
        message: expect.stringMatching(/firma staccata/),
      }),
    );
  });

  test('the error is a P7mError', () => {
    expect(() => extractP7m(new Uint8Array())).toThrow(P7mError);
  });
});
