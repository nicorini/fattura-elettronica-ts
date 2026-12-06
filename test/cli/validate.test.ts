// `validate` run as a user would: files in a folder, arguments, stdin; checked through what it
// prints and its exit code.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { build, validate } from '../../src/index.js';
import { runCli } from '../helpers/cli.js';
import { officialBytes } from '../helpers/fixtures.js';
import { fpr12 } from '../helpers/invoices.js';
import { signed as envelopeOf } from '../helpers/p7m.js';

const valid = build(fpr12());
// The official example: its partite IVA and codice fiscale have a wrong check digit, which gives
// three errors and one warning.
const invalid = officialBytes('IT01234567890_FPR01');
// The same example signed, by scripts/p7m-fixtures.ts.
const signed = readFileSync(new URL('../fixtures/p7m/der.p7m', import.meta.url));
// Its last end-of-contents damaged (00 00 → 00 01): read only by the tolerant pass.
const damaged = readFileSync(new URL('../fixtures/p7m/ber-8192.p7m', import.meta.url));
damaged[damaged.length - 1] = 0x01;

describe('validate, output for people', () => {
  test('a valid file: no problems, exit 0', async () => {
    const run = await runCli(['validate', 'fattura.xml'], { files: { 'fattura.xml': valid } });
    expect(run).toMatchObject({
      code: 0,
      stderr: '',
      stdout: 'fattura.xml\n  nessun problema\n\n1 file: 1 valido\n',
    });
  });

  test('a file with problems: one line per problem, the message below, exit 1', async () => {
    const run = await runCli(['validate', 'errori.xml'], { files: { 'errori.xml': invalid } });
    expect(run.code).toBe(1);
    expect(run.stderr).toBe('');
    expect(run.stdout).toBe(
      [
        'errori.xml',
        '  errore 00300 FatturaElettronicaHeader.DatiTrasmissione.IdTrasmittente.IdCodice',
        "    L'IdCodice del trasmittente 01234567890 non è valido: la cifra di controllo non è quella attesa.",
        '  errore 00301 FatturaElettronicaHeader.CedentePrestatore.DatiAnagrafici.IdFiscaleIVA.IdCodice',
        '    La partita IVA 01234567890 non è valida: la cifra di controllo non è quella attesa.',
        '  errore 00306 FatturaElettronicaHeader.CessionarioCommittente.DatiAnagrafici.CodiceFiscale',
        '    Il codice fiscale 09876543210 non è valido: la cifra di controllo non è quella attesa.',
        '  avviso —     FatturaElettronicaBody[0].DatiGenerali.DatiTrasporto.DatiAnagraficiVettore.IdFiscaleIVA.IdCodice',
        '    La partita IVA 24681012141 non è valida: la cifra di controllo non è quella attesa.',
        '',
        '1 file: 0 validi, 1 con errori (3 errori, 1 avviso)',
        '',
      ].join('\n'),
    );
  });

  test('several files: a block each, the summary counts them all, the worst exit wins', async () => {
    const run = await runCli(['validate', 'a.xml', 'b.xml', 'c.xml'], {
      files: { 'a.xml': valid, 'b.xml': invalid, 'c.xml': valid },
    });
    expect(run.code).toBe(1);
    expect(run.stdout).toMatch(/^a\.xml\n {2}nessun problema\n\nb\.xml\n/);
    expect(run.stdout).toMatch(/\n\nc\.xml\n {2}nessun problema\n\n/);
    expect(run.stdout).toMatch(/\n3 file: 2 validi, 1 con errori \(3 errori, 1 avviso\)\n$/);
  });

  test('a valid file with warnings: listed, and still valid', async () => {
    const warned = new TextDecoder()
      .decode(invalid)
      .replaceAll('01234567890', '01234567897')
      .replace(
        '<CodiceFiscale>09876543210</CodiceFiscale>',
        '<CodiceFiscale>RSSMRA80A01H501U</CodiceFiscale>',
      );
    const run = await runCli(['validate', 'avvisi.xml'], { files: { 'avvisi.xml': warned } });
    expect(run.code).toBe(0);
    expect(run.stdout).toMatch(/^avvisi\.xml\n {2}avviso — {5}FatturaElettronicaBody/);
    expect(run.stdout).toMatch(/\n1 file: 1 valido \(1 avviso\)\n$/);
  });
});

