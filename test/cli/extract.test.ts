// `extract` run as a user would: an invoice in a temporary folder, checked through the files it
// writes, what it prints and its exit code.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, onTestFinished, test } from 'vitest';
import { build, createAttachment } from '../../src/index.js';
import { runCli } from '../helpers/cli.js';
import { officialBytes } from '../helpers/fixtures.js';
import { firstBody, fpr12 } from '../helpers/invoices.js';
import { signed } from '../helpers/p7m.js';

const text = (content: string) => new TextEncoder().encode(content);

/**
 * An invoice with the attachments given, as `[NomeAttachment, content]`, in its first body. The
 * names go into the XML after `build`, which would refuse the hostile ones: as a careless issuer
 * would write them.
 */
function withAttachments(...attachments: [string, string][]): string {
  const fattura = fpr12();
  firstBody(fattura).Allegati = attachments.map(([, content], index) =>
    createAttachment({ NomeAttachment: `nome-${index}`, bytes: text(content) }),
  );
  return attachments.reduce(
    (xml, [name], index) =>
      xml.replace(`<NomeAttachment>nome-${index}<`, `<NomeAttachment>${escapeXml(name)}<`),
    build(fattura),
  );
}

const escapeXml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const read = (dir: string, name: string) => readFileSync(join(dir, name), 'utf8');

describe('extract, attachments', () => {
  test('writes the attachments of an XML in the current folder and lists them, exit 0', async () => {
    const run = await runCli(['extract', 'fattura.xml'], {
      files: { 'fattura.xml': withAttachments(['cortesia.pdf', 'pdf di cortesia']) },
    });
    expect(run).toMatchObject({ code: 0, stderr: '', stdout: 'cortesia.pdf\n' });
    expect(read(run.dir, 'cortesia.pdf')).toBe('pdf di cortesia');
  });

  test('a lot: the attachments of every body, numbered across the bodies', async () => {
    const fattura = fpr12();
    const first = firstBody(fattura);
    const second = structuredClone(first);
    second.DatiGenerali.DatiGeneraliDocumento.Numero = '2';
    first.Allegati = [createAttachment({ NomeAttachment: 'a.pdf', bytes: text('a') })];
    second.Allegati = [createAttachment({ NomeAttachment: 'a.pdf', bytes: text('b') })];
    fattura.FatturaElettronicaBody = [first, second];
    const xml = build(fattura).replace('<NomeAttachment>a.pdf<', '<NomeAttachment>..<');
    const run = await runCli(['extract', 'lotto.xml'], { files: { 'lotto.xml': xml } });
    expect(run).toMatchObject({ code: 0, stdout: 'allegato-1\na.pdf\n' });
    expect(read(run.dir, 'a.pdf')).toBe('b');
  });

  test('compressed attachments are saved as they are, not decompressed', async () => {
    const fattura = fpr12();
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff]);
    firstBody(fattura).Allegati = [
      createAttachment({ NomeAttachment: 'a.zip', AlgoritmoCompressione: 'ZIP', bytes: zip }),
    ];
    const run = await runCli(['extract', 'f.xml'], { files: { 'f.xml': build(fattura) } });
    expect(run.code).toBe(0);
    expect(new Uint8Array(readFileSync(join(run.dir, 'a.zip')))).toEqual(zip);
  });
});

