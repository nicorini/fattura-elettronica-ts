---
"fattura-elettronica-ts": minor
---

Nuovo comando `extract` della CLI: salva in una cartella l'XML di una fattura firmata `.p7m` e gli allegati di tutti i body, compressi come sono.

```sh
npx fattura-elettronica-ts extract IT01234567890_00001.xml.p7m --dir out/
```

- `--dir` sceglie la cartella (di default la corrente, creata se manca); i nomi degli allegati tengono solo il nome finale, senza cartelle né caratteri non validi, quindi non scrivono mai fuori dalla cartella. Un nome vuoto diventa `allegato-N`, un doppione `nome-2.pdf`.
- Non sovrascrive i file esistenti: senza `--force` esce con `2` prima di scrivere qualunque cosa.
