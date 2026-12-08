# API — prototipo di sviluppo, non rilascio mobile

Questa API è un prototipo server separato dalla PWA pubblicata. Richiede un computer con Node.js, PostgreSQL e Docker; **non soddisfa il requisito di usare Turni GPG direttamente dal telefono senza computer** e non va presentata come soluzione pronta per l'utente.

## Avvio del prototipo

1. Configurare `next/.env` e `apps/web/.env.local` usando i rispettivi file `.env.example`.
2. Avviare PostgreSQL con Docker Compose e applicare schema/migrazioni.
3. Eseguire `npm install` dalla directory `next`.
4. Avviare API e web con `npm run dev:api` e `npm run dev:web`.

Queste istruzioni servono soltanto allo sviluppo e non sono una procedura che l'utente deve eseguire.

## Dove finiscono i documenti

I PDF caricati tramite questa API vengono conservati sul disco del computer/server che esegue il backend, non sul telefono. PostgreSQL conserva i metadati e i riferimenti ai file. Non è un archivio cloud, ma resta comunque un trasferimento dal telefono al server locale: **non usare questa API per il flusso solo-dispositivo richiesto**.

## Estrazione attualmente disponibile

- PDF.js estrae il testo nativo selezionabile, pagina per pagina.
- Non è presente un motore OCR attivo: scansioni e fotografie senza testo selezionabile non sono supportate.
- I candidati sono generati da parser tradizionali e regole esplicite; non è attiva alcuna AI esterna né un modello AI locale.
- I valori restano da verificare e confermare dall'utente. I calcoli e i confronti devono essere eseguiti da funzioni deterministiche sui soli dati confermati.

## Limiti

I test automatici verificano parser, API e migrazioni su dati sintetici o estratti redatti. Non certificano il funzionamento end-to-end su Android/iPhone e non rendono questa API un servizio utilizzabile senza computer.

## Direzione approvata per il prodotto

La versione destinata all'uso quotidiano deve essere una PWA statica su HTTPS, utilizzabile da Android e iPhone/iPad senza PC, senza server applicativo, senza archivio cloud e senza invio di PDF o testo documentale. PDF originali e dati confermati devono restare nel browser del dispositivo. L'AI potrà essere attivata soltanto in locale quando runtime, modello, OCR e compatibilità mobile saranno verificati. Fino ad allora, l'app deve dichiarare i limiti e non inventare dati.
