/**
 * Writes the signed envelopes of test/fixtures/p7m: the official example FPR01, signed with
 * OpenSSL by a self-signed certificate with an Italian subject and a made-up codice fiscale. The
 * tests read the files in the repo and don't need OpenSSL; run this again only to change them.
 *
 *   node scripts/p7m-fixtures.ts [path of openssl, default "openssl"]
 *
 * Needs OpenSSL 3.2 or later (`-cades`). Keys, certificates and signing times change at every
 * run, so every file changes too; the XML inside stays the same.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const openssl = process.argv[2] ?? 'openssl';
const root = new URL('../', import.meta.url);
const xmlPath = new URL('test/fixtures/official/IT01234567890_FPR01.xml', root).pathname;
const outDir = new URL('test/fixtures/p7m/', root).pathname;
const work = mkdtempSync(join(tmpdir(), 'p7m-fixtures-'));

function run(...args: string[]): void {
  execFileSync(openssl, args, { cwd: work, stdio: ['ignore', 'ignore', 'inherit'] });
}

/** A key and a self-signed certificate, with the subject that AgID prescribes for a person. */
function signer(name: string, surname: string, givenName: string, cf: string): void {
  run(
    'req',
    '-x509',
    '-newkey',
    'ec',
    '-pkeyopt',
    'ec_paramgen_curve:P-256',
    '-noenc',
    '-days',
    '3650',
    '-keyout',
    `${name}.key`,
    '-out',
    `${name}.pem`,
    '-subj',
    `/C=IT/SN=${surname}/GN=${givenName}/serialNumber=TINIT-${cf}/CN=${surname} ${givenName}`,
  );
}

/**
 * `openssl cms -sign` on the XML (or on `input`, a file in the work folder), DER output; `extra`
 * adds options. Returns the file.
 */
function sign(
  out: string,
  extra: readonly string[],
  signers: readonly string[] = ['a'],
  input: string = xmlPath,
): Buffer {
  const keys = signers.flatMap((s) => ['-signer', `${s}.pem`, '-inkey', `${s}.key`]);
  run('cms', '-sign', '-binary', '-in', input, ...keys, '-outform', 'DER', ...extra, '-out', out);
  return readFileSync(join(work, out));
}

// --- A minimal DER reader and BER writer, to re-encode a DER envelope with indefinite lengths.

interface Node {
  /** Identifier octets (one byte: every tag here is below 31). */
  tag: number;
  /** Contents octets, for a primitive. */
  value: Uint8Array;
  children: Node[];
}

function readDer(bytes: Uint8Array): Node[] {
  const nodes: Node[] = [];
  let at = 0;
  while (at < bytes.length) {
    const tag = bytes[at++] as number;
    let length = bytes[at++] as number;
    if (length & 0x80) {
      const count = length & 0x7f;
      length = 0;
      for (let i = 0; i < count; i++) length = length * 256 + (bytes[at++] as number);
    }
    const value = bytes.subarray(at, at + length);
    nodes.push({ tag, value, children: tag & 0x20 ? readDer(value) : [] });
    at += length;
  }
  return nodes;
}

function derLength(length: number): number[] {
  if (length < 0x80) return [length];
  const bytes: number[] = [];
  for (let n = length; n > 0; n = Math.floor(n / 256)) bytes.unshift(n % 256);
  return [0x80 | bytes.length, ...bytes];
}

function derOf(node: Node): Buffer {
  const value = node.tag & 0x20 ? Buffer.concat(node.children.map(derOf)) : node.value;
  return Buffer.concat([Buffer.from([node.tag, ...derLength(value.length)]), value]);
}

/** Indefinite length (`80` … `00 00`) for a constructed node. */
function indefinite(tag: number, contents: readonly Buffer[]): Buffer {
  return Buffer.concat([Buffer.from([tag, 0x80]), ...contents, Buffer.from([0, 0])]);
}

/**
 * The envelope as BER, as signing software that streams writes it: ContentInfo, its `[0]`,
 * SignedData, encapContentInfo and its `[0]` with indefinite lengths, and the eContent as a
 * constructed OCTET STRING (`24 80`) of `chunk` bytes per piece. Certificates and SignerInfo stay
 * DER. The signature covers the content, not its encoding, so it stays valid.
 */
function toBer(der: Uint8Array, chunk: number): Buffer {
  const [contentInfo] = readDer(der);
  const [contentType, explicit] = contentInfo?.children ?? [];
  const [signedData] = explicit?.children ?? [];
  if (contentType === undefined || signedData === undefined) throw new Error('not a ContentInfo');
  const fields = signedData.children.map((field, index) => {
    // encapContentInfo is the third field of SignedData: version, digestAlgorithms, then it.
    if (index !== 2) return derOf(field);
    const [eContentType, eContentExplicit] = field.children;
    const eContent = eContentExplicit?.children[0]?.value;
    if (eContentType === undefined || eContent === undefined) throw new Error('detached');
    const pieces: Buffer[] = [];
    for (let at = 0; at < eContent.length; at += chunk) {
      pieces.push(derOf({ tag: 0x04, value: eContent.subarray(at, at + chunk), children: [] }));
    }
    return indefinite(0x30, [derOf(eContentType), indefinite(0xa0, [indefinite(0x24, pieces)])]);
  });
  return indefinite(0x30, [derOf(contentType), indefinite(0xa0, [indefinite(0x30, fields)])]);
}

