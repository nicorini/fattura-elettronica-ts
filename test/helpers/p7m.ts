// Signed envelopes built in the tests: the structure of a .p7m around any content, without a
// real signature, which extractP7m doesn't read.
/** A DER element with tag `tag` around `contents`. */
export function der(tag: number, ...contents: Uint8Array[]): Uint8Array {
  const value = Buffer.concat(contents);
  const length: number[] = [];
  for (let n = value.length; n > 0; n >>= 8) length.unshift(n & 0xff);
  const header = value.length > 0x7f ? [tag, 0x80 | length.length, ...length] : [tag, value.length];
  return Buffer.concat([new Uint8Array(header), value]);
}

/** The OID 1.2.840.113549.1.7.`last`: 1 is data, 2 is signedData. */
export const oid = (last: number): Uint8Array =>
  new Uint8Array([0x06, 9, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, last]);

/**
 * An envelope around `eContent`, with no signers, which extractP7m doesn't read:
 *   ContentInfo { signedData, [0] SignedData { version 1, digestAlgorithms {},
 *                 encapContentInfo { data, [0] eContent }, signerInfos {} } }
 */
export function envelope(eContent: Uint8Array): Uint8Array {
  const encapContentInfo = der(0x30, oid(1), der(0xa0, eContent));
  const version = new Uint8Array([0x02, 1, 1]);
  const signedData = der(0x30, version, der(0x31), encapContentInfo, der(0x31));
  return der(0x30, oid(2), der(0xa0, signedData));
}

/** `content` in a signed envelope, as a .p7m holds an invoice. */
export const signed = (content: Uint8Array): Uint8Array => envelope(der(0x04, content));
