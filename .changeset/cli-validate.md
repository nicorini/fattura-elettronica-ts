---
"fattura-elettronica-ts": minor
---

Nuovo comando da terminale `fattura-elettronica-ts`, con il comando `validate`: controlla una o più fatture `.xml` o firmate `.p7m` (il `.p7m` si riconosce dal contenuto, non dall'estensione), anche da stdin con `-`, e stampa i problemi con il codice del SdI.

```sh
npx fattura-elettronica-ts validate fatture/*.xml fatture/*.p7m
```

- Esce con `0` se non ci sono errori (anche con avvisi), `1` se c'è almeno un errore di validazione, `2` se un file non si può controllare (manca, non è una FatturaPA, `.p7m` rotto) o gli argomenti sono sbagliati. Con più file vince il peggiore; un file illeggibile si segnala e si va avanti con gli altri.
- `--json` stampa un array con un elemento per file: `{ file, valid, lenient?, problems }` con i `Problem` dell'API, oppure `{ file, error: { code, message } }` per un file illeggibile (`file.read`, `p7m.*`, `xml.*`).
- `--today AAAA-MM-GG` è la data di riferimento del controllo 00403, come l'opzione `today` di `validate`.
- Colori solo sul terminale, mai con `NO_COLOR`. `--help` e `--version` per l'aiuto e la versione.
