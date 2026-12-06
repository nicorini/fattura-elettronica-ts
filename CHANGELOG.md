# fattura-elettronica-ts

## 0.5.0

### Modifiche minor

- 393d794: Allegati senza base64 a mano. `extractAttachment(allegato)` restituisce i byte di un allegato
  (`Allegati`) decodificando `Attachment`, con spazi e a capo ignorati; non decomprime, quindi con
  `AlgoritmoCompressione` i byte sono quelli compressi. `createAttachment({ NomeAttachment,
  FormatoAttachment, bytes })` crea l'`Allegati` dai byte di un file, con il base64 su una riga.
  
  Se `Attachment` non è base64 valido, `extractAttachment` lancia `AttachmentError` con il codice
  `attachment.base64` (tipo `AttachmentErrorCode`).
  
  `validate` su un XML (testo o byte) più grande di 5.000.000 byte dà l'avviso `sdi.00003.warn`: il
  SdI scarta i file oltre i 5 MB. Le fonti non dicono se 5 MB sono 5.000.000 o 5.242.880 byte, e
  l'avviso usa la soglia più bassa. Sull'oggetto non c'è: la dimensione del file non si conosce.
  Nuovi codici `sdi.00003.warn` e `attachment.base64`.
- 393d794: Nuovo comando da terminale `fattura-elettronica-ts`, per controllare e leggere le fatture senza
  scrivere codice: `npx fattura-elettronica-ts validate fattura.xml`. Serve Node ≥ 22. Ogni comando
  legge file `.xml` e firmati `.p7m` (il `.p7m` si riconosce dal contenuto, non dall'estensione), e
  con `-` legge da stdin. `--help` spiega i comandi, `--version` stampa la versione. Il codice di
  uscita è `0` se non ci sono errori (anche con avvisi), `1` se c'è almeno un errore di validazione,
  `2` se un file non si può controllare (manca, non è una FatturaPA, `.p7m` rotto) o gli argomenti
  sono sbagliati; con più file vince il peggiore.
  
  - `validate <file…>` controlla uno o più file, come la funzione `validate`, e stampa i problemi
    con il codice del SdI. Un file illeggibile si segnala e si va avanti con gli altri. `--json`
    stampa un array con un elemento per file: `{ file, valid, lenient?, problems }`, oppure
    `{ file, error: { code, message } }` per un file illeggibile (`file.read`, `p7m.*`, `xml.*`).
    `--today AAAA-MM-GG` è la data di riferimento del controllo 00403, come l'opzione `today`.
    `--sdi-name` controlla anche il nome del file come il SdI (errore `sdi.00001`), come l'opzione
    `fileName`; con stdin si ignora. Su un `.p7m` l'avviso `sdi.00003.warn` (oltre 5.000.000 byte)
    misura il file firmato, che è quello che si invia al SdI, non l'XML che contiene, e compare una
    volta sola. Colori solo sul terminale, mai con `NO_COLOR`.
  - `show <file>` stampa il contenuto di una fattura come JSON indentato, con i campi del modello
    di `parse`. Non la valida.
  - `extract <file…> [--dir <cartella>] [--force]` salva l'XML di un `.p7m` (il nome del file senza
    `.p7m`, con `.xml` in fondo se manca) e gli allegati di tutti i body, compressi come sono. Ogni
    fattura va nella sua sottocartella di `--dir`, con il nome del file senza `.p7m` e `.xml`
    (`fattura` da stdin, `-2` sui doppioni), così gli allegati con lo stesso nome di fatture diverse
    non si scontrano. I nomi degli allegati tengono solo il nome finale, senza cartelle né caratteri
    non validi e al più 200 byte, quindi non scrivono mai fuori dalla cartella; un nome vuoto diventa
    `allegato-N`, un doppione `nome-2.pdf`. Un file esistente non si sovrascrive: senza `--force`, di
    quella fattura non si scrive nulla e l'uscita è `2`, ma le altre si estraggono; il file
    d'ingresso non si sovrascrive mai.
