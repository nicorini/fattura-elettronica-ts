// Runs the CLI in-process, with fake standard streams and a temporary folder as the current
// directory: what a user would see in the terminal, without spawning Node.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vitest';
import { main } from '../../src/cli/main.js';

export interface CliRun {
  /** The exit code. */
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  /** The current directory of the run, deleted when the test ends. */
  readonly dir: string;
}

export interface CliSetup {
  /** Files to write in the current directory before the run. */
  readonly files?: Record<string, string | Uint8Array>;
  readonly stdin?: string | Uint8Array;
  /** Whether stdout is a terminal (default `false`, as in a pipe). */
  readonly isTTY?: boolean;
  readonly env?: Record<string, string | undefined>;
  /** Prepares the current directory before the run, after `files`. */
  readonly before?: (dir: string) => void;
}

export async function runCli(args: readonly string[], setup: CliSetup = {}): Promise<CliRun> {
  const dir = mkdtempSync(join(tmpdir(), 'fattura-cli-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(setup.files ?? {})) {
    writeFileSync(join(dir, name), content);
  }
  setup.before?.(dir);
  let stdout = '';
  let stderr = '';
  const stdin = setup.stdin ?? new Uint8Array();
  const code = await main(args, {
    cwd: dir,
    env: setup.env ?? {},
    stdin: async () => (typeof stdin === 'string' ? new TextEncoder().encode(stdin) : stdin),
    stdout: {
      isTTY: setup.isTTY ?? false,
      write: (text) => {
        stdout += text;
      },
    },
    stderr: {
      isTTY: false,
      write: (text) => {
        stderr += text;
      },
    },
  });
  return { code, stdout, stderr, dir };
}