describe('extract, names of the attachments', () => {
  test('doubles get -2, -3 before the extension: none overwrites another', async () => {
    const run = await runCli(['extract', 'fattura.xml'], {
      files: {
        'fattura.xml': withAttachments(
          ['nome.pdf', '1'],
          ['nome.pdf', '2'],
          ['../nome.pdf', '3'],
          ['nome-2.pdf', '4'],
          ['LEGGIMI', '5'],
          ['leggimi', '6'],
        ),
      },
    });
    expect(run.stdout).toBe('nome.pdf\nnome-2.pdf\nnome-3.pdf\nnome-2-2.pdf\nLEGGIMI\nleggimi-2\n');
    expect(
      ['nome.pdf', 'nome-2.pdf', 'nome-3.pdf', 'nome-2-2.pdf'].map((name) => read(run.dir, name)),
    ).toEqual(['1', '2', '3', '4']);
    // Case apart, as the file systems of macOS and Windows see them as the same file.
    expect(read(run.dir, 'leggimi-2')).toBe('6');
  });

  // NomeAttachment comes from whoever issued the invoice: it must never write outside the folder.
  test.each([
    ['../x.pdf', 'x.pdf'],
    ['../../../x.pdf', 'x.pdf'],
    ['/etc/x.pdf', 'x.pdf'],
    ['C:\\Windows\\x.pdf', 'x.pdf'],
    ['..\\..\\x.pdf', 'x.pdf'],
    ['cartella/sotto/x.pdf', 'x.pdf'],
    ['x\u0085.pdf', 'x.pdf'],
    ['x\n\r\t.pdf', 'x.pdf'],
    ['a<b>c:d"e|f?g*h.pdf', 'abcdefgh.pdf'],
    ['x\u202Egp.pdf', 'xgp.pdf'],
    ['  x.pdf. ', 'x.pdf'],
  ])('%j is written as %s, inside the folder', async (name, written) => {
    const run = await runCli(['extract', 'fattura.xml', '--dir', 'out'], {
      files: { 'fattura.xml': withAttachments([name, 'contenuto']) },
    });
    expect(run).toMatchObject({ code: 0, stderr: '', stdout: `${join('out', written)}\n` });
    expect(read(join(run.dir, 'out'), written)).toBe('contenuto');
  });

  test.each([[''], ['..'], ['.'], ['../'], ['/'], ['\u0085'], ['...']])(
    '%j gives no name: allegato-N, N its position among the attachments',
    async (name) => {
      const run = await runCli(['extract', 'fattura.xml'], {
        files: { 'fattura.xml': withAttachments(['a.pdf', 'a'], [name, 'b']) },
      });
      expect(run).toMatchObject({ code: 0, stdout: 'a.pdf\nallegato-2\n' });
      expect(read(run.dir, 'allegato-2')).toBe('b');
    },
  );

  // File systems refuse names over 255 bytes: cut before, else some files would be written and
  // then the run would fail.
  test.each([
    [`${'a'.repeat(300)}.pdf`, `${'a'.repeat(196)}.pdf`],
    [`${'è'.repeat(150)}.pdf`, `${'è'.repeat(98)}.pdf`],
    ['a'.repeat(300), 'a'.repeat(200)],
  ])('a name over 200 bytes is cut to 200, keeping the extension', async (name, written) => {
    const run = await runCli(['extract', 'fattura.xml'], {
      files: { 'fattura.xml': withAttachments([name, 'lungo'], ['b.pdf', 'b']) },
    });
    expect(run).toMatchObject({ code: 0, stderr: '', stdout: `${written}\nb.pdf\n` });
    expect(read(run.dir, written)).toBe('lungo');
  });

  test.each([['CON'], ['nul.pdf'], ['Com1.txt'], ['LPT9']])(
    '%j, a device on Windows, gets a _ in front',
    async (name) => {
      const run = await runCli(['extract', 'fattura.xml'], {
        files: { 'fattura.xml': withAttachments([name, 'x']) },
      });
      expect(run).toMatchObject({ code: 0, stdout: `_${name}\n` });
    },
  );
});

describe('extract, existing files', () => {
  const fattura = withAttachments(['a.pdf', 'nuovo a'], ['b.pdf', 'nuovo b']);

  test('without --force: writes nothing, names the files on stderr, exit 2', async () => {
    const run = await runCli(['extract', 'fattura.xml'], {
      files: { 'fattura.xml': fattura, 'b.pdf': 'vecchio b' },
    });
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('b.pdf');
    expect(run.stderr).toContain('--force');
    expect(existsSync(join(run.dir, 'a.pdf'))).toBe(false);
    expect(read(run.dir, 'b.pdf')).toBe('vecchio b');
  });

  test('with --force: overwrites them, exit 0', async () => {
    const run = await runCli(['extract', 'fattura.xml', '--force'], {
      files: { 'fattura.xml': fattura, 'b.pdf': 'vecchio b' },
    });
    expect(run).toMatchObject({ code: 0, stdout: 'a.pdf\nb.pdf\n' });
    expect(read(run.dir, 'b.pdf')).toBe('nuovo b');
  });

  test('with --force, a symbolic link is replaced, not followed', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'fattura-outside-'));
    onTestFinished(() => rmSync(outside, { recursive: true, force: true }));
    writeFileSync(join(outside, 'target'), 'da non toccare');
    const run = await runCli(['extract', 'fattura.xml', '--dir', 'out', '--force'], {
      files: { 'fattura.xml': fattura },
      before: (dir) => {
        mkdirSync(join(dir, 'out'));
        symlinkSync(join(outside, 'target'), join(dir, 'out', 'a.pdf'));
      },
    });
    expect(run.code).toBe(0);
    expect(read(outside, 'target')).toBe('da non toccare');
    expect(read(join(run.dir, 'out'), 'a.pdf')).toBe('nuovo a');
  });

  test('the input file is never overwritten, even with --force: the attachment gets -2', async () => {
    const xml = withAttachments(['FATTURA.xml', 'allegato']);
    const run = await runCli(['extract', 'fattura.xml', '--force'], {
      files: { 'fattura.xml': xml },
    });
    expect(run).toMatchObject({ code: 0, stdout: 'FATTURA-2.xml\n' });
    expect(read(run.dir, 'fattura.xml')).toBe(xml);
    expect(read(run.dir, 'FATTURA-2.xml')).toBe('allegato');
  });

  test('a folder with the name of a file: not overwritten even with --force, exit 2', async () => {
    const run = await runCli(['extract', 'fattura.xml', '--force'], {
      files: { 'fattura.xml': fattura },
      before: (dir) => mkdirSync(join(dir, 'b.pdf')),
    });
    expect(run.code).toBe(2);
    expect(run.stderr).toContain('b.pdf');
    expect(existsSync(join(run.dir, 'a.pdf'))).toBe(false);
  });
});