describe('validate, files that cannot be checked', () => {
  test('reported in their block, the others still checked, exit 2', async () => {
    const run = await runCli(['validate', 'manca.xml', 'a.xml', 'manca-anche.xml', 'b.xml'], {
      files: { 'a.xml': valid, 'b.xml': invalid },
    });
    expect(run.code).toBe(2);
    expect(run.stdout).toContain('manca.xml\n  illeggibile: Il file non esiste. (file.read)\n');
    expect(run.stdout).toContain('a.xml\n  nessun problema\n');
    expect(run.stdout).toContain(
      'manca-anche.xml\n  illeggibile: Il file non esiste. (file.read)\n',
    );
    expect(run.stdout).toContain('b.xml\n  errore 00300');
    expect(run.stdout).toMatch(
      /\n4 file: 1 valido, 1 con errori, 2 illeggibili \(3 errori, 1 avviso\)\n$/,
    );
  });

  test('a folder', async () => {
    const run = await runCli(['validate', '.']);
    expect(run.code).toBe(2);
    expect(run.stdout).toContain('.\n  illeggibile: È una cartella, non un file. (file.read)\n');
  });

  test.each([
    ['XML that is not a FatturaPA', '<?xml version="1.0"?><html/>', 'xml.notFatturaPA'],
    ['malformed XML', '<p:FatturaElettronica', 'xml.malformed'],
    ['an empty file', '', 'xml.malformed'],
    ['neither XML nor an envelope', 'ciao', 'p7m.malformed'],
  ])('%s', async (_, content, code) => {
    const run = await runCli(['validate', 'x', 'a.xml'], { files: { x: content, 'a.xml': valid } });
    expect(run.code).toBe(2);
    expect(run.stdout).toMatch(
      new RegExp(`^x\\n {2}illeggibile: .+ \\(${code}\\)\\n\\na\\.xml\\n`),
    );
    expect(run.stdout).toMatch(/\n2 file: 1 valido, 1 illeggibile\n$/);
  });

  test('a detached signature', async () => {
    const detached = readFileSync(new URL('../fixtures/p7m/detached.p7m', import.meta.url));
    const run = await runCli(['validate', 'firma.p7m'], { files: { 'firma.p7m': detached } });
    expect(run.code).toBe(2);
    expect(run.stdout).toMatch(/^firma\.p7m\n {2}illeggibile: .+ \(p7m\.detached\)\n/);
  });

  test('no files: a usage error, exit 2', async () => {
    const run = await runCli(['validate']);
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('Indica almeno un file da controllare, o - per stdin.');
  });
});

describe('validate, .p7m and stdin', () => {
  test('a .p7m is opened by its content, whatever its name', async () => {
    const run = await runCli(['validate', 'firmata.p7m', 'firmata.xml'], {
      files: { 'firmata.p7m': signed, 'firmata.xml': signed },
    });
    expect(run.code).toBe(1);
    expect(run.stdout).toMatch(/^firmata\.p7m\n {2}errore 00300 /);
    expect(run.stdout).toMatch(/\n\nfirmata\.xml\n {2}errore 00300 /);
  });

  test('a malformed envelope read by the tolerant pass gets a line of its own', async () => {
    const run = await runCli(['validate', 'rovinata.p7m'], { files: { 'rovinata.p7m': damaged } });
    expect(run.code).toBe(1);
    expect(run.stdout).toMatch(
      /^rovinata\.p7m\n {2}busta \.p7m malformata, letta in modo tollerante\n {2}errore 00300 /,
    );
  });

  test('- reads stdin, XML or .p7m', async () => {
    const xml = await runCli(['validate', '-'], { stdin: valid });
    expect(xml).toMatchObject({ code: 0, stdout: '-\n  nessun problema\n\n1 file: 1 valido\n' });
    const p7m = await runCli(['validate', '-'], { stdin: signed });
    expect(p7m.code).toBe(1);
    expect(p7m.stdout).toMatch(/^-\n {2}errore 00300 /);
  });
});

