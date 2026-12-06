// The shape of the public API that only the compiler sees: named options and read-only results.
// These assertions fail at `pnpm typecheck`, not at run time.
import { expectTypeOf, test } from 'vitest';
import {
  type Allegati,
  type AttachmentError,
  type AttachmentErrorCode,
  type BuildOptions,
  build,
  type CreateAttachmentInput,
  type CreateInvoiceError,
  type CreateInvoiceErrorCode,
  type CreateInvoiceInput,
  type CreateInvoiceProblem,
  createAttachment,
  createInvoice,
  extractAttachment,
  type FatturaElettronica,
  type Natura,
  type Problem,
  type ProblemCode,
  type SdiFileNameError,
  type SdiFileNameErrorCode,
  type SdiFileNameInput,
  sdiFileName,
  type ValidateOptions,
  type ValidationResult,
  validate,
} from '../src/index.js';
import { extractP7m, type P7mError, type P7mErrorCode, type P7mResult } from '../src/p7m/index.js';

test('validate and build take named options, and build has every option of validate', () => {
  expectTypeOf(validate).parameter(1).toEqualTypeOf<ValidateOptions | undefined>();
  expectTypeOf(build).parameter(1).toEqualTypeOf<BuildOptions | undefined>();
  expectTypeOf<BuildOptions>().toExtend<ValidateOptions>();
});

test('validate and build take the name of the file as a string', () => {
  expectTypeOf<ValidateOptions['fileName']>().toEqualTypeOf<string | undefined>();
  expectTypeOf<BuildOptions['fileName']>().toEqualTypeOf<string | undefined>();
});

test('sdiFileName takes the identificativo and the progressivo, and returns the name', () => {
  expectTypeOf(sdiFileName).parameters.toEqualTypeOf<[input: SdiFileNameInput]>();
  expectTypeOf(sdiFileName).returns.toEqualTypeOf<string>();
  expectTypeOf<SdiFileNameInput>().toEqualTypeOf<{
    readonly IdPaese: string;
    readonly IdCodice: string;
    readonly progressivo: string;
    readonly signed?: boolean;
  }>();
  // The IdTrasmittente of the model, spread, with the progressivo.
  expectTypeOf<
    FatturaElettronica['FatturaElettronicaHeader']['DatiTrasmissione']['IdTrasmittente'] & {
      progressivo: string;
    }
  >().toExtend<SdiFileNameInput>();
});

test('a SdiFileNameError has a SdiFileNameErrorCode', () => {
  expectTypeOf<SdiFileNameError>().toExtend<Error>();
  expectTypeOf<SdiFileNameError['code']>().toEqualTypeOf<SdiFileNameErrorCode>();
  expectTypeOf<SdiFileNameErrorCode>().toEqualTypeOf<'fileName.invalid'>();
});

test('the problems of a result are read-only', () => {
  expectTypeOf<ValidationResult['problems']>().toEqualTypeOf<readonly Problem[]>();
});

type Body = CreateInvoiceInput['FatturaElettronicaBody'][number];
type Servizi = Body['DatiBeniServizi'];
type Linea = Servizi['DettaglioLinee'][number];
type Riepilogo = NonNullable<Servizi['DatiRiepilogo']>[number];
type Documento = Body['DatiGenerali']['DatiGeneraliDocumento'];

test('createInvoice takes the model with the computed fields optional, and returns the model', () => {
  expectTypeOf(createInvoice).parameter(0).toEqualTypeOf<CreateInvoiceInput>();
  expectTypeOf(createInvoice).returns.toEqualTypeOf<FatturaElettronica>();
  expectTypeOf<Linea>().toHaveProperty('PrezzoTotale');
  expectTypeOf<{ PrezzoTotale?: string | number }>().toExtend<Pick<Linea, 'PrezzoTotale'>>();
  expectTypeOf<Pick<Linea, 'PrezzoTotale'>>().toEqualTypeOf<{ PrezzoTotale?: string | number }>();
  expectTypeOf<Omit<Servizi, 'DatiRiepilogo'>>().toExtend<Servizi>();
  expectTypeOf<Pick<Riepilogo, 'ImponibileImporto' | 'Imposta'>>().toEqualTypeOf<{
    ImponibileImporto?: string | number;
    Imposta?: string | number;
  }>();
  expectTypeOf<Documento['ImportoTotaleDocumento']>().toEqualTypeOf<string | number | undefined>();
  expectTypeOf<
    NonNullable<Documento['DatiCassaPrevidenziale']>[number]['ImportoContributoCassa']
  >().toEqualTypeOf<string | number | undefined>();
  expectTypeOf<NonNullable<Documento['DatiRitenuta']>[number]['ImportoRitenuta']>().toEqualTypeOf<
    string | number | undefined
  >();
  expectTypeOf<
    NonNullable<Body['DatiPagamento']>[number]['DettaglioPagamento'][number]['ImportoPagamento']
  >().toEqualTypeOf<string | number | undefined>();
});

