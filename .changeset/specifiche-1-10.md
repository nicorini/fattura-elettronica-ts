---
'fattura-elettronica-ts': minor
---

La libreria segue le specifiche in vigore dall'11 gennaio 2027: schema XSD FatturaPA 1.2.4,
Specifiche tecniche del formato 1.5, Elenco controlli del SdI 2.1, Specifiche tecniche del SdI
1.8.5 e Allegato A 1.10. Il tipo `RegimeFiscale` e `validate` accettano il nuovo codice `RF21`,
«Regime forfetario di cui all'art. 86 del Decreto Legislativo n. 117 del 3 luglio 2017»: il SdI lo
accetta solo nelle fatture che riceve dall'11 gennaio 2027. In `codeLists` cambiano le descrizioni
di 33 codici di `RegimeFiscale`, `Natura` e `TipoDocumento` e quella di `Art73`, che ora citano le
norme nuove, soprattutto il D.Lgs. 10/2026 (Testo unico IVA) al posto del DPR 633/72. Il `source` dei problemi cita le nuove
versioni, con le pagine dell'Allegato A spostate di tre e quelle di `sdi.00301` e `sdi.00302` a p.
8 dell'Elenco controlli. Nessun controllo cambia: l'Elenco controlli 2.1 non ne aggiunge né ne
modifica.