describe('validate --json', () => {
  test('an array, one item per file, with the problems of the API; exit codes unchanged', async () => {
    const run = await runCli(['validate', '--json', 'a.xml', 'b.p7m', 'c.p7m', 'manca.xml', 'd'], {
      files: { 'a.xml': valid, 'b.p7m': signed, 'c.p7m': damaged, d: '<html/>' },
    });
    expect(run.code).toBe(2);
    expect(run.stderr).toBe('');
    const { problems } = validate(invalid);
    expect(JSON.parse(run.stdout)).toEqual([
      { file: 'a.xml', valid: true, problems: [] },
      { file: 'b.p7m', valid: false, lenient: false, problems },
      { file: 'c.p7m', valid: false, lenient: true, problems },
      {
        file: 'manca.xml',
        error: { code: 'file.read', message: 'Il file non esiste.' },
      },
      { file: 'd', error: { code: 'xml.notFatturaPA', message: expect.any(String) } },
    ]);
  });

  test('always an array, also for one file', async () => {
    const run = await runCli(['validate', 'a.xml', '--json'], { files: { 'a.xml': valid } });
    expect(run.code).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual([{ file: 'a.xml', valid: true, problems: [] }]);
  });
});

describe('validate --today', () => {
  // 00403: the date of the invoice can't be after the day the SdI receives it.
  const dated = build(fpr12()).replace(/<Data>[^<]+<\/Data>/, '<Data>2026-03-15</Data>');

  test('is the reference date of the check on dates in the future', async () => {
    const before = await runCli(['validate', '--today', '2026-03-14', 'a.xml'], {
      files: { 'a.xml': dated },
    });
    expect(before.code).toBe(1);
    expect(before.stdout).toContain('errore 00403 ');
    const on = await runCli(['validate', '--today=2026-03-15', 'a.xml'], {
      files: { 'a.xml': dated },
    });
    expect(on.code).toBe(0);
  });

  test.each(['2026-02-30', '15/03/2026', 'oggi'])(
    '%s is not a date: a usage error, exit 2',
    async (today) => {
      const run = await runCli(['validate', '--today', today, 'a.xml'], {
        files: { 'a.xml': dated },
      });
      expect(run.code).toBe(2);
      expect(run.stdout).toBe('');
      expect(run.stderr).toContain(`--today vuole una data AAAA-MM-GG: ${today}`);
    },
  );
});

describe('validate, colors', () => {
  const files = { 'b.xml': invalid };

  test('on a terminal', async () => {
    const run = await runCli(['validate', 'b.xml'], { files, isTTY: true });
    expect(run.stdout).toContain('\u001b[1mb.xml\u001b[22m');
    expect(run.stdout).toContain('\u001b[31merrore\u001b[39m');
    expect(run.stdout).toContain('\u001b[33mavviso\u001b[39m');
  });

  test.each([
    ['not on a terminal', false, {}],
    ['with NO_COLOR', true, { NO_COLOR: '1' }],
  ])('none %s', async (_, isTTY, env) => {
    const run = await runCli(['validate', 'b.xml'], { files, isTTY, env });
    expect(run.stdout).not.toContain('\u001b[');
  });

  test('NO_COLOR empty counts as not set', async () => {
    const run = await runCli(['validate', 'b.xml'], { files, isTTY: true, env: { NO_COLOR: '' } });
    expect(run.stdout).toContain('\u001b[');
  });

  test('never in --json', async () => {
    const run = await runCli(['validate', '--json', 'b.xml'], { files, isTTY: true });
    expect(run.stdout).not.toContain('\u001b[');
  });
});

// The name of the file sent to the SdI (00001): the rule and its source are in
// sdi-file-name.test.ts; here only how the CLI passes the name to validate.
describe('validate --sdi-name', () => {
  test('a name the SdI rejects is an error 00001, exit 1', async () => {
    const run = await runCli(['validate', '--sdi-name', 'fattura.xml'], {
      files: { 'fattura.xml': valid },
    });
    expect(run.code).toBe(1);
    expect(run.stdout).toMatch(
      /^fattura\.xml\n {2}errore 00001\n {4}Il nome del file \(fattura\.xml\) /,
    );
    expect(run.stdout).toMatch(/\n1 file: 0 validi, 1 con errori \(1 errore\)\n$/);
  });

  test('a valid name: checked on the final name of the path, no problems', async () => {
    const run = await runCli(['validate', '--sdi-name', './IT01234567890_00001.xml'], {
      files: { 'IT01234567890_00001.xml': valid },
    });
    expect(run).toMatchObject({
      code: 0,
      stderr: '',
      stdout: './IT01234567890_00001.xml\n  nessun problema\n\n1 file: 1 valido\n',
    });
  });

  test('a signed file: .xml.p7m is a valid extension, a wrong name still an error', async () => {
    const run = await runCli(['validate', '--sdi-name', 'IT01234567890_00001.xml.p7m', 'x.p7m'], {
      files: { 'IT01234567890_00001.xml.p7m': signed, 'x.p7m': signed },
    });
    const [good, bad] = run.stdout.split('\n\n');
    expect(good).not.toMatch(/ 00001/);
    expect(bad).toMatch(/^x\.p7m\n {2}errore 00001\n/);
  });

  test('in --json, the problem of the name is one of the problems of the file', async () => {
    const run = await runCli(['validate', '--json', '--sdi-name', 'fattura.xml'], {
      files: { 'fattura.xml': valid },
    });
    expect(JSON.parse(run.stdout)).toEqual([
      {
        file: 'fattura.xml',
        valid: false,
        problems: validate(valid, { fileName: 'fattura.xml' }).problems,
      },
    ]);
  });

  test('without --sdi-name the name is not checked', async () => {
    const run = await runCli(['validate', 'fattura.xml'], { files: { 'fattura.xml': valid } });
    expect(run.code).toBe(0);
  });

  test('ignored with stdin, with a warning on stderr', async () => {
    const run = await runCli(['validate', '--sdi-name', '-', 'IT01234567890_00001.xml'], {
      stdin: valid,
      files: { 'IT01234567890_00001.xml': valid },
    });
    expect(run.code).toBe(0);
    expect(run.stdout).toMatch(/^-\n {2}nessun problema\n/);
    expect(run.stderr).toBe(
      '--sdi-name non vale con stdin (-): il nome del file non si controlla.\n',
    );
  });
});

