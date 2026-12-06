import { resolve } from 'node:path';
import { defineConfig } from 'tsdown';

// The entries of the library, as the CLI imports them from src and as they are built in dist.
const libraryEntries = new Map([
  [resolve('src/index.js'), './index.js'],
  [resolve('src/p7m/index.js'), './p7m.js'],
]);

export default defineConfig([
  {
    // One entry file per subpath in the "exports" of package.json.
    entry: { index: 'src/index.ts', p7m: 'src/p7m/index.ts' },
    // Code that both entries use goes in a chunk of its own, loaded once. A stable name, without a
    // hash, as test/expected-pack.txt lists every file of the package.
    outputOptions: { chunkFileNames: '[name].js' },
    // ESM only: Node 22 and later load ESM with require() too.
    format: 'esm',
    // Neither Node nor browser: the library is universal.
    platform: 'neutral',
    // .js and .d.ts, as declared in "exports" (package.json has "type": "module").
    fixedExtension: false,
    // TypeScript 7.0 has no API to generate .d.ts files yet.
    dts: { generator: 'oxc' },
  },
  {
    // The "bin" of package.json; it keeps its #!/usr/bin/env node.
    entry: { cli: 'src/cli/bin.ts' },
    format: 'esm',
    platform: 'node',
    fixedExtension: false,
    // A program, not a module to import: no types.
    dts: false,
    // The CLI imports the library from the files of its entries, not a copy bundled in cli.js.
    plugins: [
      {
        name: 'library-entries',
        resolveId(source, importer) {
          if (importer === undefined || !source.startsWith('.')) return null;
          const entry = libraryEntries.get(resolve(importer, '..', source));
          return entry === undefined ? null : { id: entry, external: true };
        },
      },
    ],
  },
]);
