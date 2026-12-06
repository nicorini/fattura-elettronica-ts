// The examples of the README run as they are written, against the source of the library: the
// imports of the package point at src/index.ts and src/p7m/index.ts, 'fattura.xml' at an official
// example and 'fattura.xml.p7m' at the same example signed.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test, vi } from 'vitest';

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const examples = [...readme.matchAll(/^```ts\n([\s\S]*?)^```$/gm)].map((match) => match[1] ?? '');

const library = new URL('../src/index.ts', import.meta.url).href;
const p7mEntry = new URL('../src/p7m/index.ts', import.meta.url).href;
const invoice = new URL('./fixtures/official/IT01234567890_FPR01.xml', import.meta.url).pathname;
const signed = new URL('./fixtures/p7m/der.p7m', import.meta.url).pathname;
const directory = mkdtempSync(join(tmpdir(), 'fattura-readme-'));
afterAll(() => rmSync(directory, { recursive: true }));

test('the README has the nine examples: overview, read, p7m, attachments, build, createInvoice, file name, problems, menus', () => {
  expect(examples).toHaveLength(9);
});

test.each(examples.map((code, i) => [i + 1, code] as const))('example %i runs', async (i, code) => {
  const runnable = code
    .replaceAll("from 'fattura-elettronica-ts'", `from '${library}'`)
    .replaceAll("from 'fattura-elettronica-ts/p7m'", `from '${p7mEntry}'`)
    .replaceAll("'fattura.xml'", JSON.stringify(invoice))
    .replaceAll("'fattura.xml.p7m'", JSON.stringify(signed));
  expect(runnable).not.toContain("from 'fattura-elettronica-ts");
  const file = join(directory, `example-${i}.ts`);
  writeFileSync(file, runnable);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    await import(file);
    expect(log).toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});
