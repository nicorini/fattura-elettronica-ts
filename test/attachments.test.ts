// The bytes of an Allegati: extractAttachment reads them from the base64 of Attachment,
// createAttachment writes them there.
import { describe, expect, test } from 'vitest';
import { AttachmentError, createAttachment, extractAttachment } from '../src/index.js';

describe('createAttachment and extractAttachment', () => {
  test('give back the same bytes, every byte value and every padding', () => {
    for (const length of [0, 1, 2, 3, 4, 255, 256, 257]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 7 + length) % 256);
      const allegato = createAttachment({ NomeAttachment: 'file.bin', bytes });
      expect(extractAttachment(allegato)).toEqual(bytes);
    }
  });
});

const hello = new TextEncoder().encode('hello');

describe('createAttachment', () => {
  test('writes the base64 on one line and keeps the other fields', () => {
    expect(
      createAttachment({
        NomeAttachment: 'hello.txt',
        AlgoritmoCompressione: 'ZIP',
        FormatoAttachment: 'TXT',
        DescrizioneAttachment: 'Saluto',
        bytes: hello,
      }),
    ).toEqual({
      NomeAttachment: 'hello.txt',
      AlgoritmoCompressione: 'ZIP',
      FormatoAttachment: 'TXT',
      DescrizioneAttachment: 'Saluto',
      Attachment: 'aGVsbG8=',
    });
  });

  test('encodes a large file on one line, as Node does', () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 31) % 256);
    const { Attachment } = createAttachment({ NomeAttachment: 'big.bin', bytes });
    expect(Attachment).toBe(Buffer.from(bytes).toString('base64'));
  });
});

describe('extractAttachment', () => {
  test.each([
    ['one line', 'aGVsbG8='],
    ['line breaks, LF', 'aGVs\nbG8='],
    ['line breaks, CRLF, and spaces', '  aGVs\r\n bG8=\r\n'],
    ['no padding', 'aGVsbG8'],
  ])('decodes the base64 with %s', (_, Attachment) => {
    expect(extractAttachment({ NomeAttachment: 'hello.txt', Attachment })).toEqual(hello);
  });

  test('gives no bytes for an empty Attachment', () => {
    expect(extractAttachment({ NomeAttachment: 'vuoto.txt', Attachment: '' })).toEqual(
      new Uint8Array(),
    );
  });

  test.each([
    ['a character out of the alphabet', 'aGVs!bG8='],
    ['base64url', 'aGVs-bG8_'],
    ['a length no bytes have', 'aGVsb'],
    ['padding in the middle', 'aG==bG8='],
    ['too much padding', 'aGVsbG8==='],
  ])('throws attachment.base64 on %s', (_, Attachment) => {
    expect(() => extractAttachment({ NomeAttachment: 'x.txt', Attachment })).toThrow(
      expect.objectContaining({ name: 'AttachmentError', code: 'attachment.base64' }),
    );
    expect(() => extractAttachment({ NomeAttachment: 'x.txt', Attachment })).toThrow(
      AttachmentError,
    );
  });
});
