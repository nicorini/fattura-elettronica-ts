// Smoke test of the "bin" of the published package on Node: run from a project that installed the
// tarball, with the paths of an official example and of the same example signed.
//
//   node cli.mjs IT01234567890_FPR01.xml der.p7m
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

const [file, signed] = process.argv.slice(2);
if (file === undefined || signed === undefined) {
  throw new Error('Usage: cli.mjs <official example> <signed example>');
}

// The command npm linked in node_modules/.bin, run as a user would.
function cli(...args) {
  const run = spawnSync('node_modules/.bin/fattura-elettronica-ts', args, { encoding: 'utf8' });
  if (run.error !== undefined) throw run.error;
  return run;
}

function check(condition, message) {
  if (!condition) throw new Error(`Smoke test of the CLI failed: ${message}`);
}

const { version } = JSON.parse(
  readFileSync('node_modules/fattura-elettronica-ts/package.json', 'utf8'),
);
const versionRun = cli('--version');
check(
  versionRun.status === 0 && versionRun.stdout === `${version}\n`,
  `--version: ${versionRun.stdout}`,
);

// The official example has partite IVA with a wrong check digit: errors, so exit 1.
const validateRun = cli('validate', '--json', file, signed);
check(
  validateRun.status === 1,
  `validate exited with ${validateRun.status}: ${validateRun.stderr}`,
);
const outcomes = JSON.parse(validateRun.stdout);
check(outcomes.length === 2, `validate gave ${outcomes.length} outcomes`);
check(outcomes[1].lenient === false, 'the .p7m was not opened');
for (const outcome of outcomes) {
  check(
    outcome.problems.some((problem) => problem.code === 'sdi.00301'),
    `${outcome.file}: no sdi.00301`,
  );
}

const missingRun = cli('validate', 'missing.xml');
check(missingRun.status === 2, `a missing file exited with ${missingRun.status}`);

// The XML of the signed example, written as the file name without .p7m, with .xml added
// (der.p7m gives der.xml); the example has no attachments.
const out = mkdtempSync(join(tmpdir(), 'fattura-smoke-'));
const extractRun = cli('extract', signed, '--dir', out);
const xml = join(out, signed.replace(/\.p7m$/, '').replace(/(?<!\.xml)$/i, '.xml'));
check(extractRun.status === 0, `extract exited with ${extractRun.status}: ${extractRun.stderr}`);
check(extractRun.stdout === `${xml}\n`, `extract printed ${extractRun.stdout}`);
check(readFileSync(xml).equals(readFileSync(file)), 'extract did not write the XML of the .p7m');
const againRun = cli('extract', signed, '--dir', out);
check(againRun.status === 2, `extract over an existing file exited with ${againRun.status}`);

console.log(`CLI ${version}: --version, validate and extract ok`);
