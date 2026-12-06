// Base64 (RFC 4648 §4), for the attachments and for the .p7m envelopes that arrive as text. Ours
// rather than atob and btoa: they work on strings with one char per byte, to convert again, and
// their types are not in es2023.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// `A`–`Z`, `a`–`z`, `0`–`9`, `+`, `/`; -1 for any other character.
function base64Value(code: number): number {
  if (code >= 0x41 && code <= 0x5a) return code - 0x41;
  if (code >= 0x61 && code <= 0x7a) return code - 0x61 + 26;
  if (code >= 0x30 && code <= 0x39) return code - 0x30 + 52;
  if (code === 0x2b) return 62;
  if (code === 0x2f) return 63;
  return -1;
}

/**
 * The bytes `text` encodes, or `undefined` if it is not base64. `text` has no whitespace; the
 * padding `=` is optional, as some encoders leave it out. An empty `text` is no bytes.
 */
export function decodeBase64(text: string): Uint8Array | undefined {
  const data = text.replace(/={1,2}$/, '');
  if (data.length % 4 === 1) return undefined;
  if (data.length !== text.length && text.length % 4 !== 0) return undefined;
  const bytes = new Uint8Array((data.length * 3) >> 2);
  let buffer = 0;
  let bits = 0;
  let at = 0;
  for (let i = 0; i < data.length; i++) {
    const value = base64Value(data.charCodeAt(i));
    if (value < 0) return undefined;
    buffer = ((buffer << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[at++] = (buffer >> bits) & 0xff;
    }
  }
  return bytes;
}

/** `bytes` in base64 on one line, with the padding. */
export function encodeBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const triple = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    text +=
      ALPHABET.charAt(triple >> 18) +
      ALPHABET.charAt((triple >> 12) & 63) +
      (i + 1 < bytes.length ? ALPHABET.charAt((triple >> 6) & 63) : '=') +
      (i + 2 < bytes.length ? ALPHABET.charAt(triple & 63) : '=');
  }
  return text;
}
