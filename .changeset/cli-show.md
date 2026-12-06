---
"fattura-elettronica-ts": minor
---

Nuovo comando `show` della CLI: stampa il contenuto di una fattura `.xml` o firmata `.p7m` (anche da stdin con `-`) come JSON indentato, con i campi del modello di `parse`. Non la valida. Esce con `0`, o `2` se il file non si legge (manca, non è una FatturaPA, `.p7m` rotto); una busta `.p7m` letta in modo tollerante si segnala su stderr.

```sh
npx fattura-elettronica-ts show IT01234567890_00001.xml.p7m
```
