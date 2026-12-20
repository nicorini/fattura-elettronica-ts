# Schema FatturaPA 1.2.4

Copie esatte dei file ufficiali, scaricate il 2026-12-06. Non vanno modificate: un aggiornamento
dell'Agenzia delle Entrate si aggiunge come nuova cartella.

| File                       | Origine                                                                                 | SHA-256                                                            |
| -------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `Schema_VFPR12_v1.2.4.xsd` | <https://www.fatturapa.gov.it/export/documenti/fatturapa/v1.5/Schema_VFPR12_v1.2.4.xsd> | `0b238434b0ad24c4cfc543afd6d1adcabc5978cdeab0b4235b0bc72f748e7b31` |
| `xmldsig-core-schema.xsd`  | <https://www.w3.org/TR/2002/REC-xmldsig-core-20020212/xmldsig-core-schema.xsd>          | `35cf8197da812c85e40d57891b35c94187569ed474a2dac813ce5090dafcd35c` |

- Lo schema vale per le fatture verso privati (`FPR12`) e verso la PA (`FPA12`):
  `Schema_VFPA12_v1.2.4.xsd`, pubblicato nella stessa pagina, è identico byte per byte.
- Pagina ufficiale: <https://www.fatturapa.gov.it/it/norme-e-regole/documentazione-fattura-elettronica/formato-fatturapa/>
  ("Documentazione valida dal 11 gennaio 2027").
- Rispetto alla 1.2.3 aggiunge il regime fiscale `RF21`; il resto sono testi delle annotazioni,
  con i riferimenti al D.Lgs. 10/2026 (Testo unico IVA).
- `xmldsig-core-schema.xsd` definisce la firma `ds:Signature` che lo schema importa; è distribuito
  con la W3C Software License, riportata nel file.
