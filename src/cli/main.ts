import { parseCommandArgs, UsageError } from './args.js';
import type { Command } from './command.js';
import { extractCommand } from './commands/extract.js';
import { showCommand } from './commands/show.js';
import { validateCommand } from './commands/validate.js';
import { Exit, type ExitCode } from './exit.js';
import type { Io } from './io.js';
import { version } from './version.js';

const PROGRAM = 'fattura-elettronica-ts';

const commands: readonly Command[] = [validateCommand, showCommand, extractCommand];

const usage = `Uso: ${PROGRAM} <comando> [opzioni]`;

const programHelp = `${usage}

Controlla e legge le fatture elettroniche FatturaPA, .xml o firmate .p7m.

Comandi:
${commands.map((command) => `  ${command.name.padEnd(10)} ${command.summary}`).join('\n')}

Opzioni:
  -h, --help     mostra questo aiuto
  -v, --version  mostra la versione

\`${PROGRAM} <comando> --help\` mostra l'aiuto di un comando.
`;

const shortHelp = `${usage}
Comandi: ${commands.map((command) => command.name).join(', ')}.
\`${PROGRAM} --help\` per l'aiuto.
`;

const helpOption = { help: { type: 'boolean', short: 'h' } } as const;

/** Runs the CLI with the arguments after the program name; resolves to the exit code. */
export async function main(args: readonly string[], io: Io): Promise<ExitCode> {
  const [name, ...rest] = args;
  if (name === undefined) {
    io.stderr.write(shortHelp);
    return Exit.unusable;
  }
  if (name.startsWith('-') && name !== '-') return programOptions(args, io);
  const command = commands.find((candidate) => candidate.name === name);
  if (command === undefined) {
    io.stderr.write(`Comando sconosciuto: ${name}\n${shortHelp}`);
    return Exit.unusable;
  }
  try {
    const parsed = parseCommandArgs(rest, { ...command.options, ...helpOption });
    if (parsed.values.help === true) {
      io.stdout.write(command.help);
      return Exit.ok;
    }
    // Every command takes files: "" would be read as the current folder.
    if (parsed.positionals.includes('')) {
      throw new UsageError('Un nome di file vuoto (""): indica un file, o - per stdin.');
    }
    return await command.run(parsed, io);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    io.stderr.write(`${error.message}\n\`${PROGRAM} ${command.name} --help\` per l'aiuto.\n`);
    return Exit.unusable;
  }
}

/** `--help` and `--version` of the program, given before any command. */
function programOptions(args: readonly string[], io: Io): ExitCode {
  try {
    const { values } = parseCommandArgs(args, {
      ...helpOption,
      version: { type: 'boolean', short: 'v' },
    });
    if (values.help === true) {
      io.stdout.write(programHelp);
      return Exit.ok;
    }
    if (values.version === true) {
      io.stdout.write(`${version}\n`);
      return Exit.ok;
    }
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    io.stderr.write(`${error.message}\n${shortHelp}`);
    return Exit.unusable;
  }
  io.stderr.write(shortHelp);
  return Exit.unusable;
}
