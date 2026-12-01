# Piano di integrazione Google Calendar

Stato: analisi tecnica iniziale. Questa branch non abilita ancora la sincronizzazione e non deve essere distribuita.

## Obiettivo funzionale
- L'utente collega il proprio account Google una sola volta tramite la schermata ufficiale di consenso OAuth.
- Quando salva, modifica o elimina un turno nell'archivio locale della PWA, l'app invia la modifica al servizio di sincronizzazione.
- Il servizio crea, aggiorna o elimina l'evento Google Calendar usando un identificativo stabile legato all'ID del turno locale.
- L'evento contiene data, orari, postazione, indirizzo e promemoria a 60 e 15 minuti.
- Samsung Calendar visualizza gli eventi Google tramite la sincronizzazione dell'account Google già presente sul telefono.
- Se il telefono o l'app sono offline, le modifiche restano in una coda locale e vengono sincronizzate al successivo avvio/ritorno della connessione.
- Le credenziali Google non vengono mai salvate in localStorage, nei backup dei turni o nel codice client.

## Architettura necessaria
1. Flusso OAuth 2.0 Authorization Code lato server, con parametro state monouso, scadenza breve e controllo CSRF.
2. Backend HTTPS separato dall'archivio locale dei turni. Deve verificare l'identità dell'utente, non fidarsi di un UID o di un event ID inviato dal client.
3. Scambio del codice OAuth sul server e conservazione protetta del refresh token. Il refresh token non deve mai essere restituito alla PWA.
4. Scope minimo Google Calendar: https://www.googleapis.com/auth/calendar.events.
5. Upsert idempotente: mappatura persistente localShiftId -> googleEventId, con confronto della revisione; aggiornamento dello stesso evento e cancellazione dell'evento associato quando il turno viene eliminato.
6. Coda locale con retry e stato per ogni turno (pending, synced, error); nessuna modifica o cancellazione locale deve andare persa se il servizio non è raggiungibile.
7. Test con account di prova: primo collegamento, creazione, doppio salvataggio, modifica, cancellazione, token scaduto/revocato, offline/online e fuso Europe/Rome.

## Stato del repository e blocchi verificati
- L'archivio dei turni principali è locale (localStorage, chiave tg_online_v1); l'app non ha ancora un flusso di sincronizzazione dei turni locali verso un backend.
- firebase-client.js inizializza Firebase Auth e Firestore, ma non implementa Google Calendar.
- functions/src/index.js è dichiarato scaffold isolato; functions/package.json lo descrive come backend per test Firebase Emulator. Non è un backend di produzione pronto per conservare refresh token.
- functions/firebase.json configura emulatori e non fornisce da solo un deploy di produzione.
- firestore.rules nega l'accesso client a privateData; le istruzioni Firebase attuali dicono che turni e buste paga restano sul dispositivo. Non vanno modificate per aggirare questa protezione.
- Nel repository non è stata trovata una configurazione OAuth Google Calendar, né un client ID OAuth dedicato, né un endpoint backend già distribuito per il callback.

## Configurazione che servirà al proprietario del progetto
- Un progetto Google Cloud con Google Calendar API abilitata.
- Schermata consenso OAuth configurata (nome app, email supporto, domini autorizzati e utenti di test).
- Credenziali OAuth di tipo Web application.
- URL di callback HTTPS del backend registrato esattamente nella console Google.
- Segreti GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET configurati nel secret manager del backend; non inserirli nel repository e non inviarli in chat.
- Backend di produzione con dominio HTTPS, deploy autorizzato e policy di privacy adeguata.

## Criteri di rilascio
Non attivare il pulsante di collegamento né chiamare Google Calendar finché backend, segreti, callback OAuth, autorizzazioni e test non sono pronti. Non pubblicare, unire o distribuire da questa branch senza approvazione esplicita dell'utente.

## Limite della sincronizzazione
Le notifiche persistenti a telefono bloccato arrivano dal calendario Google/Samsung dopo che l'evento è stato creato. La PWA non deve essere aperta al momento della notifica. Per nuovi turni, la prima sincronizzazione deve però essere avvenuta con successo prima che il telefono venga messo offline.