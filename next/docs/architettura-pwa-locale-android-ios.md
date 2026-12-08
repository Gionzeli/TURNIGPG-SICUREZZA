# Architettura richiesta: PWA locale Android e iOS

Stato: decisione di prodotto da implementare. Questo documento non dichiara completata la compatibilità mobile.

## Vincoli non negoziabili

- Nessun computer dell'utente, server domestico, Docker o installazione tecnica.
- Un'unica PWA statica, pubblicata via HTTPS, utilizzabile su Android e iPhone/iPad.
- I PDF originali e i dati estratti restano sul dispositivo. Nessun upload automatico e nessun archivio documentale cloud.
- AI online disattivata per impostazione predefinita. Un'eventuale funzione AI richiede consenso esplicito per ogni operazione, invia soltanto testo estratto e minimizzato e non invia mai il PDF originale. Non promettere anonimizzazione completa.
- Nessuna chiave segreta/API provider incorporata nel JavaScript pubblico.
- L'estrazione propone candidati con pagina e testo sorgente; l'utente li verifica. I calcoli e le riconciliazioni sono deterministici.
- La PWA legacy su main non va modificata fino ad autorizzazione esplicita al rilascio.

## Architettura

1. Frontend statico installabile: HTML/CSS/JavaScript e service worker, senza runtime Next.js/Express/PostgreSQL obbligatorio per le funzioni locali.
2. Archivio locale: IndexedDB per PDF originali, metadati e dati confermati; OPFS solo come ottimizzazione quando disponibile. Usare transazioni, versionamento schema, gestione quota e messaggi chiari in caso di storage pieno/non disponibile.
3. PDF: PDF.js nel browser, con limiti adattivi per dimensione e pagine; liberare canvas, worker e risorse dopo ogni pagina.
4. OCR: motore browser locale con caricamento controllato dei modelli; verificare compatibilità worker/WASM e memoria su dispositivi reali. Se OCR non è disponibile, non perdere il PDF e consentire correzione manuale.
5. Confronti: librerie condivise senza dipendenza da API remota; calcolare minuti e importi soltanto da dati confermati e da regole versionate.
6. Esportazione/backup: esportazione manuale cifrabile dei dati e dei documenti, con ripristino verificato. Non promettere backup automatico cross-device: i documenti locali non si sincronizzano tra dispositivi.

## Compatibilità browser

- Android: Chrome e browser Chromium compatibili; installazione dalla funzione Aggiungi a schermata Home.
- iPhone/iPad: Safari; installazione tramite Condividi > Aggiungi alla schermata Home.
- Non presumere che OPFS, quote, persistenza, background worker o OCR abbiano identico comportamento su iOS e Android. IndexedDB è il percorso di base; rilevare le funzionalità e degradare in modo sicuro.
- Mostrare un avviso prima dell'uso: cancellazione dati del sito, disinstallazione, pulizia browser o guasto/perdita del dispositivo possono eliminare l'archivio. Offrire esportazione locale di backup e ripristino.
- Nessuna promessa di funzionamento offline al primo avvio: l'app e gli asset OCR devono essere scaricati prima; dopo il primo caricamento verificare esplicitamente quali funzioni sono disponibili offline.

## Fasi e criteri di accettazione

### Fase A — fondazione locale
- Rimuovere dalla via critica ogni dipendenza da account, API, database e PC.
- Archivio IndexedDB CRUD con migrazione, quota, error handling e test.
- Importazione PDF locale, riapertura, esportazione e cancellazione.
- Verificare che nessuna richiesta di rete contenga PDF o testo documentale.

### Fase B — lettura e OCR
- PDF.js e OCR locale su più pagine con gestione memoria.
- Test con campioni Securpol e G4, compreso statino presenze Securpol.
- Ogni candidato mostra pagina, estratto e stato da confermare; nessuna conferma automatica.

### Fase C — verificatore
- Confronto turni/cedolino e saldi solo con campi confermati.
- Gestire unità HH,MMhm dello statino separatamente dalle ore decimali del cedolino.
- Segnalare dati mancanti/ambigui senza inventare ore, causali o maggiorazioni.

### Fase D — dispositivi reali e rilascio
- Prove end-to-end su almeno un Android reale e un iPhone reale, incluse installazione, upload PDF, OCR, riapertura archivio, eliminazione, esportazione e modalità offline.
- Prove con memoria limitata, PDF di più pagine, storage pieno e interruzione durante OCR.
- Solo dopo esito positivo e autorizzazione dell'utente, pubblicare la nuova PWA.

## Stato attuale noto

La demo locale esistente usa IndexedDB per archiviare PDF nel browser e PDF.js/Tesseract.js per una lettura iniziale limitata (15 MB, massimo 6 pagine). È una demo, non la PWA completa. La nuova architettura nella PR include inoltre API e PostgreSQL sul PC: tale percorso non soddisfa il requisito senza computer e non deve essere presentato come pronto. La compatibilità iOS non è ancora stata verificata su dispositivo reale.
