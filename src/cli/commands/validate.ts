import { basename } from 'node:path';
import { type Problem, type ValidateOptions, validate } from '../../index.js';
import { checkSignedFileSize } from '../../sdi/00003.js';
import { calendarDay } from '../../sdi/today.js';
import { sortProblems } from '../../validation/report.js';
import { type ParsedArgs, UsageError } from '../args.js';
import type { Command } from '../command.js';
import { Exit, type ExitCode, worst } from '../exit.js';
import { type InputFailure, readInput, STDIN } from '../input.js';
import type { Io } from '../io.js';
import { failureText, LENIENT_WARNING } from '../messages.js';
import { type Style, styleFor } from '../style.js';

/** The outcome for one file. */
type Outcome =
  | {
      readonly file: string;
      readonly valid: boolean;
      /** Only for a `.p7m`. */
      readonly lenient?: boolean;
      readonly problems: readonly Problem[];
    }
  | { readonly file: string; readonly error: InputFailure };

export const validateCommand: Command = {
  name: 'validate',
  summary: 'controlla le fatture (.xml o .p7m) e stampa i problemi',
  help: `Uso: fattura-elettronica-ts validate <file…|->

Controlla una o più fatture FatturaPA, .xml o .p7m (il .p7m si riconosce dal contenuto): la
struttura dell'XSD e i controlli del SdI fattibili senza i dati dell'Agenzia. Con - legge da stdin.

Opzioni:
  --json              stampa l'esito in JSON: un array con un elemento per file
  --today AAAA-MM-GG  data di riferimento del controllo 00403 (date nel futuro); di default oggi
  --sdi-name          controlla anche il nome del file come il SdI (00001), per esempio
                      IT01234567890_00001.xml; non vale con stdin
  -h, --help          mostra questo aiuto

Codici di uscita: 0 nessun errore (anche con avvisi), 1 almeno un errore di validazione,
2 almeno un file impossibile da controllare (o argomenti sbagliati).
`,
  options: {
    json: { type: 'boolean' },
    today: { type: 'string' },
    'sdi-name': { type: 'boolean' },
  },
  run: runValidate,
};

async function runValidate(args: ParsedArgs, io: Io): Promise<ExitCode> {
  if (args.positionals.length === 0) {
    throw new UsageError('Indica almeno un file da controllare, o - per stdin.');
  }
  const options = validateOptions(args);
  const sdiName = args.values['sdi-name'] === true;
  if (sdiName && args.positionals.includes(STDIN)) {
    io.stderr.write('--sdi-name non vale con stdin (-): il nome del file non si controlla.\n');
  }
  const outcomes: Outcome[] = [];
  for (const source of args.positionals) {
    // The SdI sees only the final name of the path; stdin has no name to check.
    const fileName = sdiName && source !== STDIN ? { fileName: basename(source) } : {};
    outcomes.push(await check(source, { ...options, ...fileName }, io));
  }
  io.stdout.write(
    args.values.json === true
      ? `${JSON.stringify(outcomes, null, 2)}\n`
      : forPeople(outcomes, styleFor(io.stdout, io.env)),
  );
  return worst(outcomes.map(exitCode));
}

/**
 * The options of `validate` from the arguments. A wrong `--today` is a usage error, not a problem
 * of every file as `option.today` would be.
 */
function validateOptions(args: ParsedArgs): ValidateOptions {
  const { today } = args.values;
  if (typeof today !== 'string') return {};
  if (calendarDay(today) === undefined) {
    throw new UsageError(`--today vuole una data AAAA-MM-GG: ${today}`);
  }
  return { today };
}

async function check(source: string, options: ValidateOptions, io: Io): Promise<Outcome> {
  const input = await readInput(source, io);
  if (!input.ok) return { file: source, error: input.error };
  const { valid, problems } = validate(input.file.xml, options);
  // An `xml.*` problem is the ParseError of `parse`: the file is not a FatturaPA, so it could not
  // be checked at all, and it is the only problem.
  const notFatturaPA = problems.find((problem) => problem.code.startsWith('xml.'));
  if (notFatturaPA !== undefined) {
    return { file: source, error: { code: notFatturaPA.code, message: notFatturaPA.message } };
  }
  return {
    file: source,
    valid,
    ...(input.file.p7m ? { lenient: input.file.lenient } : {}),
    problems: input.file.p7m ? withSignedFileSize(problems, input.file.size) : problems,
  };
}

/**
 * The SdI receives the `.p7m`, not its XML: the size warning of the XML gives way to the one of
 * the signed file, so it comes once and about the file that is sent.
 */
function withSignedFileSize(problems: readonly Problem[], size: number): Problem[] {
  const others = problems.filter((problem) => problem.code !== 'sdi.00003.warn');
  return sortProblems([...others, ...checkSignedFileSize(size)]);
}

function exitCode(outcome: Outcome): ExitCode {
  if ('error' in outcome) return Exit.unusable;
  return outcome.valid ? Exit.ok : Exit.invalid;
}

function forPeople(outcomes: readonly Outcome[], style: Style): string {
  const blocks = outcomes.map((outcome) => {
    const lines = [style.bold(outcome.file)];
    if ('error' in outcome) {
      lines.push(`  ${style.red('illeggibile')}: ${failureText(outcome.error)}`);
      return `${lines.join('\n')}\n`;
    }
    if (outcome.lenient === true) {
      lines.push(`  ${style.yellow(LENIENT_WARNING)}`);
    }
    if (outcome.problems.length === 0) {
      lines.push(`  ${style.green('nessun problema')}`);
    } else {
      for (const problem of outcome.problems) lines.push(...problemLines(problem, style));
    }
    return `${lines.join('\n')}\n`;
  });
  return `${blocks.join('\n')}\n${summary(outcomes)}\n`;
}

/** Severity, code of the SdI (or `—`) and path; the message below. */
function problemLines(problem: Problem, style: Style): string[] {
  const severity = problem.severity === 'error' ? style.red('errore') : style.yellow('avviso');
  const sdiCode = (problem.sdiCode ?? '—').padEnd(5);
  return [`  ${severity} ${sdiCode} ${problem.path}`.trimEnd(), `    ${problem.message}`];
}

/** `2 file: 1 valido, 1 con errori (1 errore, 1 avviso)`. */
function summary(outcomes: readonly Outcome[]): string {
  let valid = 0;
  let invalid = 0;
  let unreadable = 0;
  let errors = 0;
  let warnings = 0;
  for (const outcome of outcomes) {
    if ('error' in outcome) {
      unreadable++;
      continue;
    }
    if (outcome.valid) valid++;
    else invalid++;
    for (const problem of outcome.problems) {
      if (problem.severity === 'error') errors++;
      else warnings++;
    }
  }
  const files = [count(valid, 'valido', 'validi')];
  if (invalid > 0) files.push(`${invalid} con errori`);
  if (unreadable > 0) files.push(count(unreadable, 'illeggibile', 'illeggibili'));
  const problems = [];
  if (errors > 0) problems.push(count(errors, 'errore', 'errori'));
  if (warnings > 0) problems.push(count(warnings, 'avviso', 'avvisi'));
  const detail = problems.length === 0 ? '' : ` (${problems.join(', ')})`;
  return `${outcomes.length} file: ${files.join(', ')}${detail}`;
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
