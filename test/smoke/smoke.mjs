// Smoke test of the published package on Bun and Deno: run from a project that installed the
// tarball, with the paths of an official example and of the same example signed.
//
//   bun smoke.mjs IT01234567890_FPR01.xml der.p7m
//   deno run --allow-read smoke.mjs IT01234567890_FPR01.xml der.p7m
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { smoke } from './check.mjs';

const [file, signed] = process.argv.slice(2);
if (file === undefined || signed === undefined) {
  throw new Error('Usage: smoke.mjs <official example> <signed example>');
}

console.log(smoke(readFileSync(file), readFileSync(signed)));
