# Interfaccia web

La pagina iniziale richiede l'accesso a un account creato dall'amministratore. Il browser riceve un cookie di sessione HttpOnly e comunica con le route Next.js `/api/*`; queste inoltrano le richieste al backend usando il cookie, senza esporre chiavi o token di servizio al client.

Configurare `API_BASE_URL=http://localhost:4000` in `apps/web/.env.local` usando `.env.example` come riferimento. Configurare il backend con `WEB_ORIGIN=http://localhost:3000` e il database. Avviare API e web in due terminali dalla directory `next`:

- `npm run dev:api`
- `npm run dev:web`

Creare il primo account amministrativo con il comando `npm run account:create` dalla directory `next/apps/api`; il JSON con email, nome visualizzato e password viene fornito tramite stdin, non come argomento della shell. Non è prevista registrazione pubblica.

Le route di caricamento, lettura, revisione e confronto richiedono una sessione valida. Il backend controlla il proprietario di ogni documento; le operazioni di modifica richiedono anche l'origine web autorizzata. Non esporre il server di sviluppo alla rete pubblica e non usare credenziali d'esempio in un'installazione reale.
