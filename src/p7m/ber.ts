// A strict reader of DER and BER (ITU-T X.690): tags, definite and indefinite lengths, nothing
// else. It reads the whole element and checks that every child fills its parent exactly, so a
// byte inserted anywhere in the structure is an error even where the content is never used.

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

const CONSTRUCTED = 0x20;

/** The first element of `bytes`; what follows it is ignored. */
export function readElement(bytes: Uint8Array): BerElement {
  return read(bytes, 0, bytes.length).element;
}

/** The element at `at`, which must end by `limit`, and where it ends. */
function read(bytes: Uint8Array, at: number, limit: number): { element: BerElement; end: number } {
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
  const first = bytes[at++] as number;
  const constructed = (tag & CONSTRUCTED) !== 0;

  if (first === 0x80) {
    if (!constructed) throw new BerError('indefinite length on a primitive');
    const children: BerElement[] = [];
    for (;;) {
      if (at + 1 < limit && bytes[at] === 0 && bytes[at + 1] === 0) {
        return { element: { tag, value: EMPTY, children }, end: at + 2 };
      }
      const child = read(bytes, at, limit);
      children.push(child.element);
      at = child.end;
    }
  }

  let length = first;
  if (first & 0x80) {
    const count = first & 0x7f;
    // Four bytes are already 4 GB: more is never a real file, and 0xff is reserved.
    if (count > 4) throw new BerError('length too long');
    length = 0;
    for (let i = 0; i < count; i++) {
      if (at >= limit) throw new BerError('length missing');
      length = length * 256 + (bytes[at++] as number);
    }
  }
  const end = at + length;
  if (end > limit) throw new BerError('length beyond the container');
  if (!constructed) return { element: { tag, value: bytes.subarray(at, end), children: [] }, end };

  const children: BerElement[] = [];
  while (at < end) {
    const child = read(bytes, at, end);
    children.push(child.element);
    at = child.end;
  }
  return { element: { tag, value: EMPTY, children }, end };
}

const EMPTY = new Uint8Array(0);
