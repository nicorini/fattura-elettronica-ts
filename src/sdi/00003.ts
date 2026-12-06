// 00003, the file is too large. Unlike the other checks of the SdI it reads the file, not the
// invoice: validate runs it only on XML, as the size of an object as a file is not known.
import type { Problem } from '../problem.js';
import { sdiWarning } from './rule.js';
import { ALLEGATO_A, source } from './sources.js';

// The sources say only "5MB": 10⁶ bytes is the lower of the two readings (the other is
// 5 × 1024 × 1024), so the warning comes for every file the SdI may reject. A warning, as the
// reading of the SdI is not known.
const MAX_BYTES = 5_000_000;

/**
 * The warning `sdi.00003.warn` if the XML is over 5 MB: the bytes as given, or the text in UTF-8.
 * A signed file is a few KB larger than its XML, so the check may miss a file just under the limit.
 */
export function checkFileSize(input: string | Uint8Array): Problem[] {
  const size = typeof input === 'string' ? utf8Length(input) : input.length;
  return sizeWarning(size, 'Il file');
}

/**
 * The warning `sdi.00003.warn` if a signed `.p7m` of `size` bytes is over 5 MB: the SdI receives
 * the envelope, so its size counts, not the one of the XML inside.
 */
export function checkSignedFileSize(size: number): Problem[] {
  return sizeWarning(size, 'Il file firmato');
}

function sizeWarning(size: number, subject: string): Problem[] {
  if (size <= MAX_BYTES) return [];
  return [
    sdiWarning(
      '00003',
      '',
      `${subject} pesa ${size} byte e il SdI accetta file fino a 5 MB: potrebbe scartarlo (00003). Riduci o comprimi gli allegati, o spostali fuori dalla fattura.`,
      source(ALLEGATO_A, '14, 113'),
    ),
  ];
}

/** The length of `text` in UTF-8, as TextEncoder writes it, without encoding it. */
function utf8Length(text: string): number {
  let length = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) length += 1;
    else if (code < 0x800) length += 2;
    else if (code >= 0xd800 && code <= 0xdbff && isLowSurrogate(text.charCodeAt(i + 1))) {
      // A pair of surrogates is one character of 4 bytes.
      length += 4;
      i++;
    } else length += 3; // a lone surrogate becomes U+FFFD, 3 bytes
  }
  return length;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}
