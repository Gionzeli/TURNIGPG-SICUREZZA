# TURNI GPG — nuova architettura

Questa directory ospita la riscrittura dell'applicazione. La PWA storica, il deployment GitHub Pages e i relativi service worker restano fuori dal nuovo runtime e non vengono importati.

## Struttura prevista

- `apps/web`: frontend Next.js
- `apps/api`: backend Node.js + Express
- `packages/shared`: tipi e schemi condivisi
- `infra/`: configurazione locale e deployment
- `docs/requisiti-funzionali-paga-turni.md`: requisiti per riposi, permessi, cedolino speculare, trattenute, suggerimenti e assistenza
- `docs/`: decisioni tecniche e verifiche

## Regole di migrazione

1. Non riutilizzare service worker, cache browser, storage locale o parser della PWA come dipendenze runtime.
2. Non copiare dati estratti in precedenza se non verificati.
3. Conservare separati i documenti e le identità dei dipendenti.
4. Ogni dato estratto deve mantenere riferimento al documento e alla pagina/posizione di origine.
5. Le elaborazioni AI sono assistive; i calcoli retributivi restano deterministici.
6. Nessun documento paga viene inviato a servizi AI esterni senza consenso esplicito.
7. La vecchia PWA rimane recuperabile dalla branch `main`; questa branch è dedicata alla nuova architettura.

## Collegamento frontend/backend e avvio locale

Le route server-side Next.js inoltrano le richieste `/api/*` al backend Express usando `API_BASE_URL`; il rewrite di riserva usa `API_ORIGIN`. Entrambi sono impostati a `http://localhost:4000` nell'esempio `apps/web/.env.example`. Il backend deve consentire l'origine del browser in `WEB_ORIGIN`. La chiave AI `OPENAI_API_KEY` e il modello `OPENAI_MODEL` vanno configurati esclusivamente nell'ambiente backend, mai nelle variabili `NEXT_PUBLIC_*`.

Per lo sviluppo locale:
1. Copiare `next/.env.example` in `next/.env`. La configurazione di esempio usa una password PostgreSQL di sviluppo: prima dell'uso reale sostituire `POSTGRES_PASSWORD` e la password corrispondente in `DATABASE_URL` dentro `next/.env`. Il Compose pubblica PostgreSQL solo su `127.0.0.1`, non sulla rete locale. Non serve alcun `API_TOKEN`: l'accesso usa account e sessioni cookie HttpOnly.
2. Avviare PostgreSQL con `docker compose -f infra/docker-compose.yml up -d`.
3. Inizializzare schema e migrazioni con un solo comando:\n   ```sh\n   npm run db:init --workspace @turni/api\n   ```
4. Da `next/`, installare le dipendenze con `npm install`; avviare API e web in due terminali con `npm run dev:api` e `npm run dev:web`. L'API resta in ascolto solo su `127.0.0.1`; anche il web è limitato al PC per impostazione predefinita.
5. Verificare `http://localhost:4000/health`; l'interfaccia web è su `http://localhost:3000`.

Queste istruzioni avviano un ambiente di sviluppo locale. I PDF sono salvati sul PC che esegue l'API; se si usa il sito da un altro dispositivo, il server deve restare acceso e raggiungibile nella rete privata. Non configurano un servizio pubblico né sostituiscono un backup su secondo disco. Usare credenziali e password diverse da quelle d'esempio; non esporre PostgreSQL o lo storage privato su Internet.

### Accesso dal telefono sulla rete privata

Per aprire l'interfaccia dal telefono senza spostare i PDF su un cloud:
1. Collega PC e telefono alla stessa rete Wi-Fi privata.
2. Sul PC individua l'indirizzo IPv4 della rete locale (ad esempio con `ipconfig` su Windows).
3. In `next/.env`, imposta `WEB_ORIGIN=http://INDIRIZZO-PC:3000` (puoi mantenere anche `http://localhost:3000`, separando più origini con una virgola).
4. Avvia il web con `npm run dev:web:lan` dalla directory `next` e lascia l'API su `npm run dev:api`.
5. Dal telefono apri `http://INDIRIZZO-PC:3000`. Se il firewall chiede conferma, consenti la porta 3000 soltanto sulle reti private.

