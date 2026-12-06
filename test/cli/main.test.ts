// The program as a whole: help, version and wrong arguments, before any command runs.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { runCli } from '../helpers/cli.js';

const { version } = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };

describe('help and version', () => {
  test.each([['--help'], ['-h']])(
    '%s prints the help of the program on stdout, exit 0',
    async (flag) => {
      const run = await runCli([flag]);
      expect(run.code).toBe(0);
      expect(run.stderr).toBe('');
      expect(run.stdout).toContain('Uso: fattura-elettronica-ts <comando>');
      expect(run.stdout).toMatch(/^ {2}validate /m);
    },
  );

  test('--version prints the version of the package, exit 0', async () => {
    const run = await runCli(['--version']);
    expect(run).toMatchObject({ code: 0, stdout: `${version}\n`, stderr: '' });
  });

  test('-v is not an alias of --version: a wrong argument, exit 2', async () => {
    const run = await runCli(['-v']);
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('Uso: fattura-elettronica-ts <comando>');
  });

  test('the help lists --version without a short alias', async () => {
    const run = await runCli(['--help']);
    expect(run.stdout).toMatch(/^ {6}--version {2}mostra la versione$/m);
    expect(run.stdout).not.toContain('-v,');
  });

  test('--help after a command prints the help of the command', async () => {
    const run = await runCli(['validate', '--help']);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain('Uso: fattura-elettronica-ts validate');
    expect(run.stdout).toContain('--json');
    expect(run.stdout).toContain('--today');
  });
});

describe('wrong arguments: a short help on stderr, exit 2', () => {
  test('no arguments', async () => {
    const run = await runCli([]);
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('Uso: fattura-elettronica-ts <comando>');
  });

  test('an unknown command', async () => {
    const run = await runCli(['frobnicate']);
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('Comando sconosciuto: frobnicate');
    expect(run.stderr).toContain('Uso: fattura-elettronica-ts <comando>');
  });

  test('an unknown option of the program', async () => {
    const run = await runCli(['--frobnicate']);
    expect(run.code).toBe(2);
    expect(run.stderr).toContain('Opzione sconosciuta: --frobnicate');
  });

  test('an unknown option of a command', async () => {
    const run = await runCli(['validate', '--frobnicate', 'a.xml']);
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('Opzione sconosciuta: --frobnicate');
    expect(run.stderr).toContain('fattura-elettronica-ts validate --help');
  });

  test('an option without its value', async () => {
    const run = await runCli(['validate', 'a.xml', '--today']);
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("L'opzione --today vuole un valore");
  });

  test.each([[['validate', 'a.xml', '']], [['show', '']], [['extract', '', '--dir', 'out']]])(
    '%j: an empty file name is a usage error, nothing read',
    async (args) => {
      const run = await runCli(args, { files: { 'a.xml': '<a/>' } });
      expect(run).toMatchObject({ code: 2, stdout: '' });
      expect(run.stderr).toContain('nome di file vuoto');
      expect(run.stderr).toContain(`fattura-elettronica-ts ${args[0]} --help`);
    },
  );

  test('a value given to an option that takes none', async () => {
    const run = await runCli(['validate', '--json=yes', 'a.xml']);
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("L'opzione --json non vuole un valore");
  });
});
