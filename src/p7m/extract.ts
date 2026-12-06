import { type BerElement, BerError, readElement } from './ber.js';
import { P7mError } from './error.js';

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

/**
 * Extracts the XML of an invoice from its signed envelope (`.p7m`, CAdES or PKCS#7): the bytes of
 * the file as they are, in DER or in BER. It doesn't verify the signature nor read the signer.
 *
 * Bytes after the envelope (a newline added by a mail client) are ignored.
 *
 * @throws {P7mError} `p7m.malformed` if the input is not a signed envelope or its structure is
 * broken; `p7m.detached` if it is a detached signature, without the XML.
 * @example
 * const { xml } = extractP7m(readFileSync('IT01234567890_00001.xml.p7m'));
 * const fattura = parse(xml);
 */
export function extractP7m(input: Uint8Array | string): P7mResult {
  if (typeof input === 'string' || input.length === 0 || input[0] !== SEQUENCE) {
    throw notAnEnvelope(input);
  }
  try {
    return { xml: signedContent(readElement(input)), lenient: false };
  } catch (error) {
    if (!(error instanceof BerError)) throw error;
  }
  let contentInfo: BerElement;
  try {
    contentInfo = readElement(input, true);
  } catch (error) {
    if (!(error instanceof BerError)) throw error;
    throw new P7mError('p7m.malformed', 'La struttura della busta .p7m è rovinata.', {
      cause: error,
    });
  }
  return { xml: untilRootEnd(signedContent(contentInfo)), lenient: true };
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
    return xml.subarray(0, end);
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

/** The error for an input that doesn't even start like an envelope. */
function notAnEnvelope(input: Uint8Array | string): P7mError {
  if (input.length === 0) return malformed('Il file è vuoto.');
  const head =
    typeof input === 'string'
      ? input.slice(0, 100)
      : String.fromCharCode(...input.subarray(0, 100));
  if (/^(?:﻿|\xEF\xBB\xBF)?\s*</.test(head)) {
    return malformed('Il file è un XML, non una busta .p7m: passalo direttamente a parse.');
  }
  return malformed('Il file non è una busta firmata .p7m (CMS SignedData).');
}
