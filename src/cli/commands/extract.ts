import { lstat, mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import {
  type Allegati,
  AttachmentError,
  extractAttachment,
  type FatturaElettronica,
  ParseError,
  parse,
} from '../../index.js';
import { type ParsedArgs, UsageError } from '../args.js';
import type { Command } from '../command.js';
import { Exit, type ExitCode, worst } from '../exit.js';
import { type InputFile, readInput, STDIN } from '../input.js';
import type { Io } from '../io.js';
import { errnoSuffix, failureText, LENIENT_WARNING } from '../messages.js';

export const extractCommand: Command = {
  name: 'extract',
  summary: "salva l'XML dei .p7m e gli allegati delle fatture",
  help: `Uso: fattura-elettronica-ts extract <file…|-> [--dir <cartella>] [--force]

Salva l'XML di una fattura firmata .p7m e gli allegati di tutti i body della fattura, ogni
fattura nella sua sottocartella: il nome del file senza .p7m e senza .xml (fattura da stdin), con
-2 se due file danno lo stesso nome. Così gli allegati con lo stesso nome di fatture diverse non si
scontrano.
L'XML del .p7m prende il nome del file senza .p7m, con .xml in fondo se manca (da stdin
fattura.xml). Gli allegati compressi si salvano come sono, senza decomprimerli. Con - legge da
stdin.

I nomi degli allegati li sceglie chi emette la fattura: si tiene solo il nome finale, senza
cartelle né caratteri non validi, al più 200 byte (tenendo l'estensione); un nome vuoto diventa
allegato-N, un doppione nome-2.pdf, come un allegato con il nome del file d'ingresso.

Ogni fattura va per conto suo: un file illeggibile, o con file già esistenti nella sua
sottocartella, si segnala e gli altri si estraggono.

Opzioni:
  --dir <cartella>  dove creare le sottocartelle (creata se manca); di default la cartella corrente
  --force           sovrascrive i file che esistono già, mai il file d'ingresso
  -h, --help        mostra questo aiuto

Codici di uscita: 0 file scritti, o niente da estrarre; 2 almeno un file illeggibile, non FatturaPA,
con un allegato non valido o con file già esistenti senza --force (allora di quella fattura non
scrive nulla), o argomenti sbagliati.
`,
  options: {
    dir: { type: 'string' },
    force: { type: 'boolean' },
  },
  run: runExtract,
};

/** A file to write: its name in the folder and its content. */
interface Extracted {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** Why nothing was written; the message, in Italian, goes to stderr. */
class ExtractFailure extends Error {}

async function runExtract(args: ParsedArgs, io: Io): Promise<ExitCode> {
  const sources = args.positionals;
  if (sources.length === 0) {
    throw new UsageError('Indica almeno un file da estrarre, o - per stdin.');
  }
  if (sources.filter((source) => source === STDIN).length > 1) {
    throw new UsageError('stdin (-) si legge una volta sola.');
  }
  const dir = typeof args.values.dir === 'string' ? args.values.dir : '';
  const force = args.values.force === true;
  const folder = resolve(io.cwd, dir);
  const codes: ExitCode[] = [];
  for (const [source, subfolder] of subfolders(sources, folder, io)) {
    codes.push(await extractInvoice(source, join(dir, subfolder), force, io));
  }
  return worst(codes);
}

/**
 * The subfolder of each input: its name without `.p7m` and then `.xml`, or `fattura` from stdin,
 * with `-2`, `-3`… on doubles. It never takes the name of an input that is in `folder`.
 */
function subfolders(
  sources: readonly string[],
  folder: string,
  io: Io,
): [source: string, subfolder: string][] {
  const taken = new Set<string>();
  for (const source of sources) {
    const path = resolve(io.cwd, source);
    if (source !== STDIN && dirname(path) === folder) taken.add(fileKey(basename(path)));
  }
  return sources.map((source) => [source, unique(subfolderName(source), taken, 'folder')]);
}

function subfolderName(source: string): string {
  if (source === STDIN) return 'fattura';
  const name = basename(source)
    .replace(/\.p7m$/i, '')
    .replace(/\.xml$/i, '');
  return safeName(name) ?? 'fattura';
}

/**
 * Extracts one invoice in its subfolder `dir`: checks every file before writing
 * any. A failure goes to stderr and gives exit 2, without stopping the other invoices.
 */
async function extractInvoice(
  source: string,
  dir: string,
  force: boolean,
  io: Io,
): Promise<ExitCode> {
  try {
    const folder = resolve(io.cwd, dir);
    const files = await filesToExtract(source, folder, io);
    if (files.length === 0) {
      io.stdout.write(`Nessun file da estrarre in ${source}: né busta .p7m né allegati.\n`);
      return Exit.ok;
    }
    await checkTargets(folder, files, force);
    await createFolder(folder, dir);
    for (const file of files) {
      await write(folder, file, force);
      io.stdout.write(`${join(dir, file.name)}\n`);
    }
    return Exit.ok;
  } catch (error) {
    if (!(error instanceof ExtractFailure)) throw error;
    io.stderr.write(`${source}: ${error.message}\n`);
    return Exit.unusable;
  }
}

/**
 * The files the input holds: the XML of a `.p7m`, then the attachments of every body. Their names
 * never take the one of the input when it is in `folder`, so that not even `--force` overwrites it.
 */
async function filesToExtract(source: string, folder: string, io: Io): Promise<Extracted[]> {
  const input = await readInput(source, io);
  if (!input.ok) {
    throw new ExtractFailure(failureText(input.error));
  }
  if (input.file.lenient) {
    io.stderr.write(`${source}: ${LENIENT_WARNING}\n`);
  }
  const fattura = invoice(input.file);
  const taken = new Set<string>();
  const path = resolve(io.cwd, source);
  if (source !== STDIN && dirname(path) === folder) taken.add(fileKey(basename(path)));
  const files: Extracted[] = [];
  if (input.file.p7m) {
    files.push({ name: unique(xmlName(source), taken), bytes: input.file.xml });
  }
  const allegati = fattura.FatturaElettronicaBody.flatMap((body) => body.Allegati ?? []);
  for (const [index, allegato] of allegati.entries()) {
    files.push({ name: unique(attachmentName(allegato, index), taken), bytes: bytesOf(allegato) });
  }
  return files;
}

function invoice(file: InputFile): FatturaElettronica {
  try {
    return parse(file.xml);
  } catch (error) {
    if (!(error instanceof ParseError)) throw error;
    throw new ExtractFailure(failureText(error));
  }
}

function bytesOf(allegato: Allegati): Uint8Array {
  try {
    return extractAttachment(allegato);
  } catch (error) {
    if (!(error instanceof AttachmentError)) throw error;
    throw new ExtractFailure(failureText(error));
  }
}

/**
 * The name of the XML of a `.p7m`: the file without `.p7m`, with `.xml` added when what is left
 * does not end with it (`firmata.p7m`). A name without `.p7m`, an envelope recognized by its
 * content, always gets `.xml` added, else it would be the file itself.
 */
function xmlName(source: string): string {
  if (source === STDIN) return 'fattura.xml';
  const name = basename(source);
  const withoutP7m = name.replace(/\.p7m$/i, '');
  if (withoutP7m !== name && /\.xml$/i.test(withoutP7m))
    return safeName(withoutP7m) ?? 'fattura.xml';
  return safeName(`${withoutP7m}.xml`) ?? 'fattura.xml';
}

/**
 * Checks before writing anything: a file that exists stops the run, unless `force`; a folder or
 * anything but a file or a link always does.
 */
async function checkTargets(
  folder: string,
  files: readonly Extracted[],
  force: boolean,
): Promise<void> {
  const existing: string[] = [];
  const blocking: string[] = [];
  for (const { name } of files) {
    const stats = await lstat(join(folder, name)).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
      throw new ExtractFailure(`Impossibile controllare ${name}${errnoSuffix(error)}.`);
    });
    if (stats === undefined) continue;
    if (stats.isFile() || stats.isSymbolicLink()) existing.push(name);
    else blocking.push(name);
  }
  if (blocking.length > 0) {
    throw new ExtractFailure(
      `Nella cartella c'è già qualcosa che non è un file, non scrivo nulla: ${blocking.join(', ')}.`,
    );
  }
  if (existing.length > 0 && !force) {
    throw new ExtractFailure(
      `Questi file esistono già, non scrivo nulla (--force per sovrascriverli): ${existing.join(', ')}.`,
    );
  }
}

