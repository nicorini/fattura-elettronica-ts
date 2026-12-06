---
"fattura-elettronica-ts": minor
---

Nome file SdI. `sdiFileName` compone il nome del file da inviare al SdI,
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
