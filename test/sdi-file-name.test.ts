// The name of the file sent to the SdI: sdiFileName makes it, the option fileName of validate checks
// it (00001).
//
// Source of the rule: Specifiche tecniche del SdI 1.8.5, §2.2, pp. 9–10 (same text in 1.8.4), and
// Allegato A 1.10, §1.2.2, pp. 15–16 (1.9.1: pp. 12–13): «il codice paese va espresso secondo lo
// standard ISO 3166-1 alpha-2 code; [...] la lunghezza di questo identificativo è di: 11 caratteri
// (minimo) e 16 caratteri (massimo) nel caso di codice paese IT; 2 caratteri (minimo) e 28
// caratteri (massimo) altrimenti; il progressivo univoco del file è rappresentato da una stringa
// alfanumerica di lunghezza massima di 5 caratteri e con valori ammessi [a-z], [A-Z], [0-9]. [...]
// l'estensione del file assume il valore ".xml" [...] oppure ".xml.p7m" [...] Il separatore [...] è
// il carattere underscore ("_")»; a compressed file has the same name with «.zip». The code 00001:
// Elenco controlli 2.1, p. 3.
// https://www.fatturapa.gov.it/export/documenti/Specifiche-tecniche-relative-al-Sistema-di-Interscambio-versione-1.8.5.pdf
// https://www.agenziaentrate.gov.it/portale/documents/d/guest/allegato-a-specifiche-tecniche-vers-1-10_
import { describe, expect, test } from 'vitest';
import { BuildError, build, SdiFileNameError, sdiFileName, validate } from '../src/index.js';
import { fpr12 } from './helpers/invoices.js';

const invoice = fpr12();

/** The problems of the file name that validate gives for `fileName`. */
const nameProblems = (fileName: string) =>
  validate(invoice, { fileName }).problems.filter((problem) =>
    problem.code.startsWith('sdi.00001'),
  );

describe('validate with fileName', () => {
  test('a name with the wrong form is the error 00001', () => {
    expect(nameProblems('fattura.xml')).toEqual([
      expect.objectContaining({
        code: 'sdi.00001',
        sdiCode: '00001',
        path: '',
        severity: 'error',
        source: expect.stringContaining('Specifiche tecniche del SdI'),
      }),
    ]);
  });

  // The examples of the Specifiche SdI (pp. 9–10, 38) and one name for each limit of the rule.
  test.each([
    ['ITAAABBB99T99X999W_00001.xml', 'codice fiscale, 16 characters'],
    ['IT99999999999_00002.xml.p7m', 'partita IVA, 11 characters, signed'],
    ['ITAAABBB99T99X999W_00001.zip', 'compressed'],
    ['IT01234567890_aZ9.xml', 'progressivo of 3 letters and digits'],
    ['FR12_1.xml', 'foreign identificativo of 2, progressivo of 1'],
    [`DE${'A'.repeat(28)}_00001.xml`, 'foreign identificativo of 28'],
    [`IT${'1'.repeat(16)}_00001.xml`, 'IT identificativo of 16'],
  ])('%s is a valid name (%s)', (fileName) => {
    expect(nameProblems(fileName)).toEqual([]);
  });

  test.each([
    ['IT0123456789_00001.xml', 'IT identificativo of 10'],
    [`IT${'1'.repeat(17)}_00001.xml`, 'IT identificativo of 17'],
    ['FR1_00001.xml', 'foreign identificativo of 1'],
    [`DE${'A'.repeat(29)}_00001.xml`, 'foreign identificativo of 29'],
    ['IT01234567890_000001.xml', 'progressivo of 6'],
    ['IT01234567890_.xml', 'empty progressivo'],
    ['IT01234567890_0000-.xml', 'progressivo with a dash'],
    ['IT01234567890-00001.xml', 'separator other than _'],
    ['IT01234567890_00001.p7m', 'p7m without xml'],
    ['IT01234567890_00001.zip.p7m', 'signed zip'],
    ['IT01234567890_00001.xml.zip', 'zip after xml'],
    ['IT01234567890_00001', 'no extension'],
    ['I01234567890_00001.xml', 'country of one letter'],
    ['ITAAABBB99T99X999W_00001. zip', 'space before the extension, a typo of the sources'],
    ['IT01234567890_00001_NS_001.xml', 'name of a notice of the SdI, not of an invoice'],
    ['IT0123-4567890_00001.xml', 'identificativo with a dash'],
    ['fatture/IT01234567890_00001.xml', 'a path, not a name'],
    ['', 'empty'],
  ])('%s is the error 00001 (%s)', (fileName) => {
    expect(nameProblems(fileName).map((problem) => problem.code)).toEqual(['sdi.00001']);
  });

  // The sources don't say whether case matters: the examples have the country in upper case and
  // the extensions in lower case. In doubt, a warning (ADR 0005).
  test.each([
    'IT01234567890_00001.XML',
    'IT01234567890_00001.Xml.P7M',
    'IT01234567890_00001.ZIP',
    'it01234567890_00001.xml',
  ])('%s, valid only ignoring case, is the warning 00001', (fileName) => {
    expect(nameProblems(fileName)).toEqual([
      expect.objectContaining({ code: 'sdi.00001.warn', path: '', severity: 'warning' }),
    ]);
    expect(nameProblems(fileName)[0]).not.toHaveProperty('sdiCode');
  });

  test('a valid name leaves a valid invoice valid', () => {
    expect(validate(invoice, { fileName: 'IT01234567890_00001.xml' }).valid).toBe(true);
  });

  test('the name is checked on XML, and on a file that is not a FatturaPA', () => {
    const codes = (input: Parameters<typeof validate>[0]) =>
      validate(input, { fileName: 'fattura.xml' }).problems.map((problem) => problem.code);
    expect(codes(build(invoice))).toEqual(['sdi.00001']);
    expect(codes('<nota/>')).toEqual(['xml.notFatturaPA', 'sdi.00001']);
  });

  test('without fileName the name is not checked', () => {
    expect(validate(invoice).problems).toEqual([]);
  });
});