- 393d794: Nome file SdI. `sdiFileName` compone il nome del file da inviare al SdI,
  `<paese><identificativo>_<progressivo>.xml` (o `.xml.p7m` con `signed: true`), per esempio
  `sdiFileName({ ...IdTrasmittente, progressivo: '00001' })` dà `IT01234567890_00001.xml`. Il
  progressivo lo sceglie e lo conserva il gestionale: la libreria non lo conta e non sa se un nome è
  già stato inviato. Se i dati non danno un nome valido, lancia `SdiFileNameError` con il codice
  `fileName.invalid` (tipo `SdiFileNameErrorCode`).
  
  Nuova opzione `fileName` di `validate` e `build`: controlla il nome del file come fa il SdI. Un nome
  che il SdI scarta è l'errore `sdi.00001` (quindi `build` non scrive la fattura); un nome valido solo
  ignorando le maiuscole, come `.XML`, è l'avviso `sdi.00001.warn`, perché le Specifiche non dicono
  se il SdI lo accetta. Senza l'opzione il nome non si controlla. Nuovi codici `sdi.00001`,
  `sdi.00001.warn` e `fileName.invalid`.

### Modifiche patch

- 393d794: `validate` e `build` controllano anche un allegato di qualche MB. Prima il controllo del base64 di
  `Attachment` poteva interrompersi su un allegato grande, e la fattura risultava non valida con
  l'errore `internal.rule`, che impediva a `build` di scriverla.

## 0.4.0

### Modifiche minor

