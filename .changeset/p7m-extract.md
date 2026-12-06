---
"fattura-elettronica-ts": minor
---

Nuovo ingresso `fattura-elettronica-ts/p7m` per le fatture firmate. `extractP7m` estrae l'XML da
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
