import { type BerElement, BerError, readElement, SEQUENCE } from './ber.js';
import { malformed, notSignedData, P7mError, unreadableContent } from './error.js';
import { envelopeBytes } from './text.js';

/** What {@link extractP7m} returns. */
export interface P7mResult {
  /** The signed XML, exactly the bytes in the envelope: pass it to `parse`, which decodes it. */
  readonly xml: Uint8Array;
  /** `true` if the file was malformed and was read by the tolerant pass. */
  readonly lenient: boolean;
}

const INTEGER = 0x02;
const OBJECT_IDENTIFIER = 0x06;
const OCTET_STRING = 0x04;
const OCTET_STRING_CONSTRUCTED = 0x24;
const SET = 0x31;
const CONTEXT_0 = 0xa0;
const CONTEXT_1 = 0xa1;

// id-signedData, 1.2.840.113549.1.7.2, as DER contents.
const SIGNED_DATA = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02];

// Envelopes inside envelopes, one per signature added on top: real files have two or three.
const MAX_ENVELOPES = 5;

/**
 * Extracts the XML of an invoice from its signed envelope (`.p7m`, CAdES or PKCS#7). It doesn't
 * verify the signature nor read the signer: an altered file whose structure is still valid gives
 * its XML, and only verifying the signature would notice the change.
 *
 * The file goes in as it arrives: bytes in DER or in BER, or text in base64 (on one line or in
 * lines, encoded up to 3 times) or PEM, as a string or as bytes. Nested envelopes, one signature
 * on top of another, are opened up to 5. Bytes after the envelope (a newline added by a mail
 * client) are ignored.
 *
 * A malformed file that signing software is known to write is still read, with `lenient: true`:
 * containers left open at the end of the file (a damaged or missing end-of-contents) or a last
 * piece of content that runs to the end of the file (the Enel case). Then the XML is cut after
 * the closing tag of its root. A file cut short gives the XML read so far, which `parse` refuses.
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
  let lenient = false;
  for (let envelopes = 1; ; envelopes++) {
    const envelope = readEnvelope(content);
    lenient ||= envelope.lenient;
    content = signedContent(envelope.contentInfo, envelope.lenient);
    if (!startsWithSignedData(content)) {
      return { xml: lenient ? untilRootEnd(content) : content, lenient };
    }
    if (envelopes === MAX_ENVELOPES) {
      throw malformed(`La busta .p7m contiene più di ${MAX_ENVELOPES} buste annidate.`);
    }
  }
}

/** The ContentInfo of an envelope: by the strict pass, or by the tolerant one if that fails. */
function readEnvelope(bytes: Uint8Array): { contentInfo: BerElement; lenient: boolean } {
  try {
    return { contentInfo: readElement(bytes), lenient: false };
  } catch (error) {
    if (!(error instanceof BerError)) throw error;
  }
  try {
    return { contentInfo: readElement(bytes, true), lenient: true };
  } catch (error) {
    if (!(error instanceof BerError)) throw error;
    throw new P7mError('p7m.malformed', 'La struttura della busta .p7m è rovinata.', {
      cause: error,
    });
  }
}

const FATTURA_ELETTRONICA = [...'FatturaElettronica'].map((char) => char.charCodeAt(0));

/**
 * The XML up to the closing tag of its root (`</FatturaElettronica>`, with any prefix) and the
 * newline after it. In the Enel case the last piece also holds what follows the content in the
 * envelope (certificates, SignerInfo): this cuts it off. Without the tag, the XML stays whole.
 */
function untilRootEnd(xml: Uint8Array): Uint8Array {
  for (let at = 0; at + 1 < xml.length; at++) {
    if (xml[at] !== 0x3c || xml[at + 1] !== 0x2f) continue; // "</"
    let name = at + 2;
    // The prefix: name characters up to ":", none of them a byte of markup or a space.
    let colon = name;
    while (colon < xml.length && isNameByte(xml[colon] as number)) colon++;
    if (xml[colon] === 0x3a) name = colon + 1;
    if (!FATTURA_ELETTRONICA.every((byte, i) => xml[name + i] === byte)) continue;
    let end = name + FATTURA_ELETTRONICA.length;
    while (isSpace(xml[end])) end++;
    if (xml[end] !== 0x3e) continue; // ">"
    end++;
    if (xml[end] === 0x0d) end++;
    if (xml[end] === 0x0a) end++;
    return xml.slice(0, end);
  }
  return xml;
}

