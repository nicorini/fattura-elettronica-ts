import { gzipSync } from 'node:zlib';
import { rolldown } from 'rolldown';

/**
 * Weight of each entry for those who bundle it: the file in dist with its dependencies, minified
 * and gzipped. Fails above the limit, so that a heavier build is a choice and not an accident.
 *
 *   pnpm build && node scripts/size.ts
 */

/**
 * Measured weight plus 10%. Raise it on purpose, writing down why, when the entry grows.
 *
 * Main entry, `fattura-elettronica-ts`:
 * - 0.1: 26 835 bytes.
 * - Descriptions of `CausalePagamento` and `BolloVirtuale`, the whole official text: 29 503 bytes.
 * - Level 2, `createInvoice` with its formulas shared by the new warnings of `validate`: 32 754
 *   bytes. Kept in the main entry: a separate entry would save little, since `validate` uses the
 *   same formulas.
 *
 * `fattura-elettronica-ts/p7m`, which shares with the main entry only the base64 (dist/base64.js,
 * counted in both):
 * - `extractP7m`: 2 164 bytes (4 989 minified).
 */
const entries = [
  { name: 'Main entry', file: 'dist/index.js', limit: 36_030 },
  { name: '/p7m entry', file: 'dist/p7m.js', limit: 2_380 },
];

const kB = (n: number): string => `${(n / 1000).toFixed(2)} kB`;

for (const { name, file, limit } of entries) {
  const bundle = await rolldown({ input: file, platform: 'neutral', logLevel: 'silent' });
  const { output } = await bundle.generate({ format: 'esm', minify: true });
  await bundle.close();

  const code = output.map((chunk) => (chunk.type === 'chunk' ? chunk.code : '')).join('');
  const bytes = gzipSync(code, { level: 9 }).length;

  console.log(`${name}, minified and gzipped: ${kB(bytes)} (limit ${kB(limit)})`);
  if (bytes > limit) {
    console.error(`${name}: over the limit by ${kB(bytes - limit)}.`);
    process.exitCode = 1;
  }
}
