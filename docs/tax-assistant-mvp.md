# Assistente dichiarazione dei redditi — MVP

## Obiettivo
Integrare in TURNIGPG-SICUREZZA una guida pratica alla compilazione della dichiarazione precompilata dell'Agenzia delle Entrate. Non creare un software fiscale alternativo e non duplicare il modello 730/Redditi.

## Stato implementazione attuale

La prima integrazione nel branch è un prototipo di orientamento: scelta informativa SPID/CIE/CNS, collegamento al portale ufficiale, cinque controlli generali, quattro risposte per controllo e salvataggio locale del solo avanzamento. Non è ancora l'MVP completo descritto come obiettivo. Restano da implementare la scelta dell'annualità, la raccolta guidata delle diverse fonti di reddito e dei rapporti ripetibili, l'archivio documentale fiscale separato, l'importazione/lettura locale con anteprima, gli stati dei documenti e i controlli annuali su spese, crediti e pagamenti.

## Funzioni della prima versione
1. Schermata introduttiva che spiega che la dichiarazione ufficiale è gestita dall'Agenzia delle Entrate.
2. Scelta della modalità di accesso posseduta: SPID, CIE o CNS.
3. Apertura del portale ufficiale dell'Agenzia delle Entrate, dove l'utente effettua personalmente l'autenticazione.
4. Guida contestuale, con linguaggio semplice, per controllare i dati precompilati: redditi, familiari, spese, detrazioni, crediti e pagamenti.
5. Domande brevi per aiutare l'utente a capire se manca qualcosa e indicare quali documenti consultare.
6. Checklist essenziale: da controllare, verificato, da integrare, non pertinente.
7. Rinvio al portale ufficiale per ogni modifica, conferma e invio della dichiarazione.

## Regole inderogabili
- SPID, CIE e CNS sono modalità di autenticazione: credenziali, PIN, OTP e sessioni non devono mai transitare o essere salvati nell'app.
- Nessun accesso autonomo al Cassetto fiscale e nessuna promessa di importazione automatica dei dati.
- L'utente opera personalmente nel portale ufficiale; l'app lo accompagna e spiega i passaggi.
- Non presumere che i dati precompilati siano completi o corretti.
- Non inventare importi, documenti o requisiti fiscali.
- Nessun Gemini, servizio AI esterno o invio di documenti a servizi terzi.
- Non modificare archivi, turni, cedolini o funzioni esistenti dell'app.
- Non inviare la dichiarazione dall'app.

## Interfaccia minima
Una pagina semplice con: breve spiegazione, scelta SPID/CIE/CNS, pulsante per aprire il servizio ufficiale, guida passo-passo e checklist dei controlli.

## Fuori ambito della prima versione
- Ricostruire il calcolo delle imposte o creare un modello fiscale parallelo.
- Sostituire il portale dell'Agenzia delle Entrate.
- Automatizzare login, navigazione autenticata, modifica o invio.
- Costruire un archivio fiscale complesso prima di aver verificato la necessità.
- Coprire in anticipo tutte le casistiche eccezionali: si aggiungeranno solo se richieste dai passaggi reali della guida.

## Criterio di completamento
L'utente riesce ad aprire la precompilata con la propria modalità di accesso, capire cosa controllare, seguire una checklist chiara e tornare al portale per completare personalmente la dichiarazione.

## Estensione Fase A — mappa multi-fonte

Il branch di sviluppo contiene ora un primo percorso per dichiarare le fonti di reddito: otto categorie non preselezionate, più fonti ripetibili per categoria, più categorie contemporanee e stati distinti per "non so", "verifico dopo" e "non mi riguarda". La mappa viene conservata nell'IndexedDB fiscale dedicato, distinto dagli archivi turni e cedolini. Non vengono ancora raccolti documenti o importi e non vengono eseguiti calcoli fiscali.

Questa estensione è ancora in sviluppo sul branch dedicato: non è stata integrata in `main` né distribuita nell'app pubblicata.

## Incremento Fase B — annualità e fascicoli

Il fascicolo fiscale locale è ora separato per anno d'imposta. L'utente sceglie esplicitamente l'annualità; il sistema apre o crea un solo fascicolo per anno, e mantiene una mappa delle entrate distinta per ciascun fascicolo. La dichiarazione viene indicata come riferita all'anno successivo (ad esempio redditi 2026 / dichiarazione 2027).

I dati della precedente mappa che non avevano un anno associato vengono conservati separatamente e non migrati automaticamente. Le regole fiscali restano disattivate finché non vengono verificate su fonti ufficiali per la specifica annualità. Questa parte non importa ancora documenti.


### Fase B — archivio documenti (incremento locale)

L'archivio conserva PDF e immagini originali nel database fiscale locale, separato dagli archivi di turni e cedolini. Ogni file viene assegnato al fascicolo annuale aperto, classificato manualmente e, se opportuno, collegato a una fonte di reddito. Duplicati identici vengono segnalati; rettifiche e sostituzioni creano versioni collegate senza cancellare l'originale. Nessuna lettura automatica o trasmissione esterna in questa fase.


## Fase C — lettura locale e revisione assistita (incremento successivo)

- Lettura su richiesta di PDF con testo incorporato tramite PDF.js; pagine scansionate e immagini tramite OCR italiano Tesseract eseguito nel browser.
- Il documento viene elaborato da Blob/ArrayBuffer/canvas locali: non viene inviato a servizi OCR o AI remoti. Al primo utilizzo il browser può scaricare dal CDN i moduli PDF.js/Tesseract e i dati linguistici italiani; questo requisito di rete è dichiarato nella UI.
- Massimo 40 pagine per singola lettura per limitare memoria e tempi; eventuali pagine non lette vengono segnalate.
- Anteprima del testo estratto e dei campi candidati, con riga di evidenza, pagina e confidenza OCR indicativa.
- Ogni campo nasce `pending` (da verificare). L'utente può confermarlo, correggerlo o ignorarlo. Nessun campo viene scritto automaticamente nella mappa reddituale e nessuna imposta viene calcolata.
- Le letture e le verifiche sono conservate localmente in `taxDocumentReads`, database fiscale IndexedDB versione 4; gli originali restano immutati.
- La lettura non accede ad Agenzia Entrate, Cassetto fiscale, INPS, banche o altri account.

La Fase C non equivale ancora a una dichiarazione fiscale automatica: i campi riconosciuti sono suggerimenti documentali e richiedono sempre confronto con l'originale e conferma umana.