- 41f3be9: Nuovo ingresso `fattura-elettronica-ts/p7m` per le fatture firmate. `extractP7m` estrae l'XML da
  una busta `.p7m` (CAdES o PKCS#7, codificata in DER o in BER) e lo restituisce come byte, identici
  a quelli firmati, da passare a `parse`: `const { xml } = extractP7m(file); parse(xml)`. Non
  verifica la firma e non legge il firmatario. I byte che seguono la busta, come un a capo aggiunto
  da un client di posta, si ignorano.
  
  Il file si passa com'è arrivato, come byte o come stringa: anche in base64 (su una riga o a capo
  con LF o CRLF, codificato fino a 3 volte) o in PEM, con o senza testo intorno. Le buste annidate,
  una firma aggiunta sopra l'altra, si aprono tutte, fino a 5.
  
  Un file malformato ma leggibile, come quelli che alcuni software di firma producono, dà comunque
  l'XML, con `lenient: true` nel risultato: la chiusura finale della busta rovinata o mancante, o
  l'ultimo pezzo del contenuto che dichiara una lunghezza fino alla fine del file (il caso dei file
  Enel). In questo caso l'XML si taglia dopo il tag di chiusura della radice. Un file valido dà
  `lenient: false`. Un file manomesso, o costruito per bloccare il programma con annidamenti
  profondi o lunghezze enormi, dà subito l'errore `p7m.malformed`.
  
  Se non riesce, `extractP7m` lancia `P7mError`, con il codice `p7m.malformed` (il file non è una
  busta firmata, ad esempio un XML passato per sbaglio, la sua struttura è rovinata, il base64 o il
  PEM non sono validi, o supera i limiti) oppure `p7m.detached` (firma staccata: la busta contiene la
  firma ma non l'XML). Nuovi codici `p7m.malformed` e `p7m.detached`, nel tipo `P7mErrorCode`.

## 0.3.0

### Modifiche minor

- 3ccda0b: `createInvoice` calcola anche il contributo della cassa previdenziale: per ogni
  `DatiCassaPrevidenziale` senza `ImportoContributoCassa` lo calcola come `ImponibileCassa` ×
  `AlCassa` / 100, arrotondato al centesimo, e lo somma al riepilogo della sua `AliquotaIVA` e
  `Natura`, e quindi al totale. Vale per ogni cassa, anche più casse nella stessa fattura, e per la
  rivalsa INPS della gestione separata, indicata come cassa `TC22`. `ImportoContributoCassa` diventa
  facoltativo in `CreateInvoiceInput`; se lo scrivi tu, resta il tuo.
  
  La base del contributo la indichi tu: se un blocco non ha né `ImponibileCassa` né
  `ImportoContributoCassa`, `createInvoice` lancia `CreateInvoiceError`. Nuovo codice
  `create.imponibileCassa`.
- 3ccda0b: `createInvoice` calcola anche l'importo da pagare: se il corpo ha un solo `DettaglioPagamento`
  senza `ImportoPagamento`, lo calcola come `ImportoTotaleDocumento` meno ogni `ImportoRitenuta` e
  meno l'`Imposta` dei riepiloghi con `EsigibilitaIVA` `S` (split payment: l'IVA resta in fattura e
  nel totale, ma il cliente la versa all'Erario). `ImportoPagamento` diventa facoltativo in
  `CreateInvoiceInput`; se lo scrivi tu, resta il tuo. `createInvoice` non aggiunge mai
  `DatiPagamento`: se non lo metti, la fattura non lo ha.
  
  Con più `DettaglioPagamento` (pagamento a rate, o più blocchi `DatiPagamento`) la divisione la
  decidi tu: se ne manca uno, `createInvoice` lancia `CreateInvoiceError`. Nuovo codice
  `create.importoPagamento`, che segnala anche l'unica rata che non si può calcolare perché un
  `DatiRiepilogo` in split payment scritto da te non ha l'`Imposta` e la libreria non può
  completarlo.
- 3ccda0b: `createInvoice` calcola anche la ritenuta d'acconto: con un solo `DatiRitenuta` di tipo RT01 o
  RT02 senza `ImportoRitenuta`, lo calcola come `AliquotaRitenuta` / 100 × la somma dei
  `PrezzoTotale` delle righe con `Ritenuta` `SI` e degli `ImportoContributoCassa` delle casse con
  `Ritenuta` `SI`, arrotondato al centesimo. Quali righe e casse sono soggette lo dici tu con il
  flag: per un professionista di solito i compensi e la rivalsa INPS (`TC22`), non il contributo
  della cassa professionale né le spese anticipate (N1). La ritenuta non cambia i riepiloghi né
  `ImportoTotaleDocumento`. `ImportoRitenuta` diventa facoltativo in `CreateInvoiceInput`; se lo
  scrivi tu, resta il tuo, come serve per la base ridotta degli agenti.
  
  Le ritenute RT03–RT06 e quelle di una fattura con più `DatiRitenuta` non si calcolano: se manca
  l'importo, `createInvoice` lancia `CreateInvoiceError`. Nuovo codice `create.importoRitenuta`.
- 3ccda0b: Nuova funzione `createInvoice`: riceve la fattura con le sole righe e restituisce l'oggetto
  completo, da passare a `build`. Calcola, quando mancano, il `PrezzoTotale` di ogni riga (sconti e
  maggiorazioni a cascata, arrotondato al centesimo una volta sola), un `DatiRiepilogo` per ogni
  aliquota e natura con `ImponibileImporto` e `Imposta`, e `ImportoTotaleDocumento`. L'ingresso,
  tipo `CreateInvoiceInput`, è lo stesso modello di `build` con gli stessi nomi: gli importi, le
  aliquote e le quantità possono essere anche `number`, e i campi che la libreria calcola sono
  facoltativi. Ogni campo che scrivi resta identico; un `DatiRiepilogo` con la sola aliquota (o
  natura) e `EsigibilitaIVA` o `RiferimentoNormativo` viene completato con gli importi. Un
  `DatiRiepilogo` creato dalla libreria scrive l'aliquota come lo schema, con due decimali (`22.00`),
  anche se la riga ha `22`.
  
  Se l'ingresso non permette i conti, `createInvoice` lancia `CreateInvoiceError`, con tutti i
  problemi in `problems` (`code`, `path`, `message`). Nuovi codici, nel tipo `CreateInvoiceErrorCode`
  e in `ProblemCode`: `create.number`, `create.scontoAmbiguo`, `create.importoTotaleDocumento`.
  Quest'ultimo segnala un totale che `createInvoice` non calcola: con uno `ScontoMaggiorazione` del
  documento, o con un `DatiRiepilogo` scritto da te senza importi che la libreria non può completare
  (ripete aliquota e natura di un riepilogo precedente, o nessuna riga né cassa le ha).
- 3ccda0b: `validate` avvisa quando una fattura sembra dovere il bollo e non lo dichiara. Nuovo codice
  `warn.bollo`: manca `BolloVirtuale` `SI` e la somma dei `PrezzoTotale` delle righe con natura
  N2.1, N2.2, N3.5, N3.6 o N4, tolte quelle con `AltriDatiGestionali/TipoDato` NB1, NB2 o NB3, supera
  77,47 € (77,47 esatti non avvisano). È il criterio con cui l'Agenzia delle Entrate integra il bollo
  d'ufficio e ne chiede il pagamento: non avvisa con `TipoDocumento` TD16–TD19 e TD28, con
  `RegimeFiscale` da RF05 a RF11 o con `CodiceDestinatario` `XXXXXXX`, e non guarda le righe N1 e
  N3.4, che per legge possono dovere il bollo anche se l'Agenzia non le segnala. In un lotto ogni
  fattura si giudica da sola.
- 3ccda0b: `validate` avvisa quando un importo che `createInvoice` saprebbe calcolare non torna con i conti,
  per chi scrive la fattura a mano o legge quelle ricevute. Sono avvisi: `build` scrive comunque la
  fattura, e ognuno ha `expected` (il valore calcolato), `actual` (quello in fattura) e `source`
  (la fonte della formula).
  
  - Nuovo codice `warn.importoContributoCassa`: `ImportoContributoCassa` diverso da
    `ImponibileCassa` × `AlCassa` / 100, arrotondato al centesimo; solo se c'è `ImponibileCassa`.
  - Nuovo codice `warn.importoRitenuta`: con un solo `DatiRitenuta` RT01 o RT02, `ImportoRitenuta`
    maggiore di `AliquotaRitenuta` % delle righe e delle casse con `Ritenuta` `SI`. Una ritenuta
    minore non avvisa: è il caso legittimo della base ridotta degli agenti.
  - Nuovo codice `warn.importoTotaleDocumento`: `ImportoTotaleDocumento` diverso dalla somma di
    imponibili e imposte dei riepiloghi più l'`Arrotondamento`; non si controlla se il documento ha
    uno `ScontoMaggiorazione`.
  - Nuovo codice `warn.importoPagamento`: con un solo `DettaglioPagamento`, `ImportoPagamento`
    diverso dal totale meno ogni `ImportoRitenuta` e meno l'IVA in split payment (`EsigibilitaIVA`
    `S`).

