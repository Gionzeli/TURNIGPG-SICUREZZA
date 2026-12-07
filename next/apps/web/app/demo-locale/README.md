# Demo locale di lettura PDF

Route: `/demo-locale`.

## Comportamento attuale

- Il PDF viene letto nella scheda del browser con PDF.js.
- Non viene inviato all'API, al database o a servizi AI.
- Limiti: 15 MB e 6 pagine.
- Estrae candidati testuali per cedolino o turni; le righe conservano pagina e testo sorgente.
- I candidati possono essere corretti e confermati manualmente.
- I candidati confermati possono essere esportati in JSON sul dispositivo.
- Le righe ambigue non vengono confermate dal comando di conferma collettiva.
- Le scansioni senza testo selezionabile richiedono ancora un motore OCR; questa demo non lo esegue.

## Verifiche

Dalla cartella `next`:

```sh
npm run test --workspace @turni/web
npm run build:web
```

Questa demo è una prova tecnica, non un cedolino certificato e non esegue ancora il confronto retributivo.
