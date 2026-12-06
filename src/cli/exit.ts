/** Exit codes of every command. */
export const Exit = {
  /** Everything checked and fine, warnings included. */
  ok: 0,
  /** At least one validation error. */
  invalid: 1,
  /** Nothing could be checked: wrong arguments, a file that can't be read, not a FatturaPA. */
  unusable: 2,
} as const;

export type ExitCode = (typeof Exit)[keyof typeof Exit];

/** The worst of the codes: with several files, the worst one wins. */
export function worst(codes: Iterable<ExitCode>): ExitCode {
  let result: ExitCode = Exit.ok;
  for (const code of codes) if (code > result) result = code;
  return result;
}
