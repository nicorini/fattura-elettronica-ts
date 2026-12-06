// The name of the file sent to the SdI (00001): `<paese><identificativo>_<progressivo>` and an
// extension. The rule is in the Specifiche SdI, pp. 9–10, and the Allegato A, pp. 12–13.
import { SdiFileNameError } from '../errors.js';
import type { Problem } from '../problem.js';
import { sdiError, sdiWarning } from './rule.js';
import { ELENCO_CONTROLLI, SPECIFICHE_SDI, source } from './sources.js';

// The sources give only the lengths of the identificativo; on SdICoop the name may hold only ASCII
// letters, digits, `_` and `.`, so the identificativo is alphanumeric. The country is upper case,
// as in ISO 3166-1 and in IdPaese; the extensions are lower case, as in every example.
const SDI_FILE_NAME =
  /^(?:IT[A-Za-z0-9]{11,16}|(?!IT)[A-Z]{2}[A-Za-z0-9]{2,28})_[A-Za-z0-9]{1,5}\.(?:xml|xml\.p7m|zip)$/;

// The same rule, ignoring case: the sources don't say whether `.XML` or `it` is rejected.
const SDI_FILE_NAME_ANY_CASE = new RegExp(SDI_FILE_NAME.source, 'i');

const SOURCE = `${source(SPECIFICHE_SDI, '9–10')}; ${source(ELENCO_CONTROLLI, 3)}`;

/** The problems of the name of the file sent to the SdI: the option `fileName` of validate. */
export function checkFileName(fileName: unknown): Problem[] {
  if (typeof fileName === 'string' && SDI_FILE_NAME.test(fileName)) return [];
  if (typeof fileName === 'string' && SDI_FILE_NAME_ANY_CASE.test(fileName)) {
    return [
      sdiWarning(
        '00001',
        '',
        `Il nome del file (${fileName}) è valido solo ignorando le maiuscole: le Specifiche non dicono se il SdI lo accetta. Usa il paese in maiuscolo e l'estensione in minuscolo (.xml, .xml.p7m, .zip).`,
        SOURCE,
      ),
    ];
  }
  return [
    sdiError(
      '00001',
      '',
      `Il nome del file (${String(fileName)}) non ha la forma <paese><identificativo>_<progressivo>.xml (o .xml.p7m, o .zip) che il SdI accetta: paese di due lettere maiuscole, identificativo di 11–16 lettere o cifre con il paese IT e di 2–28 altrimenti, progressivo di 1–5 lettere o cifre.`,
      SOURCE,
    ),
  ];
}

/** What `sdiFileName` needs: the identificativo of `IdTrasmittente`, or another, and the progressivo. */
export interface SdiFileNameInput {
  /** Country of the identificativo, two upper-case letters (ISO 3166-1 alpha-2): `IT`. */
  readonly IdPaese: string;
  /** The identificativo: 11–16 letters or digits with `IdPaese` IT, 2–28 otherwise. */
  readonly IdCodice: string;
  /** The progressivo of the file: 1–5 letters or digits, never used before by the same IdCodice. */
  readonly progressivo: string;
  /** `true` for a file signed CAdES (`.xml.p7m`); `.xml` by default, also for XAdES. */
  readonly signed?: boolean;
}

/**
 * The name the SdI wants for an invoice file: `<IdPaese><IdCodice>_<progressivo>.xml`, or
 * `.xml.p7m` with `signed: true`. Every name it returns passes the option `fileName` of `validate`
 * with no problem.
 *
 * The identificativo is usually that of `DatiTrasmissione.IdTrasmittente`, so
 * `{ ...IdTrasmittente, progressivo }` works; the SdI never compares it with the invoice, so an
 * intermediary may use its own. The progressivo is the sender's: the library doesn't count, nor
 * remember the names it made, so it doesn't know whether a name was already sent (00002, the SdI
 * rejects a name used twice). Archives `.zip` are not made.
 *
 * @throws {SdiFileNameError} `fileName.invalid` if `IdPaese`, `IdCodice` or `progressivo` don't
 * make a valid name; nothing is changed to make them fit (no upper case, no padding).
 * @example
 * sdiFileName({ IdPaese: 'IT', IdCodice: '01234567890', progressivo: '00001' });
 * // 'IT01234567890_00001.xml'
 */
export function sdiFileName(input: SdiFileNameInput): string {
  const { IdPaese, IdCodice, progressivo } = input;
  if (typeof IdPaese !== 'string' || !/^[A-Z]{2}$/.test(IdPaese)) {
    throw invalid(
      `IdPaese (${String(IdPaese)}) non è un codice paese di due lettere maiuscole (ISO 3166-1 alpha-2).`,
    );
  }
  const identificativo = IdPaese === 'IT' ? /^[A-Za-z0-9]{11,16}$/ : /^[A-Za-z0-9]{2,28}$/;
  if (typeof IdCodice !== 'string' || !identificativo.test(IdCodice)) {
    throw invalid(
      `IdCodice (${String(IdCodice)}) deve avere ${IdPaese === 'IT' ? 'da 11 a 16' : 'da 2 a 28'} lettere o cifre con IdPaese ${IdPaese}.`,
    );
  }
  if (typeof progressivo !== 'string' || !/^[A-Za-z0-9]{1,5}$/.test(progressivo)) {
    throw invalid(`Il progressivo (${String(progressivo)}) deve avere da 1 a 5 lettere o cifre.`);
  }
  return `${IdPaese}${IdCodice}_${progressivo}${input.signed === true ? '.xml.p7m' : '.xml'}`;
}

function invalid(message: string): SdiFileNameError {
  return new SdiFileNameError('fileName.invalid', `Nome file SdI non valido: ${message}`);
}
