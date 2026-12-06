import { decodeBase64, encodeBase64 } from './base64.js';
import { AttachmentError } from './errors.js';
import type { Allegati } from './generated/model.js';

/**
 * The bytes of an attachment: its `Attachment` decoded from base64. Spaces and line breaks in the
 * base64 are ignored, as some programs break it into lines. The attachment stays in the invoice:
 * the function only returns its bytes.
 *
 * The bytes are not decompressed: with `AlgoritmoCompressione` (e.g. `ZIP`) they are the
 * compressed file, as it is in the invoice.
 *
 * @throws {AttachmentError} `attachment.base64` if `Attachment` is not valid base64.
 * @example
 * const fattura = parse(readFileSync('fattura.xml'));
 * for (const allegato of fattura.FatturaElettronicaBody[0].Allegati ?? []) {
 *   const bytes = extractAttachment(allegato);
 *   // NomeAttachment is chosen by whoever issued the invoice: never a path to write to as it is.
 *   console.log(allegato.NomeAttachment, bytes.length, 'byte');
 * }
 */
export function extractAttachment(allegato: Allegati): Uint8Array {
  const bytes = decodeBase64(allegato.Attachment.replace(/\s+/g, ''));
  if (bytes === undefined) {
    throw new AttachmentError(
      'attachment.base64',
      `L'allegato ${JSON.stringify(allegato.NomeAttachment)} non è in base64 valido.`,
    );
  }
  return bytes;
}

/** The input of {@link createAttachment}: the fields of `Allegati`, with the bytes of the file. */
export interface CreateAttachmentInput extends Omit<Allegati, 'Attachment'> {
  /** The content of the file, encoded in base64 into `Attachment`. */
  readonly bytes: Uint8Array;
}

/**
 * An attachment of the invoice from the bytes of a file: `Attachment` is their base64, on one
 * line. The other fields are copied as they are; the bytes are not compressed (with
 * `AlgoritmoCompressione`, pass bytes compressed already).
 *
 * The SdI rejects a file over 5 MB (00003): attachments count in its size.
 *
 * @example
 * const allegato = createAttachment({
 *   NomeAttachment: 'fattura.pdf',
 *   FormatoAttachment: 'PDF',
 *   bytes: readFileSync('fattura.pdf'),
 * });
 */
export function createAttachment(input: CreateAttachmentInput): Allegati {
  const { bytes, ...fields } = input;
  return { ...fields, Attachment: encodeBase64(bytes) };
}