Il server web è l'unico componente esposto alla rete privata; API e PostgreSQL restano raggiungibili solo dal PC. Non configurare port forwarding sul router e non usare reti Wi-Fi pubbliche. Il PC deve rimanere acceso per accedere ai documenti; gli originali restano nel suo archivio locale.

## Provisioning account (operatore amministrativo)

Non esiste registrazione pubblica. Con database configurato e migrazioni applicate, creare un account passando il JSON a stdin, mai la password come argomento:

```sh
cd next
printf '%s' '{"email":"utente@example.it","displayName":"Operatore","password":"SostituireConUnaPasswordLunga"}' | npm run account:create
```

Per uso reale, non inserire la password direttamente nella cronologia della shell o in script/versionamento: fornire lo standard input da un canale protetto e limitare l'accesso alla macchina amministrativa. Il comando crea un account attivo, normalizza l'email, applica hash scrypt e rifiuta email duplicate. Il comando usa la configurazione `next/.env` caricata dalla directory `next`. Non è un pannello amministrativo e non sostituisce un processo di onboarding sicuro.

## Estrazione AI cloud con consenso per documento

Il form web presenta una casella non preselezionata. Solo se l'operatore la spunta, il backend invia al provider configurato il testo estratto, dopo aver sostituito le occorrenze del nome dipendente e dell'azienda inseriti con un segnaposto. Il PDF originale non viene inviato alla API AI. Senza consenso la chiamata cloud non parte. Se il provider non è configurato o risponde con errore, l'upload continua con estrazione locale e mostra un avviso.

Configurare sul server API (mai nel frontend): `OPENAI_API_KEY` e `OPENAI_MODEL` con un modello abilitato all'account e che supporti JSON mode. Il codice non contiene chiavi. Le risposte AI vengono filtrate per campo ammesso, pagina ed estratto riscontrabile nel testo della pagina; i candidati sono sempre `pending` e non alimentano calcoli automatici. L'oscuramento nominale è una minimizzazione, non garantisce anonimizzazione: il testo può contenere altri dati personali. Eseguire `npm test` in `next/apps/api`.

## Archivio privato PDF

La dashboard carica l'elenco degli ultimi 100 documenti dell'account tramite `GET /api/documents`. La query filtra sempre per proprietario e non espone documenti in cancellazione. Ogni voce apre la schermata di consultazione/verifica del documento. Dalla scheda è disponibile `GET /api/documents/:id/pdf`, che restituisce il PDF originale autenticato al solo proprietario, senza URL pubblico e con cache disabilitata. Il backend scrive una seconda copia identica in `BACKUP_STORAGE_DIR`, ne verifica l'hash SHA-256 e, se il primario manca, tenta il ripristino/download dalla copia secondaria verificandone l'hash. Il worker di cancellazione rimuove entrambe le copie. Configurare il backup su un secondo disco fisico locale controllato dall'utente, impostando `BACKUP_STORAGE_DIR` al percorso di quel disco. La directory predefinita separata sullo stesso disco protegge da alcuni errori di file, ma non da guasto o perdita del disco.

## Confronto turni/cedolino (API iniziale)

È disponibile `POST /api/documents/compare` (sessione autenticata e same-origin), con `shiftDocumentId` e `payslipDocumentId`. Rifiuta documenti di account diversi, tipo errato, dipendente/azienda/anno non coincidenti e richiede righe turno confermate. Confronta solo quantità cedolino già confermate: totale, notturne, domenicali, festive nazionali e ore lavorate nel riposo esplicitamente marcato. Se il cedolino non riporta la quantità, la categoria resta `not_found`; non si deduce. La pagina web contiene ora il pannello per confrontare gli ID dei due documenti e mostrare le discrepanze. Dopo upload, gli ID vengono precompilati; le righe devono essere confermate nella pagina di verifica.

