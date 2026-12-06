import { type FatturaElettronica, ParseError, parse } from '../../index.js';
import { type ParsedArgs, UsageError } from '../args.js';
import type { Command } from '../command.js';
import { Exit, type ExitCode } from '../exit.js';
import { type InputFailure, readInput } from '../input.js';
import type { Io } from '../io.js';

export const showCommand: Command = {
  name: 'show',
  summary: 'stampa il contenuto di una fattura (.xml o .p7m) in JSON',
  help: `Uso: fattura-elettronica-ts show <file|->

Stampa il contenuto di una fattura FatturaPA, .xml o .p7m (il .p7m si riconosce dal contenuto),
come JSON indentato: i campi del modello di parse, con i valori come stanno nel file.
Non la valida: per i controlli c'è validate. Con - legge da stdin. Se la busta .p7m è malformata e si
legge in modo tollerante, lo dice su stderr.

Opzioni:
  -h, --help  mostra questo aiuto

Codici di uscita: 0 fattura letta, 2 file impossibile da leggere (manca, non è una FatturaPA,
.p7m rotto) o argomenti sbagliati.
`,
  options: {},
  run: runShow,
};

async function runShow(args: ParsedArgs, io: Io): Promise<ExitCode> {
  const [source, ...others] = args.positionals;
  if (source === undefined) throw new UsageError('Indica il file da mostrare, o - per stdin.');
  if (others.length > 0) throw new UsageError('show legge un file solo.');
  const input = await readInput(source, io);
  if (!input.ok) return unreadable(input.source, input.error, io);
  let fattura: FatturaElettronica;
  try {
    fattura = parse(input.file.xml);
  } catch (error) {
    if (!(error instanceof ParseError)) throw error;
    return unreadable(input.file.source, { code: error.code, message: error.message }, io);
  }
  io.stdout.write(`${JSON.stringify(fattura, null, 2)}\n`);
  if (input.file.lenient) {
    io.stderr.write(`${input.file.source}: busta .p7m malformata, letta in modo tollerante\n`);
  }
  return Exit.ok;
}

function unreadable(source: string, error: InputFailure, io: Io): ExitCode {
  io.stderr.write(`${source}: ${error.message} (${error.code})\n`);
  return Exit.unusable;
}
