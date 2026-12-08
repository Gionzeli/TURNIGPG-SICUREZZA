# Piano rapido gratuito e privacy-first — Cloudflare

Stato: proposta tecnica da verificare prima di qualsiasi pubblicazione con dati reali.
Branch: next-architecture.

## Vincoli non negoziabili
- Nessun piano a pagamento, carta o upgrade automatico richiesto.
- AI esterna disattivata per impostazione predefinita; nessun invio di PDF o testo paga senza consenso separato e informato.
- Nessun PDF, dato paga o dato identificativo inserito in repository, log, analytics o URL pubblici.
- La vecchia PWA sulla branch main e il relativo GitHub Pages restano invariati.
- Nessun dato reale fino al superamento dei test di sicurezza e isolamento.

## Percorso di prova più breve
1. Pubblicare una build dimostrativa separata, collegata a GitHub, senza collegarla alla vecchia PWA.
2. Per la prima prova, elaborare i PDF nel browser dell'utente; non caricare il contenuto su un servizio esterno.
3. Iniziare con PDF di prova e PDF con testo selezionabile. La scansione OCR viene abilitata solo dopo una prova affidabile e ripetibile.
4. Usare il motore deterministico già presente per il confronto ore; candidati estratti sempre da confermare.
5. Solo in una fase successiva aggiungere archivio remoto cifrato lato client, con chiavi non inviate al server.

## Architettura da valutare
- Cloudflare Pages per frontend e preview; collegamento al repository GitHub.
- Cloudflare Workers per API leggere, se necessarie.
- D1 per metadati minimi, senza memorizzare PDF o testo completo del cedolino.
- R2 solo se/quando serve archivio remoto: cifratura lato client prima dell'upload; mai oggetti pubblici; accesso autorizzato e URL temporanei.
- Chiavi di cifratura generate e conservate sul dispositivo, non in variabili server e non nel repository.

## Limiti tecnici e condizioni
- L'attuale backend Express/PostgreSQL e lo storage su filesystem non sono direttamente distribuibili su Workers: serve adattamento e test, non un semplice cambio di hosting.
- Il parser PDF/OCR e le dipendenze devono essere verificate in ambiente browser/Workers; non assumere compatibilità.
- La prima demo senza archivio cloud non equivale al servizio multiutente completo: i dati restano sul dispositivo e non sono condivisi tra dispositivi.
- Non dichiarare anonimizzazione: il testo estratto può contenere dati personali anche dopo la rimozione del nome.
- Non promettere gratuità illimitata: usare solo quote free, monitorare consumi e bloccare l'operazione prima di qualsiasi upgrade o costo.

## Gate prima dei documenti reali
- Verificare che nessun contenuto PDF/testo venga trasmesso in rete nella modalità locale.
- Verificare isolamento account e autorizzazioni per ogni API.
- Verificare cifratura/decifratura e recupero chiavi prima di attivare archivio remoto.
- Verificare cancellazione da archivio primario, copie e backup secondo retention dichiarata.
- Verificare assenza di contenuti sensibili nei log.
- Eseguire prove end-to-end con campioni Securpol e G4, confrontando i risultati con valori controllati.
- Se un gate fallisce, mantenere la demo limitata a documenti sintetici.

## Obiettivo immediato
Ottenere prima una demo browser-only con file di prova e confronto ore. Non migrare tutto Express/PostgreSQL prima di aver dimostrato il flusso minimo. Non distribuire questa demo come servizio operativo finché i gate privacy e sicurezza non sono superati.