async function createFolder(folder: string, dir: string): Promise<void> {
  try {
    await mkdir(folder, { recursive: true });
  } catch (error) {
    throw new ExtractFailure(`Impossibile creare la cartella ${dir}${errnoSuffix(error)}.`);
  }
}

/**
 * Writes a file, never outside `folder`. A file that exists (only with `force`) is removed first,
 * so that a symbolic link is replaced rather than followed.
 */
async function write(folder: string, file: Extracted, force: boolean): Promise<void> {
  const path = resolve(folder, file.name);
  if (dirname(path) !== folder) {
    throw new ExtractFailure(`Il nome ${JSON.stringify(file.name)} non è un file della cartella.`);
  }
  try {
    if (force) await rm(path, { force: true });
    await writeFile(path, file.bytes, { flag: 'wx' });
  } catch (error) {
    throw new ExtractFailure(`Impossibile scrivere ${file.name}${errnoSuffix(error)}.`);
  }
}

/** The name of the file of the `index`-th attachment (from 0) of the invoice. */
function attachmentName(allegato: Allegati, index: number): string {
  return safeName(allegato.NomeAttachment) ?? `allegato-${index + 1}`;
}

/**
 * The name, or with `-2`, `-3`… before its extension (at the end for a folder) if a file of the
 * run already has it. Names are compared as macOS and Windows do (case apart, same Unicode
 * form), so none overwrites another.
 */