// --- The fixtures.

/** Checks with OpenSSL that the envelope opens and holds `expected` (the XML), byte for byte. */
function verify(file: Buffer, expected: Buffer = readFileSync(xmlPath)): void {
  writeFileSync(join(work, 'check.p7m'), file);
  run('cms', '-verify', '-noverify', '-binary', '-inform', 'DER', '-in', 'check.p7m', '-out', 'x');
  if (!readFileSync(join(work, 'x')).equals(expected)) throw new Error('content differs');
}

/** Base64 in lines of `width` characters, each ending with `newline`. */
function base64Lines(bytes: Buffer, width: number, newline: string): string {
  const text = bytes.toString('base64');
  let lines = '';
  for (let at = 0; at < text.length; at += width) lines += text.slice(at, at + width) + newline;
  return lines;
}

try {
  signer('a', 'ROSSI', 'MARIO', 'RSSMRA80A01H501U');
  signer('b', 'BIANCHI', 'ANNA', 'BNCNNA85T41F205X');

  const der = sign('der.p7m', ['-nodetach']);
  const files: Record<string, Buffer> = {
    // DER, definite lengths: `openssl cms -sign -binary -nodetach -outform DER`.
    'der.p7m': der,
    // BER, indefinite lengths, content in pieces of 1 000 bytes (as FatturaElettronica.NET has).
    'ber-1000.p7m': toBer(der, 1000),
    // BER, pieces of 8 192 bytes (as Odoo has): FPR01 is smaller, so the content is one piece
    // inside a constructed OCTET STRING.
    'ber-8192.p7m': toBer(der, 8192),
    // CAdES-BES, the signed attribute signingCertificateV2: `-cades`.
    'cades.p7m': sign('cades.p7m', ['-nodetach', '-cades']),
    // Two signers side by side in the same SignedData: two `-signer` and `-inkey`.
    'parallel.p7m': sign('parallel.p7m', ['-nodetach'], ['a', 'b']),
  };
  for (const file of Object.values(files)) verify(file);

  // Bytes after the envelope, which mail clients and file transfers add.
  files['trailing-lf.p7m'] = Buffer.concat([der, Buffer.from('\n')]);
  files['trailing-crlf.p7m'] = Buffer.concat([der, Buffer.from('\r\n')]);
  files['trailing-garbage.p7m'] = Buffer.concat([
    der,
    Buffer.from('garbage\x00\xff\x30\x80', 'latin1'),
  ]);
  // Text: the envelope in base64, as APIs, emails and the cassetto fiscale deliver it.
  // On one line, as `openssl base64 -A`.
  files['base64-line.p7m'] = Buffer.from(der.toString('base64'));
  // Lines of 64 characters with LF, as `openssl base64`.
  files['base64-lf.p7m'] = Buffer.from(base64Lines(der, 64, '\n'));
  // Lines of 76 characters with CRLF, as .NET `Convert.ToBase64String` with `InsertLineBreaks`.
  files['base64-crlf.p7m'] = Buffer.from(base64Lines(der, 76, '\r\n'));
  // Base64 of the base64 file on one line: the envelope encoded twice.
  files['base64-twice.p7m'] = Buffer.from(files['base64-line.p7m'].toString('base64'));
  // PEM, `-----BEGIN CMS-----` … `-----END CMS-----`: the DER file through
  // `openssl cms -cmsout -inform DER -outform PEM`.
  run('cms', '-cmsout', '-inform', 'DER', '-in', 'der.p7m', '-outform', 'PEM', '-out', 'der.pem');
  const pem = readFileSync(join(work, 'der.pem'));
  files['pem.p7m'] = pem;
  // The same PEM with text before and after, as in an email body.
  files['pem-text.p7m'] = Buffer.concat([
    Buffer.from('Fattura firmata in allegato.\r\n\r\n'),
    pem,
    Buffer.from('\r\nCordiali saluti\r\n'),
  ]);

  // Nested envelopes: a second signer signs the whole .p7m (DER inside DER), with
  // `openssl cms -sign -binary -nodetach -in der.p7m`; a third signs that one again, and the
  // outermost envelope is re-encoded as BER: from the outside, BER, then DER, then DER.
  const nested2 = sign('nested-2.p7m', ['-nodetach'], ['b'], 'der.p7m');
  verify(nested2, der);
  const nested3Der = sign('nested-3-der.p7m', ['-nodetach'], ['a'], 'nested-2.p7m');
  verify(nested3Der, nested2);
  files['nested-2.p7m'] = nested2;
  files['nested-3.p7m'] = toBer(nested3Der, 1000);
  verify(files['nested-3.p7m'], nested2);

  // A detached signature: the SignedData has no content (no `-nodetach`).
  files['detached.p7m'] = sign('detached.p7m', []);

  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(outDir, name), bytes);
  console.log(`Written ${Object.keys(files).length} files in ${outDir}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