// What reaches the SdI is the file sent: for a .p7m, the signed envelope, not the XML inside it.
// The limit is the one of the API, 5.000.000 bytes (sources in test/sdi-file-size.test.ts).
describe('validate, sdi.00003.warn on the size of a .p7m', () => {
  const LIMIT = 5_000_000;
  const encoder = new TextEncoder();

  /** A valid invoice of `size` bytes, padded by a comment after the root. */
  function xmlOfSize(size: number): Uint8Array {
    const room = size - encoder.encode(`${valid}<!---->`).length;
    return encoder.encode(`${valid}<!--${'x'.repeat(room)}-->`);
  }

  const sizeWarnings = (problems: readonly { code: string }[]) =>
    problems.filter((problem) => problem.code.startsWith('sdi.00003'));

  async function validateJson(file: Uint8Array) {
    const run = await runCli(['validate', '--json', 'fattura.xml.p7m'], {
      files: { 'fattura.xml.p7m': file },
    });
    const [outcome] = JSON.parse(run.stdout) as [{ valid: boolean; problems: { code: string }[] }];
    return { code: run.code, outcome };
  }

  // The warning of the API on an XML over the limit: the CLI gives the same, about the signed file.
  const [apiWarning] = sizeWarnings(validate(xmlOfSize(LIMIT + 1)).problems);

  test('a .p7m over the limit with its XML under it: the warning, about the signed file', async () => {
    const p7m = envelopeOf(xmlOfSize(LIMIT));
    expect(p7m.length).toBeGreaterThan(LIMIT);
    const { code, outcome } = await validateJson(p7m);
    expect(code).toBe(0);
    expect(outcome.valid).toBe(true);
    expect(sizeWarnings(outcome.problems)).toEqual([
      { ...apiWarning, message: expect.stringContaining('file firmato') },
    ]);
    expect(sizeWarnings(outcome.problems)[0]).toMatchObject({
      message: expect.stringContaining(`${p7m.length} byte`),
    });
  });

  test('a .p7m and its XML both over the limit: the warning once, about the signed file', async () => {
    const p7m = envelopeOf(xmlOfSize(LIMIT + 1));
    const { outcome } = await validateJson(p7m);
    expect(sizeWarnings(outcome.problems)).toEqual([
      { ...apiWarning, message: expect.stringContaining(`file firmato pesa ${p7m.length} byte`) },
    ]);
  });

  test('a .p7m of exactly 5.000.000 bytes passes', async () => {
    const overhead = envelopeOf(xmlOfSize(LIMIT - 100)).length - (LIMIT - 100);
    const p7m = envelopeOf(xmlOfSize(LIMIT - overhead));
    expect(p7m.length).toBe(LIMIT);
    const { outcome } = await validateJson(p7m);
    expect(sizeWarnings(outcome.problems)).toEqual([]);
  });

  test('an XML over the limit keeps the warning of the API', async () => {
    const xml = xmlOfSize(LIMIT + 1);
    const { outcome } = await validateJson(xml);
    expect(sizeWarnings(outcome.problems)).toEqual([apiWarning]);
  });
});
