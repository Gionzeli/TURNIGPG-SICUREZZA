# TURNI GPG — ramo di sviluppo

Questa directory contiene un prototipo Next.js + API Express + PostgreSQL. Richiede un computer, Node.js, Docker e un server API.

**Non è la PWA finale e non è utilizzabile dal solo telefono senza computer. Non pubblicare questa applicazione su GitHub Pages come se fosse statica.** La PWA attualmente pubblicata e il ramo `main` restano separati e invariati.

## Stato privacy e lettura

- I PDF caricati sull'API vengono conservati sul computer/server che esegue il backend, non sul telefono.
- La demo locale separata usa IndexedDB e PDF.js nel browser per leggere il solo testo selezionabile.
- Non è attivo alcun provider AI cloud né un modello AI locale.
- Non è attivo un motore OCR: PDF scansionati e fotografie non sono supportati.
- I dati proposti dai parser restano da verificare; i calcoli devono usare soltanto dati confermati.

## Requisito per il prodotto finale

La versione destinata all'utente deve essere una PWA statica installabile da Android e iPhone/iPad, senza PC, server domestico, database remoto o archivio cloud. I PDF originali e i dati confermati devono restare sul dispositivo. L'AI dovrà funzionare localmente e senza costi API; finché runtime, modello, OCR e compatibilità mobile non sono verificati, non dichiarare la lettura automatica completa.

## Documentazione

- `docs/architettura-pwa-locale-android-ios.md`: vincoli e criteri per la PWA solo-dispositivo.
- `docs/ADR-local-ai-mobile-no-cloud.md`: valutazione dei runtime AI locali e dello stato OCR.
- `apps/api/README.md`: limiti del prototipo API/server.
- `apps/web/README.md`: limiti del prototipo Next.js.

La PR resta in bozza. Nessun merge o rilascio sulla PWA live senza autorizzazione esplicita.
