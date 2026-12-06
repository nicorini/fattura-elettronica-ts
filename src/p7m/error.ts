/** Codes of {@link P7mError}: stable, unlike the message. */
export type P7mErrorCode = 'p7m.malformed' | 'p7m.detached';

/**
 * Thrown by `extractP7m` when it can't get the XML out of the file.
 *
 * - `p7m.malformed`: the file is not a CMS `SignedData` envelope (PKCS#7), or its structure is
 *   broken: an empty file, an XML instead of a `.p7m`, a file cut short or altered.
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
