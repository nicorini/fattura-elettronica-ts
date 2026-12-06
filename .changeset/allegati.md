---
"fattura-elettronica-ts": minor
---

Allegati senza base64 a mano. `extractAttachment(allegato)` restituisce i byte di un allegato
(`Allegati`) decodificando `Attachment`, con spazi e a capo ignorati; non decomprime, quindi con
`AlgoritmoCompressione` i byte sono quelli compressi. `createAttachment({ NomeAttachment,
FormatoAttachment, bytes })` crea l'`Allegati` dai byte di un file, con il base64 su una riga.

Se `Attachment` non è base64 valido, `extractAttachment` lancia `AttachmentError` con il codice
`attachment.base64` (tipo `AttachmentErrorCode`).

`validate` su un XML (testo o byte) più grande di 5.000.000 byte dà l'avviso `sdi.00003.warn`: il
SdI scarta i file oltre i 5 MB. Le fonti non dicono se 5 MB sono 5.000.000 o 5.242.880 byte, e
l'avviso usa la soglia più bassa. Sull'oggetto non c'è: la dimensione del file non si conosce.
Nuovi codici `sdi.00003.warn` e `attachment.base64`.
