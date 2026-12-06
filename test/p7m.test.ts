// extractP7m on the envelopes of test/fixtures/p7m, written by scripts/p7m-fixtures.ts: the
// official example FPR01 signed with OpenSSL.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parse } from '../src/index.js';
import { extractP7m, P7mError, type P7mResult } from '../src/p7m/index.js';
import { officialBytes } from './helpers/fixtures.js';

const xml = officialBytes('IT01234567890_FPR01');

const malformed = { name: 'P7mError', code: 'p7m.malformed' };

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
    'base64-line.p7m',
    'base64-lf.p7m',
    'base64-crlf.p7m',
    'base64-twice.p7m',
    'pem.p7m',
    'pem-text.p7m',
    'nested-2.p7m',
    'nested-3.p7m',
  ])('%s', (name) => {
    const result = extractP7m(fixture(name));
    expect(result).toEqual({ xml: new Uint8Array(xml), lenient: false });
    expect(parse(result.xml).FatturaElettronicaHeader.DatiTrasmissione.ProgressivoInvio).toBe(
      '00001',
    );
  });
});

test.each([
  'base64-line.p7m',
  'base64-lf.p7m',
  'base64-crlf.p7m',
  'base64-twice.p7m',
  'pem.p7m',
  'pem-text.p7m',
])('extractP7m reads %s as a string as it reads its bytes', (name) => {
  const bytes = fixture(name);
  expect(extractP7m(new TextDecoder().decode(bytes))).toEqual(extractP7m(bytes));
});

/** A DER element with tag `tag` around `contents`. */
function der(tag: number, ...contents: Uint8Array[]): Uint8Array {
  const value = Buffer.concat(contents);
  const length: number[] = [];
  for (let n = value.length; n > 0; n >>= 8) length.unshift(n & 0xff);
  const header = value.length > 0x7f ? [tag, 0x80 | length.length, ...length] : [tag, value.length];
  return Buffer.concat([new Uint8Array(header), value]);
}

/** The OID 1.2.840.113549.1.7.`last`: 1 is data, 2 is signedData. */
const oid = (last: number): Uint8Array =>
  new Uint8Array([0x06, 9, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, last]);

/**
 * An envelope around `eContent`, with no signers, which extractP7m doesn't read:
 *   ContentInfo { signedData, [0] SignedData { version 1, digestAlgorithms {},
 *                 encapContentInfo { data, [0] eContent }, signerInfos {} } }
 */
function envelope(eContent: Uint8Array): Uint8Array {
  const encapContentInfo = der(0x30, oid(1), der(0xa0, eContent));
  const version = new Uint8Array([0x02, 1, 1]);
  const signedData = der(0x30, version, der(0x31), encapContentInfo, der(0x31));
  return der(0x30, oid(2), der(0xa0, signedData));
}

/** `content` in one more envelope. */
const wrap = (content: Uint8Array): Uint8Array => envelope(der(0x04, content));

const base64 = (bytes: Uint8Array): Uint8Array =>
  Buffer.from(Buffer.from(bytes).toString('base64'));

describe('extractP7m stops at its limits', () => {
  test('opens 5 nested envelopes, refuses 6', () => {
    const five = wrap(wrap(fixture('nested-3.p7m')));
    expect(extractP7m(five).xml).toEqual(new Uint8Array(xml));
    expect(() => extractP7m(wrap(five))).toThrow(
      expect.objectContaining({ ...malformed, message: expect.stringMatching(/annidate/) }),
    );
  });

  test.each([
    ['definite', [0x30, 0x84, 0xff, 0xff, 0xff, 0xff]],
    ['indefinite', [0x30, 0x80]],
  ])('refuses elements nested 200 000 deep, %s, at once', (_, header) => {
    const deep = new Uint8Array(header.length * 200_000);
    for (let at = 0; at < deep.length; at += header.length) deep.set(header, at);
    const start = performance.now();
    expect(() => extractP7m(deep)).toThrow(expect.objectContaining(malformed));
    expect(performance.now() - start).toBeLessThan(500);
  });

  test('refuses an envelope whose content is nested 100 pieces deep', () => {
    const piece = new Uint8Array([0x04, 3, ...new TextEncoder().encode('<a/')]);
    const head = new Uint8Array(200);
    for (let at = 0; at < head.length; at += 2) head.set([0x24, 0x80], at);
    // 100 constructed OCTET STRING of indefinite length, one inside the other, closed properly.
    const eContent = Buffer.concat([head, piece, new Uint8Array(200)]);
    expect(() => extractP7m(envelope(eContent))).toThrow(expect.objectContaining(malformed));
  });

  test.each([
    ['4 bytes, past the end of the file', [0x30, 0x84, 0xff, 0xff, 0xff, 0xff, 0x06, 0x00]],
    ['8 bytes', [0x30, 0x88, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x06, 0x00]],
  ])('refuses a huge length, on %s', (_, file) => {
    expect(() => extractP7m(new Uint8Array(file))).toThrow(expect.objectContaining(malformed));
  });

  test('decodes base64 3 times, refuses 4', () => {
    const three = base64(fixture('base64-twice.p7m'));
    expect(extractP7m(three).xml).toEqual(new Uint8Array(xml));
    expect(() => extractP7m(base64(three))).toThrow(
      expect.objectContaining({ ...malformed, message: expect.stringMatching(/base64/) }),
    );
  });

  test.each([
    ['a character outside base64', 'MIIB$AYJ'],
    ['a length no base64 has', 'MIIBA'],
    ['base64 of something other than an envelope', Buffer.from('\xff\xfe').toString('base64')],
    ['a PEM without its end', '-----BEGIN CMS-----\nMIIBAYJ\n'],
    ['a PEM with a different end', '-----BEGIN CMS-----\nMIIB\n-----END PKCS7-----\n'],
  ])('refuses %s', (_, text) => {
    expect(() => extractP7m(text)).toThrow(expect.objectContaining(malformed));
  });
});

