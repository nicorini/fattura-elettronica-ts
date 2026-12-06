import { type BerElement, BerError, readElement } from './ber.js';
import { P7mError } from './error.js';
import { envelopeBytes } from './text.js';

/** What {@link extractP7m} returns. */
export interface P7mResult {
  /** The signed XML, exactly the bytes in the envelope: pass it to `parse`, which decodes it. */
  readonly xml: Uint8Array;
  /** `true` if the file was malformed and was read by the tolerant pass. */
  readonly lenient: boolean;
}

// Tags of X.690 and of the CMS structures (RFC 5652).
const SEQUENCE = 0x30;
const OBJECT_IDENTIFIER = 0x06;
const OCTET_STRING = 0x04;
const OCTET_STRING_CONSTRUCTED = 0x24;
const EXPLICIT_0 = 0xa0;

// id-signedData, 1.2.840.113549.1.7.2, as DER contents.
const SIGNED_DATA = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02];

// Envelopes inside envelopes, one per signature added on top: real files have two or three.
const MAX_ENVELOPES = 5;

/**
 * Extracts the XML of an invoice from its signed envelope (`.p7m`, CAdES or PKCS#7). It doesn't
 * verify the signature nor read the signer.
 *
 * The file goes in as it arrives: bytes in DER or in BER, or text in base64 (on one line or in
 * lines, encoded up to 3 times) or PEM, as a string or as bytes. Nested envelopes, one signature
 * on top of another, are opened up to 5. Bytes after the envelope (a newline added by a mail
 * client) are ignored.
 *
 * @throws {P7mError} `p7m.malformed` if the input is not a signed envelope, its structure is
 * broken, its base64 or PEM is not valid, or it goes past the limits above; `p7m.detached` if it
 * is a detached signature, without the XML.
 * @example
 * const { xml } = extractP7m(readFileSync('IT01234567890_00001.xml.p7m'));
 * const fattura = parse(xml);
 */
export function extractP7m(input: Uint8Array | string): P7mResult {
  let content = envelopeBytes(input);
  for (let envelopes = 1; ; envelopes++) {
    content = signedContent(readEnvelope(content));
    if (!startsWithSignedData(content)) return { xml: content, lenient: false };
    if (envelopes === MAX_ENVELOPES) {
      throw malformed(`La busta .p7m contiene più di ${MAX_ENVELOPES} buste annidate.`);
    }
  }
}

function readEnvelope(bytes: Uint8Array): BerElement {
  try {
    return readElement(bytes);
  } catch (error) {
    if (!(error instanceof BerError)) throw error;
    throw new P7mError('p7m.malformed', 'La struttura della busta .p7m è rovinata.', {
      cause: error,
    });
  }
}

/**
 * Whether `bytes` start with the header of a ContentInfo of a SignedData, without reading the
 * rest: the content of a signature added on top of another is itself an envelope.
 */
function startsWithSignedData(bytes: Uint8Array): boolean {
  if (bytes[0] !== SEQUENCE || bytes.length < 2) return false;
  const length = bytes[1] as number;
  // Short definite length (one byte), indefinite (0x80), or long (0x8n and n bytes).
  let at = 2;
  if (length > 0x80) at += length & 0x7f;
  return (
    bytes[at] === OBJECT_IDENTIFIER &&
    bytes[at + 1] === SIGNED_DATA.length &&
    sameBytes(bytes.subarray(at + 2, at + 2 + SIGNED_DATA.length), SIGNED_DATA)
  );
}

/**
 * The eContent of a ContentInfo that holds a SignedData:
 *
 *   ContentInfo ::= SEQUENCE { contentType OID, [0] EXPLICIT SignedData }
 *   SignedData ::= SEQUENCE { version, digestAlgorithms, encapContentInfo, ... }
 *   encapContentInfo ::= SEQUENCE { eContentType OID, [0] EXPLICIT OCTET STRING OPTIONAL }
 */
function signedContent(contentInfo: BerElement): Uint8Array {
  const [contentType, content] = contentInfo.children;
  if (
    contentInfo.tag !== SEQUENCE ||
    contentType?.tag !== OBJECT_IDENTIFIER ||
    !sameBytes(contentType.value, SIGNED_DATA)
  ) {
    throw malformed('Il file non è una busta firmata .p7m (CMS SignedData).');
  }
  const signedData = only(content, EXPLICIT_0);
  const encapContentInfo = signedData?.tag === SEQUENCE ? signedData.children[2] : undefined;
  const [eContentType, eContent] = encapContentInfo?.children ?? [];
  if (encapContentInfo?.tag !== SEQUENCE || eContentType?.tag !== OBJECT_IDENTIFIER) {
    throw malformed('La busta .p7m non ha la struttura di una firma CMS SignedData.');
  }
  if (eContent === undefined) {
    throw new P7mError(
      'p7m.detached',
      "La busta .p7m contiene solo la firma (firma staccata): l'XML firmato non c'è, viaggia in un altro file.",
    );
  }
  const octets = only(eContent, EXPLICIT_0);
  if (octets === undefined) {
    throw malformed('Il contenuto firmato della busta .p7m non è leggibile.');
  }
  return concatenate(octets);
}

/** The only child of `element`, if it has tag `tag` and exactly one child. */
function only(element: BerElement | undefined, tag: number): BerElement | undefined {
  return element?.tag === tag && element.children.length === 1 ? element.children[0] : undefined;
}

/**
 * The bytes of an OCTET STRING, primitive or constructed: BER splits a long content into pieces
 * (1 000 or 8 192 bytes in real files), which can be split again. One copy, at the end.
 */
function concatenate(octets: BerElement): Uint8Array {
  const pieces: Uint8Array[] = [];
  const collect = (element: BerElement): void => {
    if (element.tag === OCTET_STRING) pieces.push(element.value);
    else if (element.tag === OCTET_STRING_CONSTRUCTED) element.children.forEach(collect);
    else throw malformed('Il contenuto firmato della busta .p7m non è leggibile.');
  };
  collect(octets);
  const xml = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
  let at = 0;
  for (const piece of pieces) {
    xml.set(piece, at);
    at += piece.length;
  }
  return xml;
}

function sameBytes(bytes: Uint8Array, expected: readonly number[]): boolean {
  return bytes.length === expected.length && expected.every((byte, i) => bytes[i] === byte);
}

function malformed(message: string): P7mError {
  return new P7mError('p7m.malformed', message);
}
