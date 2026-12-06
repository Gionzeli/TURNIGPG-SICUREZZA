# Interfaccia web

La pagina iniziale contiene un modulo di caricamento PDF e una schermata di verifica delle prove. Il browser invia il file alla route Next.js `/api/documents`; questa route inoltra la richiesta al backend usando `API_TOKEN` esclusivamente lato server. Il token non viene esposto al client.

Configurare `.env.local` in `apps/web` usando `.env.example` come riferimento. Configurare anche il backend con lo stesso token. Avviare API e web in due terminali dalla directory `next`:

- `npm run dev:api`
- `npm run dev:web`

**Gate di sicurezza attuale:** le route web di caricamento, lettura e revisione sono disabilitate per impostazione predefinita. Per prove sintetiche esclusivamente in ambiente locale impostare `ALLOW_UNAUTHENTICATED_LOCAL_ACCESS=true` nel file `.env.local`. Il gate rifiuta sempre le richieste quando `NODE_ENV=production`, anche se `API_BASE_URL` e `API_TOKEN` sono presenti. Non esporre il server di sviluppo alla rete e non caricare cedolini reali.

Il gate locale non è autenticazione. Prima di qualsiasi uso reale o deploy occorrono login, autorizzazioni per documento/utente, protezione CSRF e rate limiting, retention/cancellazione, backup e verifica privacy.