## 0.2.1

### Modifiche patch

- 1bceabe: `validate` non dà più l'errore `sdi.00423` su un `PrezzoTotale` che si discosta di poco più di un
  centesimo dal valore calcolato: il SdI reale ha accettato una riga con uno scarto di 0,012 €
  (FatturaElettronica.NET#394). La tolleranza di 0,01 € ora si confronta con la differenza
  arrotondata al centesimo: l'errore arriva da 0,015 €, e tra 0,01 € e 0,015 € c'è l'avviso
  `sdi.00423.warn`, che suggerisce il valore arrotondato.

## 0.2.0

### Modifiche minor

- 472cc3e: `codeLists` ha ora la descrizione di tutti i codici. I due elenchi che nello schema XSD ne erano
  privi la prendono da altri documenti ufficiali, con il testo integrale:
  
  - `CausalePagamento`: dalle istruzioni della Certificazione Unica 2026 (aggiornamento del
    24/02/2026). `X` e `Y`, tolti dalla CU dal 2025, hanno il testo della CU 2024. `Z` ha il testo di
    `ZO`, il codice che rappresentava. Nella descrizione di `W` manca l'anno («nel 2025»), che cambia
    a ogni edizione.
  - `BolloVirtuale`: `SI` ha il testo della Rappresentazione tabellare della fattura ordinaria.
  
  Una nuova edizione della CU che cambia un testo arriverà come versione `minor`, e il changelog dirà
  di quale edizione si tratta.

### Modifiche patch

- 755bbbf: `validate` non giudica più con i controlli del SdI una `Natura` che lo schema XSD rifiuta (vuota o
  con un codice sconosciuto): resta il solo errore `xsd.enumeration`. Prima, ad esempio, una `Natura`
  vuota su un riepilogo al 22% dava anche `sdi.00430`, l'avviso `sdi.00444.warn` e l'avviso
  `warn.riferimentoNormativo`.

## 0.1.0

### Modifiche minor

- 1a9d270: Prima versione pubblica: legge, scrive e controlla la fattura elettronica FatturaPA, verso privati
  (FPR12) e verso la Pubblica Amministrazione (FPA12).
  
  - `parse`: dall'XML (testo o byte) all'oggetto tipizzato, con i tipi generati dallo schema XSD
    1.2.3. Legge anche i file delle versioni 1.2, 1.2.1 e 1.2.2.
  - `build`: dall'oggetto all'XML, dopo averlo validato; lancia `BuildError` se la fattura ha errori.
  - `validate`: tutti i problemi in una volta, senza eccezioni. Ogni problema ha codice, percorso,
    messaggio in italiano, gravità e fonte: lo schema XSD completo e i controlli del SdI fattibili
    con il solo file, con il codice ufficiale (Elenco controlli 2.0).
  - `codeLists` per i menu delle interfacce e `decimal` per convertire un `number` in importo.
  - Importi come stringhe e conti in aritmetica decimale. Solo ESM, tipi inclusi; Node ≥ 22, Bun e
    Deno.
