import process from 'node:process';

/** Where the CLI writes: stdout or stderr. */
export interface Output {
  write(text: string): void;
  /** Whether it is a terminal: colors only go there. */
  readonly isTTY: boolean;
}

/**
 * Everything the CLI takes from the outside world, passed in so that tests can run it in-process.
 * Files are read and written with `node:fs`, relative to `cwd`.
 */
export interface Io {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** All of stdin, read when a command is given `-`. */
  stdin(): Promise<Uint8Array>;
  readonly stdout: Output;
  readonly stderr: Output;
}

/** The streams of the running process. */
export function processIo(): Io {
  return {
    cwd: process.cwd(),
    env: process.env,
    stdin: async () => {
      const chunks: Uint8Array[] = [];
      for await (const chunk of process.stdin) chunks.push(chunk as Uint8Array);
      return Buffer.concat(chunks);
    },
    stdout: {
      isTTY: process.stdout.isTTY === true,
      write: (text) => process.stdout.write(text),
    },
    stderr: {
      isTTY: process.stderr.isTTY === true,
      write: (text) => process.stderr.write(text),
    },
  };
}
