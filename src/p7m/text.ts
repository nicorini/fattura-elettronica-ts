// The input of extractP7m as DER or BER bytes. Envelopes also arrive as text: base64 (on one line
// or in lines, LF or CRLF) from APIs, emails and the cassetto fiscale, sometimes encoded twice,
// or PEM with text around it.
import { P7mError } from './error.js';

// A DER or BER envelope starts with the SEQUENCE of its ContentInfo; no base64 text does
// (`0` is 0x30, but base64 of an envelope starts with `M`, and of base64 with `T`).
const SEQUENCE = 0x30;

// Real files are encoded twice at most: a third decoding is margin, and the limit stops a file
// built to keep the decoder busy.
const MAX_DECODINGS = 3;

/** The envelope in `input`: the bytes themselves, or the bytes the text encodes. */
export function envelopeBytes(input: Uint8Array | string): Uint8Array {
  if (input.length === 0) throw malformed('Il file è vuoto.');
  if (typeof input !== 'string' && input[0] === SEQUENCE) return input;
  let text = typeof input === 'string' ? input : asciiText(input);
  if (text === undefined || (!PEM_BEGIN.test(text) && isXml(text))) throw notAnEnvelope(input);
  for (let decodings = 1; ; decodings++) {
    const bytes = decodeBase64(pemBody(text).replace(/\s+/g, ''));
    if (bytes[0] === SEQUENCE) return bytes;
    text = asciiText(bytes);
    if (text === undefined) {
      throw malformed('Il testo decodificato dal base64 non è una busta firmata .p7m.');
    }
    if (decodings === MAX_DECODINGS) {
      throw malformed(`La busta .p7m è codificata in base64 più di ${MAX_DECODINGS} volte.`);
    }
  }
}

// PEM (RFC 7468): `-----BEGIN CMS-----` or `PKCS7`, the base64, `-----END CMS-----`.
const PEM_BEGIN = /-----BEGIN [^-\r\n]*-----/;
const PEM = /-----BEGIN ([^-\r\n]*)-----([^-]*)-----END \1-----/;

/** The body of the PEM in `text`, ignoring the text around it; `text` itself if not PEM. */
function pemBody(text: string): string {
  if (!PEM_BEGIN.test(text)) return text;
  const body = PEM.exec(text)?.[2];
  if (body === undefined) throw malformed('Il testo PEM della busta .p7m non è valido.');
  return body;
}

/** `bytes` as a string, if they are all ASCII. */
function asciiText(bytes: Uint8Array): string | undefined {
  let text = '';
  // In chunks: a spread of the whole file would pass the engine's limit on arguments.
  for (let at = 0; at < bytes.length; at += 8192) {
    const chunk = bytes.subarray(at, at + 8192);
    if (chunk.some((byte) => byte > 0x7f)) return undefined;
    text += String.fromCharCode(...chunk);
  }
  return text;
}

/** Value of a base64 character (RFC 4648 §4: `A`–`Z`, `a`–`z`, `0`–`9`, `+`, `/`), else -1. */
function base64Value(code: number): number {
  if (code >= 0x41 && code <= 0x5a) return code - 0x41;
  if (code >= 0x61 && code <= 0x7a) return code - 0x61 + 26;
  if (code >= 0x30 && code <= 0x39) return code - 0x30 + 52;
  if (code === 0x2b) return 62;
  if (code === 0x2f) return 63;
  return -1;
}

// Ours rather than atob: atob returns a string, one char per byte, to convert again, and its type
// is not in es2023. The padding `=` is optional, as some encoders leave it out.
function decodeBase64(text: string): Uint8Array {
  const invalid = (): P7mError => malformed('Il testo non è una busta .p7m in base64 valida.');
  const data = text.replace(/={1,2}$/, '');
  if (data.length === 0 || data.length % 4 === 1) throw invalid();
  if (data.length !== text.length && text.length % 4 !== 0) throw invalid();
  const bytes = new Uint8Array((data.length * 3) >> 2);
  let buffer = 0;
  let bits = 0;
  let at = 0;
  for (let i = 0; i < data.length; i++) {
    const value = base64Value(data.charCodeAt(i));
    if (value < 0) throw invalid();
    buffer = ((buffer << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[at++] = (buffer >> bits) & 0xff;
    }
  }
  return bytes;
}

/** The error for an input that is neither an envelope nor text. */
function notAnEnvelope(input: Uint8Array | string): P7mError {
  const head =
    typeof input === 'string'
      ? input.slice(0, 100)
      : String.fromCharCode(...input.subarray(0, 100));
  if (isXml(head)) {
    return malformed('Il file è un XML, non una busta .p7m: passalo direttamente a parse.');
  }
  return malformed('Il file non è una busta firmata .p7m (CMS SignedData).');
}

/** Whether `text` starts like an XML document, after a BOM (as a char or as UTF-8 bytes). */
function isXml(text: string): boolean {
  return /^(?:﻿|\xEF\xBB\xBF)?\s*</.test(text);
}

function malformed(message: string): P7mError {
  return new P7mError('p7m.malformed', message);
}
