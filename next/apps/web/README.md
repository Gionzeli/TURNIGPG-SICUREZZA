# Interfaccia web

La pagina iniziale richiede l'accesso a un account creato dall'amministratore. Il browser riceve un cookie di sessione HttpOnly e comunica con le route Next.js `/api/*`; queste inoltrano le richieste al backend usando il cookie, senza esporre chiavi o token di servizio al client.

Configurare `API_BASE_URL=http://localhost:4000` in `apps/web/.env.local` usando `.env.example` come riferimento. Configurare il backend con `WEB_ORIGIN=http://localhost:3000` e il database. Avviare API e web in due terminali dalla directory `next`:

- `npm run dev:api`
- `npm run dev:web`

Creare il primo account amministrativo con il comando `npm run account:create` dalla directory `next/apps/api`; il JSON con email, nome visualizzato e password viene fornito tramite stdin, non come argomento della shell. Non è prevista registrazione pubblica.

Le route di caricamento, lettura, revisione e confronto richiedono una sessione valida. Il backend controlla il proprietario di ogni documento; le operazioni di modifica richiedono anche l'origine web autorizzata. Non esporre il server di sviluppo alla rete pubblica e non usare credenziali d'esempio in un'installazione reale.

## Accesso da telefono sulla stessa rete Wi-Fi

Per usare l'interfaccia da un telefono mantenendo PDF e database sul PC, avviare il web con `npm run dev:web:lan` dalla directory `next` e configurare `WEB_ORIGIN=http://INDIRIZZO-PC:3000` nel file `next/.env`. Aprire dal telefono `http://INDIRIZZO-PC:3000`. L'API resta vincolata a `127.0.0.1` e PostgreSQL alla stessa macchina; non aprire le relative porte nel firewall o sul router. Consentire, se richiesto, solo il traffico web sulla rete privata.