// The official example signed, by scripts/p7m-fixtures.ts: no attachments.
const signedOfficial = readFileSync(new URL('../fixtures/p7m/der.p7m', import.meta.url));
const official = officialBytes('IT01234567890_FPR01');

describe('extract, the XML of a .p7m', () => {
  test('is written with the name of the file without .p7m', async () => {
    const run = await runCli(['extract', 'IT01234567890_FPR01.xml.p7m', '--dir', 'out'], {
      files: { 'IT01234567890_FPR01.xml.p7m': signedOfficial },
    });
    expect(run).toMatchObject({ code: 0, stderr: '', stdout: 'out/IT01234567890_FPR01.xml\n' });
    expect(readFileSync(join(run.dir, 'out', 'IT01234567890_FPR01.xml'))).toEqual(
      Buffer.from(official),
    );
  });

  test.each([
    ['firmata.p7m', 'firmata.xml'],
    ['firmata.XML.P7M', 'firmata.XML'],
  ])('%s: without .p7m, .xml is added when the name does not end with it', async (file, xml) => {
    const run = await runCli(['extract', file], { files: { [file]: signedOfficial } });
    expect(run).toMatchObject({ code: 0, stdout: `${xml}\n` });
  });

  test('from stdin it is fattura.xml', async () => {
    const run = await runCli(['extract', '-'], { stdin: signedOfficial });
    expect(run).toMatchObject({ code: 0, stdout: 'fattura.xml\n' });
  });

  test('a .p7m recognized by its content, without the extension, gets .xml added', async () => {
    const run = await runCli(['extract', 'firmata.bin'], {
      files: { 'firmata.bin': signedOfficial },
    });
    expect(run).toMatchObject({ code: 0, stdout: 'firmata.bin.xml\n' });
  });

  test('and its attachments, which never take the name of the XML', async () => {
    // fattura.xml is the name of the XML from stdin.
    const xml = withAttachments(['fattura.xml', 'allegato']);
    const run = await runCli(['extract', '-'], { stdin: signed(text(xml)) });
    expect(run).toMatchObject({ code: 0, stdout: 'fattura.xml\nfattura-2.xml\n' });
    expect(read(run.dir, 'fattura-2.xml')).toBe('allegato');
  });

  test('a malformed envelope read by the tolerant pass: a warning on stderr', async () => {
    const damaged = readFileSync(new URL('../fixtures/p7m/ber-8192.p7m', import.meta.url));
    damaged[damaged.length - 1] = 0x01;
    const run = await runCli(['extract', 'f.xml.p7m'], { files: { 'f.xml.p7m': damaged } });
    expect(run).toMatchObject({ code: 0, stdout: 'f.xml\n' });
    expect(run.stderr).toContain('tollerante');
  });
});

describe('extract, nothing to extract', () => {
  test('an XML without attachments: says so, writes nothing, exit 0', async () => {
    const run = await runCli(['extract', 'f.xml', '--dir', 'out'], {
      files: { 'f.xml': official },
    });
    expect(run).toMatchObject({ code: 0, stderr: '' });
    expect(run.stdout).toContain('Nessun file da estrarre');
    expect(existsSync(join(run.dir, 'out'))).toBe(false);
  });
});

describe('extract, errors: a message on stderr, nothing written, exit 2', () => {
  test.each([
    ['a missing file', {}, 'Il file non esiste'],
    ['not a FatturaPA', { 'f.xml': '<a/>' }, 'xml.'],
    ['a broken .p7m', { 'f.xml': new Uint8Array([0x30, 0x03, 0x02, 0x01]) }, 'p7m.'],
    [
      'an attachment not in base64',
      { 'f.xml': withAttachments(['a.pdf', 'a']).replace(/<Attachment>[^<]*/, '<Attachment>@@@') },
      'attachment.base64',
    ],
  ])('%s', async (_, files, message) => {
    const run = await runCli(['extract', 'f.xml', '--dir', 'out'], { files });
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain(message);
    expect(existsSync(join(run.dir, 'out'))).toBe(false);
  });

  test('--dir is a file, not a folder', async () => {
    const run = await runCli(['extract', 'f.xml', '--dir', 'out'], {
      files: { 'f.xml': withAttachments(['a.pdf', 'a']), out: 'un file' },
    });
    expect(run.code).toBe(2);
    expect(run.stderr).toContain('out');
  });

  test.each([[['extract']], [['extract', 'a.xml', 'b.xml']], [['extract', 'a.xml', '--dir']]])(
    '%j: wrong arguments',
    async (args) => {
      const run = await runCli(args);
      expect(run.code).toBe(2);
      expect(run.stderr).toContain('extract --help');
    },
  );

  test('--help names the options', async () => {
    const run = await runCli(['extract', '--help']);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain('Uso: fattura-elettronica-ts extract');
    expect(run.stdout).toContain('--dir');
    expect(run.stdout).toContain('--force');
  });
});
