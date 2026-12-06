---
"fattura-elettronica-ts": minor
---

`validate --sdi-name` controlla anche il nome del file come il SdI (errore `sdi.00001`, uscita `1`): passa il nome finale del percorso come `fileName`, per esempio `IT01234567890_00001.xml` o `.xml.p7m`. Con stdin (`-`) non c'è un nome da controllare: l'opzione si ignora con un avviso su stderr. Senza `--sdi-name` il nome non si controlla.

```sh
npx fattura-elettronica-ts validate --sdi-name IT01234567890_00001.xml
```
