# Interfaccia web

La pagina iniziale contiene un modulo di caricamento PDF per prove locali. Il browser invia il file alla route Next.js `/api/documents`; questa route inoltra la richiesta al backend usando `API_TOKEN` esclusivamente lato server. Il token non viene esposto al client.

Configurare `.env.local` in `apps/web` usando `.env.example` come riferimento. Configurare anche il backend con lo stesso token. Avviare API e web in due terminali dalla directory `next`:

- `npm run dev:api`
- `npm run dev:web`

L'interfaccia richiede nome dipendente, azienda e periodo per cedolini/turni. Il risultato mostra solo l'esito di acquisizione e i conteggi dei candidati; non è ancora una schermata di revisione completa.

**Sicurezza:** questa pagina è un prototipo di sviluppo senza login o autorizzazioni per utente. Non pubblicarla e non caricare cedolini reali finché autenticazione, access control, protezione CSRF/rate limiting, retention e controlli privacy non saranno completati.