function unique(name: string, taken: Set<string>, kind: 'file' | 'folder' = 'file'): string {
  const dot = kind === 'file' ? name.lastIndexOf('.') : -1;
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  let candidate = name;
  for (let n = 2; taken.has(fileKey(candidate)); n++) candidate = `${stem}-${n}${extension}`;
  taken.add(fileKey(candidate));
  return candidate;
}

/** The key under which macOS and Windows see two names as the same file. */
const fileKey = (name: string) => name.normalize('NFC').toLowerCase();

/**
 * A name that can only be a file inside the folder, from one that comes from whoever issued the
 * invoice: its last segment after `/` or `\`, without control characters and those Windows
 * forbids, nor spaces and dots at the ends (Windows drops trailing ones), and at most
 * {@link MAX_NAME_BYTES}. `undefined` if nothing is left; a device name of Windows (`CON`,
 * `nul.pdf`) gets a `_` in front.
 */
function safeName(name: string): string | undefined {
  const last = name.split(/[/\\]/).at(-1) ?? '';
  const clean = shortened(trimmed(last.replace(/[\p{C}<>:"|?*]/gu, '')));
  if (clean === '') return undefined;
  return WINDOWS_DEVICE.test(clean) ? `_${clean}` : clean;
}

const trimmed = (name: string) => name.replace(/^\s+|[\s.]+$/gu, '');

/**
 * File systems refuse a name over 255 bytes: the cap stays below, to leave room for `-2` and the
 * `_` of a device name, so that writing a name never fails after other files are written.
 */
const MAX_NAME_BYTES = 200;

const utf8Length = (text: string) => new TextEncoder().encode(text).length;

/**
 * The name cut to {@link MAX_NAME_BYTES} of UTF-8, never inside a character: the cut falls on its
 * stem, so that the extension stays (unless the extension alone is too long).
 */
function shortened(name: string): string {
  if (utf8Length(name) <= MAX_NAME_BYTES) return name;
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 ? name.slice(dot) : '';
  const kept = utf8Length(extension) < MAX_NAME_BYTES / 2 ? extension : '';
  const stem = name.slice(0, name.length - kept.length);
  let budget = MAX_NAME_BYTES - utf8Length(kept);
  let cut = '';
  for (const character of stem) {
    budget -= utf8Length(character);
    if (budget < 0) break;
    cut += character;
  }
  return `${trimmed(cut)}${kept}`;
}

const WINDOWS_DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
