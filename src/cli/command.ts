import type { OptionSpecs, ParsedArgs } from './args.js';
import type { ExitCode } from './exit.js';
import type { Io } from './io.js';

/** A command of the CLI (`validate`, …): one module in `commands/`, listed in `main.ts`. */
export interface Command {
  readonly name: string;
  /** One line for the help of the program, in Italian. */
  readonly summary: string;
  /** Its full help, in Italian, starting with its `Uso:` line; `--help` is added by `main`. */
  readonly help: string;
  /** Its options, without `--help`. */
  readonly options: OptionSpecs;
  run(args: ParsedArgs, io: Io): Promise<ExitCode>;
}
