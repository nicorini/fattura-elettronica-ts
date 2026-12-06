import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { extractP7m, P7mError } from '../p7m/index.js';
import type { Io } from './io.js';
import { errnoSuffix } from './messages.js';

/** The argument that means stdin. */
export const STDIN = '-';

/** An invoice read from a file or from stdin, its envelope already opened. */
export interface InputFile {
  /** The path as the user gave it, or `-` for stdin. */
  readonly source: string;
  /** The XML: the file itself, or what the `.p7m` envelope holds. */
  readonly xml: Uint8Array;
  /** Whether the input was a signed `.p7m` envelope. */
  readonly p7m: boolean;
  /** For a `.p7m`: whether the envelope was malformed and read by the tolerant pass. */
  readonly lenient: boolean;
  /** The size in bytes of the file read: for a `.p7m`, the envelope. */
  readonly size: number;
}

/**
 * Why a file could not be read: `file.read` (missing, a folder, no permission) or the code of
 * the `P7mError`. Commands add the `xml.*` codes of `ParseError` when the XML is not a FatturaPA.
 */
export interface InputFailure {
  readonly code: string;
  /** In Italian. */
  readonly message: string;
}

export type InputResult =
  | { readonly ok: true; readonly file: InputFile }
  | { readonly ok: false; readonly source: string; readonly error: InputFailure };

/**
 * Reads a file (relative to `io.cwd`) or stdin, and opens it with `extractP7m` when it is a
 * `.p7m`: recognized by its content, not by its extension, because files are often misnamed.
 */
export async function readInput(source: string, io: Io): Promise<InputResult> {
  let bytes: Uint8Array;
  try {
    bytes = source === STDIN ? await io.stdin() : await readFile(resolve(io.cwd, source));
  } catch (error) {
    return { ok: false, source, error: { code: 'file.read', message: readFailure(error) } };
  }
  if (looksLikeXml(bytes))
    return {
      ok: true,
      file: { source, xml: bytes, p7m: false, lenient: false, size: bytes.length },
    };
  try {
    const { xml, lenient } = extractP7m(bytes);
    return { ok: true, file: { source, xml, p7m: true, lenient, size: bytes.length } };
  } catch (error) {
    if (!(error instanceof P7mError)) throw error;
    return { ok: false, source, error: { code: error.code, message: error.message } };
  }
}

const SPACES = new Set([0x20, 0x09, 0x0a, 0x0d]);
const LT = 0x3c;

/**
 * Whether the bytes are XML rather than an envelope: after a byte order mark and spaces, an XML
 * starts with `<`, which no envelope does (DER starts with 0x30, base64 and PEM with a letter or
 * `-`). Blank content counts as XML, so that it is reported as an empty XML.
 */
function looksLikeXml(bytes: Uint8Array): boolean {
  let at = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) at = 3;
  else if ((bytes[0] === 0xfe && bytes[1] === 0xff) || (bytes[0] === 0xff && bytes[1] === 0xfe)) {
    return true;
  }
  while (at < bytes.length && SPACES.has(bytes[at] as number)) at++;
  return at === bytes.length || bytes[at] === LT;
}

function readFailure(error: unknown): string {
  const code = (error as NodeJS.ErrnoException).code;
  switch (code) {
    case 'ENOENT':
      return 'Il file non esiste.';
    case 'EISDIR':
      return 'È una cartella, non un file.';
    case 'EACCES':
    case 'EPERM':
      return 'Non ho il permesso di leggere il file.';
    default:
      return `Impossibile leggere il file${errnoSuffix(error)}.`;
  }
}
