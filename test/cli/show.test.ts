// `show` run as a user would: a file or stdin, checked through what it prints and its exit code.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parse } from '../../src/index.js';
import { runCli } from '../helpers/cli.js';
import { officialBytes } from '../helpers/fixtures.js';

// The official example, with three errors and one warning: `show` doesn't validate, so it prints it
// all the same.
const invoice = officialBytes('IT01234567890_FPR01');
// The same example signed, by scripts/p7m-fixtures.ts.
const signed = readFileSync(new URL('../fixtures/p7m/der.p7m', import.meta.url));
// Its last end-of-contents damaged (00 00 → 00 01): read only by the tolerant pass.
const damaged = readFileSync(new URL('../fixtures/p7m/ber-8192.p7m', import.meta.url));
damaged[damaged.length - 1] = 0x01;

describe('show', () => {
  test('an XML: its content as indented JSON on stdout, exit 0', async () => {
    const run = await runCli(['show', 'fattura.xml'], { files: { 'fattura.xml': invoice } });
    expect(run.code).toBe(0);
    expect(run.stderr).toBe('');
    expect(run.stdout).toMatch(/^\{\n {2}"\w+": /);
    expect(run.stdout.endsWith('}\n')).toBe(true);
    const shown = JSON.parse(run.stdout);
    expect(shown.versione).toBe('FPR12');
    expect(shown.FatturaElettronicaBody[0].DatiGenerali.DatiGeneraliDocumento.Numero).toBe('123');
    expect(shown).toEqual(parse(invoice));
  });

  test('a .p7m: the invoice inside the envelope, exit 0', async () => {
    const run = await runCli(['show', 'fattura.xml.p7m'], { files: { 'fattura.xml.p7m': signed } });
    expect(run).toMatchObject({ code: 0, stderr: '' });
    expect(JSON.parse(run.stdout)).toEqual(parse(invoice));
  });

  test('a malformed .p7m read by the tolerant pass: the JSON, and a warning on stderr', async () => {
    const run = await runCli(['show', 'rotta.p7m'], { files: { 'rotta.p7m': damaged } });
    expect(run.code).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual(parse(invoice));
    expect(run.stderr).toBe('rotta.p7m: busta .p7m malformata, letta in modo tollerante\n');
  });

  test('stdin with -', async () => {
    const run = await runCli(['show', '-'], { stdin: signed });
    expect(run).toMatchObject({ code: 0, stderr: '' });
    expect(JSON.parse(run.stdout)).toEqual(parse(invoice));
  });
});

describe('show, a file that cannot be read: a message on stderr, nothing on stdout, exit 2', () => {
  test('not a FatturaPA', async () => {
    const run = await runCli(['show', 'nota.xml'], { files: { 'nota.xml': '<nota>ciao</nota>' } });
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toMatch(/^nota\.xml: .+ \(xml\.notFatturaPA\)\n$/);
  });

  test('a missing file', async () => {
    const run = await runCli(['show', 'manca.xml']);
    expect(run).toMatchObject({
      code: 2,
      stdout: '',
      stderr: 'manca.xml: Il file non esiste. (file.read)\n',
    });
  });

  test('a broken .p7m', async () => {
    const run = await runCli(['show', 'rotta.p7m'], {
      files: { 'rotta.p7m': signed.subarray(0, 40) },
    });
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toMatch(/^rotta\.p7m: .+ \(p7m\.malformed\)\n$/);
  });
});

describe('show, wrong arguments: a message on stderr, exit 2', () => {
  test('more than one file', async () => {
    const run = await runCli(['show', 'a.xml', 'b.xml'], {
      files: { 'a.xml': invoice, 'b.xml': invoice },
    });
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('show legge un file solo');
    expect(run.stderr).toContain('fattura-elettronica-ts show --help');
  });

  test('no file', async () => {
    const run = await runCli(['show']);
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('Indica il file da mostrare, o - per stdin.');
  });
});

test('--help prints the help of show', async () => {
  const run = await runCli(['show', '--help']);
  expect(run).toMatchObject({ code: 0, stderr: '' });
  expect(run.stdout).toMatch(/^Uso: fattura-elettronica-ts show <file\|->\n/);
  expect(run.stdout).toContain('Non la valida');
  expect(run.stdout).toContain('Codici di uscita');
});

test('the help of the program lists show', async () => {
  const run = await runCli(['--help']);
  expect(run.stdout).toMatch(/^ {2}show /m);
});
