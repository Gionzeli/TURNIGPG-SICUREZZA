# Interfaccia web — prototipo Next.js

Questa applicazione Next.js è un prototipo di sviluppo che richiede un runtime Node.js e comunica con l'API separata. Le route `/api/*` inoltrano le richieste al backend.

**Non è la PWA statica finale e non può essere considerata pronta per GitHub Pages o per l'uso dal solo telefono senza computer.** L'avvio documentato qui sotto è riservato allo sviluppo su una macchina con Node.js e API raggiungibile.

## Avvio per sviluppatori

Configurare `API_BASE_URL=http://localhost:4000` in `apps/web/.env.local` e `WEB_ORIGIN=http://localhost:3000` nel backend. Dalla directory `next` avviare in due terminali:

- `npm run dev:api`
- `npm run dev:web`

Le pagine protette richiedono un account creato dall'amministratore. Non esporre il server di sviluppo su Internet e non usare le credenziali d'esempio in un'installazione reale.

## Direzione del prodotto

Il rilascio richiesto deve essere una PWA statica installabile da Android e iPhone/iPad, senza PC, server, database remoto o archivio cloud. I PDF originali e i dati confermati devono restare sul dispositivo. Questo prototipo Next.js non va pubblicato né integrato nella PWA corrente finché non sarà stato sostituito o separato in una build realmente statica e verificata sui dispositivi reali.