describe('build with fileName', () => {
  test('refuses to write an invoice whose file name the SdI would reject', () => {
    expect(() => build(invoice, { fileName: 'fattura.xml' })).toThrow(BuildError);
    expect(() => build(invoice, { fileName: 'IT01234567890_00001.xml' })).not.toThrow();
    expect(() => build(invoice, { fileName: 'IT01234567890_00001.XML' })).not.toThrow();
  });
});

describe('sdiFileName', () => {
  test('makes the name of an unsigned file, and of a signed one', () => {
    expect(sdiFileName({ IdPaese: 'IT', IdCodice: '01234567890', progressivo: '00001' })).toBe(
      'IT01234567890_00001.xml',
    );
    expect(
      sdiFileName({
        IdPaese: 'IT',
        IdCodice: 'AAABBB99T99X999W',
        progressivo: 'aZ9',
        signed: true,
      }),
    ).toBe('ITAAABBB99T99X999W_aZ9.xml.p7m');
  });

  test('takes the IdTrasmittente of the invoice with the progressivo', () => {
    const { IdTrasmittente } = invoice.FatturaElettronicaHeader.DatiTrasmissione;
    const fileName = sdiFileName({ ...IdTrasmittente, progressivo: '1' });
    expect(fileName).toBe(`${IdTrasmittente.IdPaese}${IdTrasmittente.IdCodice}_1.xml`);
    expect(validate(invoice, { fileName }).valid).toBe(true);
  });

  test('makes foreign names of 2 to 28 characters', () => {
    expect(sdiFileName({ IdPaese: 'FR', IdCodice: '12', progressivo: '1' })).toBe('FR12_1.xml');
    expect(sdiFileName({ IdPaese: 'DE', IdCodice: 'A'.repeat(28), progressivo: '1' })).toBe(
      `DE${'A'.repeat(28)}_1.xml`,
    );
  });

  test.each([
    [{ IdPaese: 'IT', IdCodice: '01234567890', progressivo: '000001' }, 'progressivo'],
    [{ IdPaese: 'IT', IdCodice: '01234567890', progressivo: '' }, 'progressivo'],
    [{ IdPaese: 'IT', IdCodice: '01234567890', progressivo: '0000-' }, 'progressivo'],
    [{ IdPaese: 'it', IdCodice: '01234567890', progressivo: '00001' }, 'IdPaese'],
    [{ IdPaese: 'ITA', IdCodice: '01234567890', progressivo: '00001' }, 'IdPaese'],
    [{ IdPaese: 'IT', IdCodice: '0123456789', progressivo: '00001' }, 'IdCodice'],
    [{ IdPaese: 'IT', IdCodice: '1'.repeat(17), progressivo: '00001' }, 'IdCodice'],
    [{ IdPaese: 'FR', IdCodice: '1', progressivo: '00001' }, 'IdCodice'],
    [{ IdPaese: 'DE', IdCodice: 'A'.repeat(29), progressivo: '00001' }, 'IdCodice'],
    [{ IdPaese: 'IT', IdCodice: '0123-4567890', progressivo: '00001' }, 'IdCodice'],
  ])('refuses %o, naming %s', (input, field) => {
    let error: unknown;
    try {
      sdiFileName(input);
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeInstanceOf(SdiFileNameError);
    expect(error).toMatchObject({ name: 'SdiFileNameError', code: 'fileName.invalid' });
    expect((error as Error).message).toContain(field);
  });

  test('makes only names that validate accepts with no warning, never .zip', () => {
    for (const signed of [false, true]) {
      const fileName = sdiFileName({
        IdPaese: 'IT',
        IdCodice: '01234567890',
        progressivo: 'a',
        signed,
      });
      expect(fileName).not.toMatch(/zip$/i);
      expect(validate(invoice, { fileName }).problems).toEqual([]);
    }
  });
});
