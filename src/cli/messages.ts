// What more than one command prints, in Italian.

/** The warning for a `.p7m` envelope that was malformed and read by the tolerant pass. */
export const LENIENT_WARNING = 'busta .p7m malformata, letta in modo tollerante';

/**
 * A failure with its code, as the commands print it: `message (code)`. It takes an `InputFailure`
 * or the error itself (`ParseError`, `AttachmentError`).
 */
export function failureText(failure: { readonly code: string; readonly message: string }): string {
  return `${failure.message} (${failure.code})`;
}

/** The code of a failed call of Node to append to a message, as ` (ENOENT)`; empty if none. */
export function errnoSuffix(error: unknown): string {
  const code = (error as NodeJS.ErrnoException).code;
  return code === undefined ? '' : ` (${code})`;
}