test('the decimals of the input take a string or a number, the other leaves only a string', () => {
  expectTypeOf<Linea['PrezzoUnitario']>().toEqualTypeOf<string | number>();
  expectTypeOf<Linea['Quantita']>().toEqualTypeOf<string | number | undefined>();
  expectTypeOf<Linea['AliquotaIVA']>().toEqualTypeOf<string | number>();
  expectTypeOf<Riepilogo['Arrotondamento']>().toEqualTypeOf<string | number | undefined>();
  expectTypeOf<Linea['NumeroLinea']>().toEqualTypeOf<string>();
  expectTypeOf<Linea['Descrizione']>().toEqualTypeOf<string>();
  expectTypeOf<Documento['Data']>().toEqualTypeOf<string>();
  expectTypeOf<Linea['Natura']>().toEqualTypeOf<Natura | undefined>();
  // Fields that are neither decimal nor computed keep the type of the model.
  expectTypeOf<CreateInvoiceInput['FatturaElettronicaHeader']['DatiTrasmissione']>().toEqualTypeOf<
    FatturaElettronica['FatturaElettronicaHeader']['DatiTrasmissione']
  >();
});

test('a CreateInvoiceError lists its problems, each with a CreateInvoiceErrorCode', () => {
  expectTypeOf<CreateInvoiceError>().toExtend<Error>();
  expectTypeOf<CreateInvoiceError['problems']>().toEqualTypeOf<readonly CreateInvoiceProblem[]>();
  expectTypeOf<CreateInvoiceProblem['code']>().toEqualTypeOf<CreateInvoiceErrorCode>();
  expectTypeOf<CreateInvoiceErrorCode>().toEqualTypeOf<
    | 'create.number'
    | 'create.scontoAmbiguo'
    | 'create.imponibileCassa'
    | 'create.importoRitenuta'
    | 'create.importoTotaleDocumento'
    | 'create.importoPagamento'
  >();
  expectTypeOf<CreateInvoiceErrorCode>().toExtend<ProblemCode>();
});

test('extractP7m takes bytes or text and returns the XML as bytes, with lenient', () => {
  expectTypeOf(extractP7m).parameters.toEqualTypeOf<[input: Uint8Array | string]>();
  expectTypeOf(extractP7m).returns.toEqualTypeOf<P7mResult>();
  expectTypeOf<P7mResult>().toEqualTypeOf<{
    readonly xml: Uint8Array;
    readonly lenient: boolean;
  }>();
});

test('a P7mError has a P7mErrorCode', () => {
  expectTypeOf<P7mError>().toExtend<Error>();
  expectTypeOf<P7mError['code']>().toEqualTypeOf<P7mErrorCode>();
  expectTypeOf<P7mErrorCode>().toEqualTypeOf<'p7m.malformed' | 'p7m.detached'>();
});

test('extractAttachment and createAttachment turn an Allegati into bytes and back', () => {
  expectTypeOf(extractAttachment).parameters.toEqualTypeOf<[allegato: Allegati]>();
  expectTypeOf(extractAttachment).returns.toEqualTypeOf<Uint8Array>();
  expectTypeOf(createAttachment).parameters.toEqualTypeOf<[input: CreateAttachmentInput]>();
  expectTypeOf(createAttachment).returns.toEqualTypeOf<Allegati>();
  expectTypeOf<CreateAttachmentInput>().toEqualTypeOf<{
    NomeAttachment: string;
    AlgoritmoCompressione?: string;
    FormatoAttachment?: string;
    DescrizioneAttachment?: string;
    readonly bytes: Uint8Array;
  }>();
});

test('an AttachmentError has an AttachmentErrorCode', () => {
  expectTypeOf<AttachmentError>().toExtend<Error>();
  expectTypeOf<AttachmentError['code']>().toEqualTypeOf<AttachmentErrorCode>();
  expectTypeOf<AttachmentErrorCode>().toEqualTypeOf<'attachment.base64'>();
});
