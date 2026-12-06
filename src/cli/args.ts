import { parseArgs } from 'node:util';

/** An option of a command, as `parseArgs` of `node:util` takes it. */
export interface OptionSpec {
  readonly type: 'boolean' | 'string';
  readonly short?: string;
}

export type OptionSpecs = Readonly<Record<string, OptionSpec>>;

/** The arguments of a command after parsing. */
export interface ParsedArgs {
  readonly values: Readonly<Record<string, string | boolean | undefined>>;
  readonly positionals: readonly string[];
}

/** Arguments the CLI can't use; the message, in Italian, goes to the user. */
export class UsageError extends Error {
  override readonly name: string = 'UsageError';
}

/**
 * Parses the arguments of a command. `parseArgs` runs in its loose mode and the tokens are checked
 * here, so that the messages are in Italian like the rest of the CLI.
 */
export function parseCommandArgs(args: readonly string[], options: OptionSpecs): ParsedArgs {
  const { values, positionals, tokens } = parseArgs({
    args: [...args],
    options: { ...options },
    strict: false,
    allowPositionals: true,
    tokens: true,
  });
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    const spec = options[token.name];
    if (spec === undefined) throw new UsageError(`Opzione sconosciuta: ${token.rawName}`);
    if (spec.type === 'string' && token.value === undefined) {
      throw new UsageError(`L'opzione ${token.rawName} vuole un valore.`);
    }
    if (spec.type === 'boolean' && token.value !== undefined) {
      throw new UsageError(`L'opzione ${token.rawName} non vuole un valore.`);
    }
  }
  return { values, positionals };
}