function isNameByte(byte: number): boolean {
  return byte > 0x20 && byte !== 0x3a && byte !== 0x3c && byte !== 0x3e && byte !== 0x2f;
}

function isSpace(byte: number | undefined): boolean {
  return byte === 0x20 || byte === 0x09 || byte === 0x0d || byte === 0x0a;
}

/**
 * Whether `bytes` start with the header of a ContentInfo of a SignedData, without reading the
 * rest: the content of a signature added on top of another is itself an envelope.
 */
function startsWithSignedData(bytes: Uint8Array): boolean {
  if (bytes[0] !== SEQUENCE || bytes.length < 2) return false;
  const lengthByte = bytes[1] as number;
  // Short definite length (one byte), indefinite (0x80), or long (0x8n and n bytes).
  let at = 2;
  if (lengthByte > 0x80) at += lengthByte & 0x7f;
  return (
    bytes[at] === OBJECT_IDENTIFIER &&
    bytes[at + 1] === SIGNED_DATA.length &&
    sameBytes(bytes.subarray(at + 2, at + 2 + SIGNED_DATA.length), SIGNED_DATA)
  );
}

/**
 * The eContent of a ContentInfo that holds a SignedData (RFC 5652):
 *
 *   ContentInfo ::= SEQUENCE { contentType OID, [0] EXPLICIT SignedData }
 *   SignedData ::= SEQUENCE { version INTEGER, digestAlgorithms SET, encapContentInfo,
 *                             [0] certificates OPTIONAL, [1] crls OPTIONAL, signerInfos SET }
 *   encapContentInfo ::= SEQUENCE { eContentType OID, [0] EXPLICIT OCTET STRING OPTIONAL }
 *
 * The reader accepts any elements inside a container, so a byte inserted in the structure can
 * still read as valid BER: checking the shape of SignedData is what refuses it. Certificates and
 * signerInfos are checked only by their tag: what is inside them matters only to verifying the
 * signature, which the library doesn't do, and only that verification can notice it changed.
 */
function signedContent(contentInfo: BerElement, lenient: boolean): Uint8Array {
  const [contentType, content] = contentInfo.children;
  if (
    contentInfo.tag !== SEQUENCE ||
    contentType?.tag !== OBJECT_IDENTIFIER ||
    !sameBytes(contentType.value, SIGNED_DATA)
  ) {
    throw notSignedData();
  }
  const encapContentInfo = encapsulatedContent(soleChild(content, CONTEXT_0), lenient);
  if (encapContentInfo === undefined) {
    throw malformed('La busta .p7m non ha la struttura di una firma CMS SignedData.');
  }
  const [, eContent] = encapContentInfo.children;
  if (eContent === undefined) {
    throw new P7mError(
      'p7m.detached',
      "La busta .p7m contiene solo la firma (firma staccata): l'XML firmato non c'è, viaggia in un altro file.",
    );
  }
  const octets = soleChild(eContent, CONTEXT_0);
  if (octets === undefined) throw unreadableContent();
  return concatenate(octets);
}

// What may follow encapContentInfo, in this order: certificates, crls, signerInfos.
const AFTER_CONTENT = [CONTEXT_0, CONTEXT_1, SET];

/**
 * The encapContentInfo of `signedData`, if it has the shape of a SignedData. A tolerantly read
 * envelope may stop early: in the Enel case what follows the content falls inside its last piece.
 */
function encapsulatedContent(
  signedData: BerElement | undefined,
  lenient: boolean,
): BerElement | undefined {
  if (signedData?.tag !== SEQUENCE) return undefined;
  const [version, digestAlgorithms, encapContentInfo, ...rest] = signedData.children;
  if (
    version?.tag !== INTEGER ||
    digestAlgorithms?.tag !== SET ||
    encapContentInfo?.tag !== SEQUENCE ||
    encapContentInfo.children[0]?.tag !== OBJECT_IDENTIFIER ||
    encapContentInfo.children.length > 2
  ) {
    return undefined;
  }
  let next = 0;
  for (const child of rest) {
    const found = AFTER_CONTENT.indexOf(child.tag, next);
    if (found < 0) return undefined;
    next = found + 1;
  }
  return lenient || next === AFTER_CONTENT.length ? encapContentInfo : undefined;
}

function soleChild(element: BerElement | undefined, tag: number): BerElement | undefined {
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
    else throw unreadableContent();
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