describe('extractP7m refuses what is not an envelope with the XML', () => {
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
    const data = oid(1);
    const content = [0xa0, 6, 0x04, 4, ...new TextEncoder().encode('<a/>')];
    const file = new Uint8Array([0x30, data.length + content.length, ...data, ...content]);
    expect(() => extractP7m(file)).toThrow(expect.objectContaining(malformed));
  });

  test('an envelope altered by a byte inserted in its structure', () => {
    const der = fixture('der.p7m');
    const altered = insertByte(der, der.length >> 1);
    expect(() => extractP7m(altered)).toThrow(expect.objectContaining(malformed));
  });

  // The lenient pass forgives only what is open at the end of the file, so these fail in both.
  // Not covered: a byte inserted in the signature value, the last bytes of the file, which is
  // never read: the byte it pushes out is ignored like any byte after the envelope.
  test('a DER envelope with a byte inserted anywhere before its signature value', () => {
    const der = fixture('der.p7m');
    const accepted: string[] = [];
    for (const byte of [0x00, 0x30, 0xff]) {
      for (let at = 0; at < der.length - 100; at++) {
        try {
          extractP7m(insertByte(der, at, byte));
          accepted.push(`${byte} at ${at}`);
        } catch (error) {
          expect(error).toMatchObject(malformed);
        }
      }
    }
    expect(accepted).toEqual([]);
  });

  test.each([
    ['before the content', 0],
    ['between two pieces', 1004],
    ['after the content', 4445],
  ])('a BER envelope with a byte inserted %s', (_, fromContent) => {
    const ber = fixture('ber-1000.p7m');
    // The first piece header (04 82 03 e8) follows `[0]` and the OCTET STRING, both indefinite.
    const at = indexOf(ber, [0xa0, 0x80, 0x24, 0x80]) + 4 + fromContent;
    expect(() => extractP7m(insertByte(ber, at))).toThrow(expect.objectContaining(malformed));
  });

  // Only the part of SignedData up to the certificates: certificates and SignerInfo are not read,
  // so a byte inserted inside them can pass (only verifying the signature would notice it).
  test('a BER envelope with a byte inserted anywhere before its certificates', () => {
    const ber = fixture('ber-1000.p7m');
    const certificates = indexOf(ber, [0x00, 0x00, 0xa0, 0x82]) + 2;
    // A byte in the length of a piece of content makes it run to the end of the file: the Enel
    // case, read by the tolerant pass, whose XML parse then refuses.
    const pieceLengths = new Set<number>();
    let piece = indexOf(ber, [0xa0, 0x80, 0x24, 0x80]) + 4;
    // Each piece starts with 04 82 and two bytes of length: the byte goes in among them.
    while (ber[piece] === 0x04 && ber[piece + 1] === 0x82) {
      for (const offset of [1, 2, 3]) pieceLengths.add(piece + offset);
      piece += 4 + (ber[piece + 2] as number) * 256 + (ber[piece + 3] as number);
    }
    expect(pieceLengths.size).toBe(5 * 3);
    const strict: string[] = [];
    const lenientOutsidePieceLengths: string[] = [];
    for (const byte of [0x00, 0x04, 0x30, 0x80, 0xff]) {
      for (let at = 0; at <= certificates; at++) {
        let result: P7mResult;
        try {
          result = extractP7m(insertByte(ber, at, byte));
        } catch (error) {
          expect(error).toMatchObject(malformed);
          continue;
        }
        if (!result.lenient) strict.push(`${byte} at ${at}`);
        else if (!pieceLengths.has(at)) lenientOutsidePieceLengths.push(`${byte} at ${at}`);
        else expect(() => parse(result.xml)).toThrow();
      }
    }
    expect({ strict, lenientOutsidePieceLengths }).toEqual({
      strict: [],
      lenientOutsidePieceLengths: [],
    });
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

describe('extractP7m reads a malformed but readable envelope, with lenient: true', () => {
  test('the last end-of-contents damaged, 00 00 → 00 01', () => {
    const damaged = fixture('ber-8192.p7m');
    damaged[damaged.length - 1] = 0x01;
    expect(extractP7m(damaged)).toEqual({ xml: new Uint8Array(xml), lenient: true });
  });

  test('the last end-of-contents missing', () => {
    const missing = fixture('ber-8192.p7m').subarray(0, -2);
    expect(extractP7m(missing)).toEqual({ xml: new Uint8Array(xml), lenient: true });
  });

  test('the Enel case: the last piece runs to the end of the file, the outer EOCs missing', () => {
    const result = extractP7m(enel(fixture('ber-1000.p7m')));
    expect(result).toEqual({ xml: new Uint8Array(xml), lenient: true });
    expect(parse(result.xml).FatturaElettronicaHeader.DatiTrasmissione.ProgressivoInvio).toBe(
      '00001',
    );
  });

  test.each([
    ['no prefix', '<FatturaElettronica>…</FatturaElettronica>'],
    ['another prefix', '<ns3:FatturaElettronica>…</ns3:FatturaElettronica>'],
    ['a space before >', '<p:FatturaElettronica>…</p:FatturaElettronica >'],
    ['its LF', '<p:FatturaElettronica>…</p:FatturaElettronica>\n'],
    ['its CRLF', '<p:FatturaElettronica>…</p:FatturaElettronica>\r\n'],
  ])('the Enel case cuts the XML after the root closing tag: %s', (_, text) => {
    const content = new TextEncoder().encode(text);
    const tail = [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xa0, 0x03, 0x02, 0x01, 0x01];
    expect(extractP7m(enelEnvelope([...content, ...tail]))).toEqual({
      xml: content,
      lenient: true,
    });
  });

  test('lenient if any envelope needed it: an Enel envelope inside a valid one', () => {
    expect(extractP7m(wrap(enel(fixture('ber-1000.p7m'))))).toEqual({
      xml: new Uint8Array(xml),
      lenient: true,
    });
  });

  test('lenient if any envelope needed it: a valid envelope inside a damaged one', () => {
    // nested-3 is BER outside: its last end-of-contents closes the outer envelope.
    const damaged = fixture('nested-3.p7m');
    damaged[damaged.length - 1] = 0x01;
    expect(extractP7m(damaged)).toEqual({ xml: new Uint8Array(xml), lenient: true });
  });

  test('a file cut short in the XML gives the XML read so far: parse will refuse it', () => {
    const der = fixture('der.p7m');
    const result = extractP7m(der.subarray(0, der.length >> 1));
    expect(result.lenient).toBe(true);
    expect(result.xml.length).toBeGreaterThan(1000);
    expect(result.xml).toEqual(new Uint8Array(xml.subarray(0, result.xml.length)));
  });
});

/**
 * A SignedData with the defect of the Enel file and nothing else: all lengths indefinite, one
 * piece of content that runs to the end of the file, no end-of-contents.
 */
function enelEnvelope(content: readonly number[]): Uint8Array {
  const piece = [0x04, 0x82, content.length >> 8, content.length & 0xff, ...content];
  const version = [0x02, 1, 1];
  const digestAlgorithms = [0x31, 0];
  return new Uint8Array([
    ...[0x30, 0x80, ...oid(2), 0xa0, 0x80],
    ...[0x30, 0x80, ...version, ...digestAlgorithms],
    ...[0x30, 0x80, ...oid(1), 0xa0, 0x80, 0x24, 0x80, ...piece],
  ]);
}

/**
 * The defect of the Enel file, rebuilt on a BER envelope of test/fixtures/p7m: the last piece of
 * the content declares a length up to the end of the file, so the end-of-contents, certificates
 * and SignerInfo fall inside it, and the end-of-contents of the outer containers are missing.
 */
function enel(ber: Uint8Array): Uint8Array {
  // ContentInfo, its [0] and SignedData close at the end of the file: drop their 00 00.
  const body = ber.subarray(0, -6);
  // `[0]` then a constructed OCTET STRING, both indefinite: the pieces follow.
  let at = indexOf(body, [0xa0, 0x80, 0x24, 0x80]) + 4;
  let lastPiece = at;
  let lastContents = at;
  while (body[at] === 0x04) {
    const first = body[at + 1] as number;
    const count = first & 0x80 ? first & 0x7f : 0;
    let length = count ? 0 : first;
    for (let i = 0; i < count; i++) length = length * 256 + (body[at + 2 + i] as number);
    lastPiece = at;
    lastContents = at + 2 + count;
    at = lastContents + length;
  }
  const rest = body.subarray(lastContents);
  const header = [0x04, 0x82, rest.length >> 8, rest.length & 0xff];
  return new Uint8Array([...body.subarray(0, lastPiece), ...header, ...rest]);
}

/** `bytes` with `byte` inserted at `at`. */
function insertByte(bytes: Uint8Array, at: number, byte = 0x00): Uint8Array {
  const altered = new Uint8Array(bytes.length + 1);
  altered.set(bytes.subarray(0, at));
  altered[at] = byte;
  altered.set(bytes.subarray(at), at + 1);
  return altered;
}

function indexOf(bytes: Uint8Array, pattern: readonly number[]): number {
  for (let at = 0; at + pattern.length <= bytes.length; at++) {
    if (pattern.every((byte, i) => bytes[at + i] === byte)) return at;
  }
  throw new Error('pattern not found');
}
