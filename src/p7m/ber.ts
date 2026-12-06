// A reader of DER and BER (ITU-T X.690): tags, definite and indefinite lengths, nothing else.
// It reads the whole element and checks that every child fills its parent exactly, so a byte
// inserted anywhere in the structure is an error even where the content is never used. Its
// tolerant mode forgives only what is left open at the end of the file (see readElement).
// Nothing grows with the declared lengths: elements are views on the input, depth is capped.

/** An element: its first identifier byte, and its contents (primitive) or children. */
export interface BerElement {
  /** First identifier byte: class, constructed bit and tag number (e.g. `0x30` SEQUENCE). */
  readonly tag: number;
  /** Contents of a primitive element, a view on the input; empty for a constructed one. */
  readonly value: Uint8Array;
  /** Children of a constructed element; empty for a primitive one. */
  readonly children: readonly BerElement[];
}

/** The structure is not valid BER. */
export class BerError extends Error {}

export const SEQUENCE = 0x30;
const CONSTRUCTED = 0x20;

// An envelope goes about 12 deep; deeper is a file built to exhaust the stack.
const MAX_DEPTH = 64;

/**
 * The first element of `bytes`; what follows it is ignored.
 *
 * `lenient` reads what signing software writes wrong at the end of the file: the end of the file
 * closes the containers still open there, those of indefinite length (whose last two bytes, the
 * end-of-contents, may be damaged) and those whose length goes past it. Inside a container that
 * ends before the file, nothing is forgiven: a byte inserted there stays an error.
 */
export function readElement(bytes: Uint8Array, lenient = false): BerElement {
  /** The element at `at`, which must end by `limit`, and where it ends. */
  function read(at: number, limit: number, depth: number): { element: BerElement; end: number } {
    if (depth > MAX_DEPTH) throw new BerError('nested too deep');
    if (at >= limit) throw new BerError('element missing');
    const tag = bytes[at++] as number;
    // Tag 0 is reserved for the end-of-contents of an indefinite length.
    if (tag === 0) throw new BerError('end-of-contents out of place');
    // High tag numbers (0x1f) go on in the next bytes, the last one with bit 8 off.
    if ((tag & 0x1f) === 0x1f) {
      while (at < limit && (bytes[at] as number) & 0x80) at++;
      at++;
    }
    if (at >= limit) throw new BerError('length missing');
    const lengthByte = bytes[at++] as number;
    const constructed = (tag & CONSTRUCTED) !== 0;

    if (lengthByte === 0x80) {
      if (!constructed) throw new BerError('indefinite length on a primitive');
      const children: BerElement[] = [];
      for (;;) {
        if (at + 1 < limit && bytes[at] === 0 && bytes[at + 1] === 0) {
          return { element: { tag, value: EMPTY, children }, end: at + 2 };
        }
        // Tolerant: the end of the file, or a damaged end-of-contents in its last two bytes.
        if (lenient && limit === bytes.length && at + 2 >= limit) {
          return { element: { tag, value: EMPTY, children }, end: limit };
        }
        const child = read(at, limit, depth + 1);
        children.push(child.element);
        at = child.end;
      }
    }

    let length = lengthByte;
    if (lengthByte & 0x80) {
      const count = lengthByte & 0x7f;
      // Four bytes are already 4 GB: more is never a real file, and 0xff is reserved.
      if (count > 4) throw new BerError('length too long');
      length = 0;
      for (let i = 0; i < count; i++) {
        if (at >= limit) throw new BerError('length missing');
        length = length * 256 + (bytes[at++] as number);
      }
    }
    let end = at + length;
    if (end > limit) {
      // Tolerant: a length past the end of the file ends with the file.
      if (!lenient || limit !== bytes.length) throw new BerError('length beyond the container');
      end = limit;
    }
    if (!constructed) {
      return { element: { tag, value: bytes.subarray(at, end), children: [] }, end };
    }

    const children: BerElement[] = [];
    while (at < end) {
      const child = read(at, end, depth + 1);
      children.push(child.element);
      at = child.end;
    }
    return { element: { tag, value: EMPTY, children }, end };
  }

  return read(0, bytes.length, 1).element;
}

const EMPTY = new Uint8Array(0);
