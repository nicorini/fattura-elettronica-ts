/** Codes of {@link P7mError}: stable, unlike the message. */
export type P7mErrorCode = 'p7m.malformed' | 'p7m.detached';

/**
 * Thrown by `extractP7m` when it can't get the XML out of the file.
 *
 * - `p7m.malformed`: the file is not a CMS `SignedData` envelope (PKCS#7), or its structure is
 *   broken even for the tolerant reading: an empty file, an XML instead of a `.p7m`, an envelope
 *   whose structure is damaged; or its base64 or PEM is not valid, or it goes past the limits against hostile files
 *   (envelopes, base64 encodings or elements nested too deep).
 * - `p7m.detached`: the envelope is a detached signature: it holds the signature but not the
 *   signed XML, which travels in another file.
 *
 * The message is in Italian.
 */
export class P7mError extends Error {
  override readonly name: string = 'P7mError';
  /** What went wrong, stable across releases. */
  readonly code: P7mErrorCode;

  constructor(code: P7mErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.code = code;
  }
}

export function malformed(message: string): P7mError {
  return new P7mError('p7m.malformed', message);
}

export function notSignedData(): P7mError {
  return malformed('Il file non è una busta firmata .p7m (CMS SignedData).');
}

export function unreadableContent(): P7mError {
  return malformed('Il contenuto firmato della busta .p7m non è leggibile.');
}
