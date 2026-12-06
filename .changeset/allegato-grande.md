---
"fattura-elettronica-ts": patch
---

`validate` e `build` controllano anche un allegato di qualche MB. Prima il controllo del base64 di
`Attachment` poteva interrompersi su un allegato grande, e la fattura risultava non valida con
l'errore `internal.rule`, che impediva a `build` di scriverla.
