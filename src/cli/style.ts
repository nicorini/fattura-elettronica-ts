import type { Io, Output } from './io.js';

/** Styles for the output of people: ANSI colors on a terminal, plain text elsewhere. */
export interface Style {
  bold(text: string): string;
  red(text: string): string;
  yellow(text: string): string;
  green(text: string): string;
}

const plain: Style = {
  bold: (text) => text,
  red: (text) => text,
  yellow: (text) => text,
  green: (text) => text,
};

const ansi = (open: number, close: number) => (text: string) =>
  `\u001b[${open}m${text}\u001b[${close}m`;

const colored: Style = {
  bold: ansi(1, 22),
  red: ansi(31, 39),
  yellow: ansi(33, 39),
  green: ansi(32, 39),
};

/** Colors only on a terminal, and never with `NO_COLOR` set to a non-empty value (no-color.org). */
export function styleFor(output: Output, env: Io['env']): Style {
  const noColor = env.NO_COLOR !== undefined && env.NO_COLOR !== '';
  return output.isTTY && !noColor ? colored : plain;
}