## Verifica statino Securpol e quantità cedolino

Il primo foglio presenze Zucchetti/Securpol viene letto separatamente dal cedolino: conserva le righe giornaliere, le causali esplicite (ad esempio ferie e straordinario) e il riepilogo delle ore ordinarie/straordinarie. È disponibile un confronto dedicato che usa solo il riepilogo statino e le quantità ordinarie/straordinarie del cedolino dopo conferma manuale. Per lo statino il formato `HH,MM` con etichetta `hm` è interpretato come ore e minuti; per le quantità del cedolino Zucchetti `HH,DD` è interpretato come ore decimali (ad esempio `40,50` = 40 ore e 30 minuti). Il confronto converte entrambi in minuti prima di calcolare lo scarto.

Per gli ordini di servizio G4, le righe con giorno e abbreviazione italiana (ad esempio `16 lun`) possono essere associate alle date solo quando il PDF riporta un intervallo settimanale e il giorno della settimana coincide. Gli orari consecutivi separati da spazi vengono riconosciuti come inizio/fine turno. Un giorno senza turno non viene trasformato automaticamente in riposo: serve la dicitura esplicita, ad esempio "RIPOSO SEMPLICE".

## Stato implementazione

Disponibili in sviluppo:
- caricamento PDF fino a 15 MB tramite API server-side;
- archiviazione privata del file e SHA-256, con seconda copia verificata in `BACKUP_STORAGE_DIR` e cancellazione coordinata delle due copie;
- estrazione testo per pagina con coordinate e riordino visivo delle righe;
- OCR sulle pagine senza testo selezionabile, senza sovrascrivere testo nativo breve;
- candidati lessicali per campi paga, saldi ferie/permessi e righe turno, sempre in stato da verificare;
- lettura iniziale delle tabelle ratei Zucchetti: Securpol usa le intestazioni e l’unità stampata; il layout G4 a colonne multiple usa le coordinate PDF per associare maturato, goduto e residuo. Se il cedolino non stampa l’unità, resta esplicitamente `unknown` e non viene inventata;
- lettura iniziale del primo foglio presenze Securpol: giorni, ore ordinarie, straordinario e causali esplicite (ad esempio FE e ST), senza dedurre riposi dai giorni vuoti;
- estrazione assistita AI di saldi ferie/permessi quando il testo lo consente, con unità esplicita o stato da verificare;
- calcolo deterministico di durata turni, turni spezzati e minuti notturni 22:00-06:00, disponibile solo sulle righe turno confermate/corrette dall'operatore; distribuisce le ore dei turni notturni sui giorni civili corretti, calcolando separatamente minuti domenicali/festivi, e marca il lavoro nei riposi solo se la data è stata esplicitamente dichiarata come riposo nel dato turno; segnala sovrapposizioni anche tra turni che attraversano la mezzanotte;
- classificazione di domeniche e festività nazionali italiane (incl. Pasqua e Lunedì dell'Angelo) per data, separata dal calcolo delle maggiorazioni contrattuali;
- struttura iniziale dei profili CCNL versionati: validità temporale, livelli, coefficienti e riferimenti documentali obbligatori; rifiuta versioni sovrapposte e non seleziona un profilo fuori validità;
- pagina web per consultare le prove e confermare, correggere o scartare i candidati;
- controllo preliminare della presenza testuale di dipendente e azienda nel PDF, senza dichiarare identità certa;
- accesso web con sessione cookie HttpOnly, SameSite=Lax e scadenza; revoca della sessione corrente o di tutte le sessioni attive; nessuna registrazione pubblica;
- comando di provisioning account su stdin, con password mai accettata da argv e hash scrypt;
- registro audit minimale per caricamento documenti, revisione candidati, revoca globale sessioni e richiesta cancellazione, scritto nella stessa transazione e senza memorizzare password, valori paga o estratti documento;
- cancellazione documenti con coda persistente: il documento diventa subito inaccessibile, mentre un worker rimuove il PDF privato e i record collegati; gli errori filesystem restano in coda per un nuovo tentativo;
- API documenti protetta da sessione utente, con controllo del proprietario su lettura e verifica;
- test PostgreSQL per isolamento tra account, inclusi dipendenti e aziende con lo stesso nome;
- dipendenti e aziende con proprietario account e vincoli relazionali che impediscono associazioni tra utenti;
- test dedicati per autenticazione, provisioning e ricerca testuale dell'identità;
- importi estratti con precisione originale fino a cinque decimali, senza arrotondamento automatico;
- profili iniziali di estrazione cedolino Securpol e G4: ore ordinarie/straordinarie, P.B.T.C. e scatti G4, voci straordinarie abbreviate, contributi sociali, IRPEF ordinaria e sostitutiva, addizionali, totale trattenute e netto quando le righe/colonne sono riconoscibili; ogni candidato resta da confermare;
- test automatici API con PostgreSQL temporaneo, test web e build Next.js.

Elaborare la coda di cancellazione con database e storage configurati: `cd next/apps/api && npm run documents:delete:process`. Il worker è progettato per essere rilanciato: un file già assente viene considerato cancellato, mentre errori diversi da `ENOENT` restano registrati nella coda per retry.

Non ancora pronto per l'uso con documenti retributivi reali o per la pubblicazione:
- non è stato eseguito un test end-to-end con cedolini Securpol/G4 e turni reali;
- non esistono ancora profili di layout Securpol/G4 verificati;
- l'estrazione è un primo insieme di candidati, non un calcolo retributivo;
- l'identità e il periodo inseriti sono dichiarati dall'operatore; la ricerca testuale è solo un indizio e può fallire con OCR incompleto o nomi impaginati diversamente;
- il registro audit copre upload, revisione candidati, revoca globale sessioni e richiesta di cancellazione; non registra ancora login/logout singoli o amministrazione; non è ancora definita una retention audit;
- non sono ancora completati recupero password, revoca amministrativa delle sessioni di altri utenti, rate limiting distribuito e revisione indipendente della sicurezza;
- la migrazione 005 lascia intenzionalmente senza proprietario le identità storiche; non viene effettuata alcuna assegnazione automatica;
- il calendario individua festività nazionali e domeniche, ma non include festività patronali/locali né decide le maggiorazioni: queste dipendono dal CCNL applicabile;
- i profili CCNL sono per ora una struttura tecnica vuota, non contengono percentuali contrattuali ufficiali né sono collegati al motore di calcolo; ogni coefficiente futuro dovrà essere verificato sul testo contrattuale applicabile e sulla sua decorrenza;
- il calcolo turni rileva il lavoro in riposo solo quando il giorno è marcato esplicitamente `restDay: true`; non deduce ancora il calendario dei riposi da una turnazione contrattuale e non applica le maggiorazioni per riposo lavorato;
- il lettore individua candidati per diverse voci del cedolino (INPS dipendente/azienda, IRPEF, addizionali, cessione del quinto, pignoramenti e trattenute); è disponibile la riconciliazione deterministica del totale trattenute con le sole voci confermate, evitando il doppio conteggio di alcune voci generiche. La copertura dei layout e l'associazione automatica di tutte le voci non sono ancora complete;
- lettura ferie/permessi e confronto aritmetico dei saldi sono implementati in forma iniziale, ma non sono ancora verificati end-to-end sui diversi layout; non tutti i codici di causale o le sezioni ratei sono mappati;
- non sono ancora implementate le tabelle suggerimenti/problemi e il flusso di assistenza/supporto al servizio;
- il confronto è una prima riconciliazione quantitativa, non il verificatore completo: mancano profili orario individuale/CCNL per classificare straordinario e maggiorazioni, confronto economico completo, report esportabili e backup;

La vecchia PWA resta isolata e invariata nella branch `main`.
