---
"fattura-elettronica-ts": minor
---

Nuovo comando da terminale `fattura-elettronica-ts`, per controllare e leggere le fatture senza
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
