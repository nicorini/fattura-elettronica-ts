#!/usr/bin/env node
import process from 'node:process';
import { Exit } from './exit.js';
import { processIo } from './io.js';
import { main } from './main.js';

try {
  process.exitCode = await main(process.argv.slice(2), processIo());
} catch (error) {
  // A bug: exit 2 ("could not check"), never 1, which would read as an invalid invoice.
  process.stderr.write(
    `Errore interno di fattura-elettronica-ts: ${String(error)}\nÈ un difetto della libreria: segnalalo nelle issue del progetto.\n`,
  );
  process.exitCode = Exit.unusable;
}
