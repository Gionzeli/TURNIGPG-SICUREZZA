# Assistente fiscale universale — flusso operativo e modello dati v1

## Stato e perimetro
Documento operativo per la prossima fase di sviluppo sul branch `tax-assistant-design`. Non autorizza merge, deploy o modifiche a `main`. Il prototipo della guida alla precompilata resta funzionante e separato. Questa specifica definisce il passo successivo: costruire un fascicolo fiscale locale, progressivo e multi-fonte.

Prima annualità di lavoro prevista: redditi 2026 / dichiarazione 2027. Le regole, i modelli, i limiti, le scadenze e le procedure del 2027 restano disattivati finché non saranno pubblicati e verificati su fonti ufficiali. Il flusso può essere progettato senza anticipare tali regole.

## Obiettivi di prodotto
1. Accompagnare una persona non esperta, una domanda semplice alla volta.
2. Consentire più categorie di reddito contemporaneamente e più elementi ripetuti nella stessa categoria.
3. Non preimpostare il lavoro dipendente come unica fonte. Può essere la prima categoria proposta, ma tutte le altre restano disponibili e l'utente può aggiungerle in seguito.
4. Distinguere sempre ciò che l'utente dichiara, ciò che un documento mostra, ciò che è stato verificato e ciò che resta sconosciuto.
5. Raccogliere documenti sul dispositivo, estrarre dati in anteprima e chiedere conferma prima di salvarli come dati verificati.
6. Preparare una lista personale di attività e documenti da controllare sulla precompilata ufficiale.
7. Non compilare, modificare o inviare la dichiarazione al posto dell'utente.

## Regole inderogabili
- Nessuna credenziale SPID/CIE/CNS, PIN, password, OTP o sessione di autenticazione viene richiesta, letta o salvata.
- Nessun accesso automatico ad Agenzia delle Entrate, Cassetto fiscale, INPS, banche o altri account.
- Nessuna trasmissione di documenti o dati fiscali a Gemini, AI esterne, server applicativi o servizi di terze parti.
- Nessun importo, reddito, documento, requisito o classificazione viene inventato.
- Ogni importo deve mantenere collegamento alla sua fonte e al documento originario, se disponibile.
- Il dato estratto automaticamente non equivale a dato confermato.
- I dati fiscali non devono essere scritti nei database, archivi o backup esistenti di turni e cedolini.
- Il modulo fiscale usa un database IndexedDB autonomo, con nome, object store e versione propri.
- La cancellazione del fascicolo fiscale deve essere esplicita, comprensibile e separata dalla cancellazione dei dati dell'app principale.
- L'utente può esportare un backup locale cifrato; password e chiave non vengono trasmesse. La procedura di recupero deve spiegare chiaramente che una password persa non è recuperabile.
- Il sistema non presenta stime o controlli preliminari come calcolo ufficiale dell'imposta o consulenza professionale.

## Percorso utente

### Fase 0 — Avvio e annualità
- Spiegare in modo chiaro che l'assistente organizza documenti e controlli, mentre l'accesso e l'invio avvengono sul portale ufficiale.
- Chiedere l'anno d'imposta. L'anno deve essere esplicito in ogni schermata, documento e fascicolo.
- Se le istruzioni ufficiali dell'annualità non sono ancora pubblicate, mostrare: "Preparazione preliminare: regole e modello ufficiale non ancora disponibili". Non riutilizzare automaticamente regole dell'anno precedente.
- Permettere di creare un nuovo fascicolo oppure riaprire quello locale dell'anno scelto.

### Fase 1 — Profilo della dichiarazione
Domande minime e progressive:
- La dichiarazione riguarda te o una persona per cui operi legittimamente?
- Hai già presentato dichiarazioni in anni precedenti e vuoi consultare documenti che possiedi?
- Hai cambiato residenza fiscale o avuto periodi all'estero? Chiedere dettagli solo se la risposta rende il tema pertinente.
- Ci sono familiari o situazioni personali da considerare? Non raccogliere dettagli sensibili non necessari.

Ogni domanda offre "Non lo so" e "Preferisco verificarlo dopo" dove appropriato. Non bloccare il percorso per dati che non sono ancora disponibili.

### Fase 2 — Mappa delle entrate
Domanda iniziale: "Durante l'anno hai ricevuto denaro o compensi da una o più di queste situazioni?" Nessuna categoria è preselezionata.

Categorie iniziali:
1. Lavoro dipendente o assimilato.
2. Pensione o prestazioni.
3. Lavoro autonomo, professione o impresa.
4. Collaborazioni, prestazioni occasionali, provvigioni o altri compensi.
5. Immobili, terreni o locazioni.
6. Interessi, dividendi, investimenti o partecipazioni.
7. Redditi o attività all'estero.
8. Altri redditi o situazioni che non sai classificare.

Per ogni categoria:
- l'utente può aggiungere zero, uno o molti elementi;
- ogni elemento rappresenta un soggetto pagatore, rapporto, attività, immobile, intermediario o posizione distinta;
- ogni elemento ha un'etichetta modificabile dall'utente, periodo, soggetto/fonte e documenti associati;
- l'utente può aggiungere un elemento successivamente senza riavviare il percorso;
- una categoria non pertinente può essere marcata come tale, con possibilità di riaprirla;
- "Non so" crea un'attività di chiarimento, non un reddito presunto.

Esempi di ripetizione:
- tre datori = tre rapporti distinti, ognuno con una o più CU;
- due pensioni/enti = due fonti distinte;
- più committenti = più schede compenso;
- più immobili = una scheda per immobile e quota/periodo;
- più banche o broker = più intermediari;
- redditi esteri distinti per Stato, fonte e periodo.

### Fase 3 — Documenti personalizzati
La lista documenti viene generata soltanto dalle risposte e dagli elementi creati. Per ogni documento mostra:
- nome comprensibile;
- perché potrebbe servire;
- chi lo rilascia;
- dove reperirlo (link ufficiale verificato, se disponibile);
- anno o periodo a cui deve riferirsi;
- elemento reddituale o spesa a cui è collegato;
- stato: da recuperare, importato, lettura incompleta, da confermare, verificato dall'utente, sostituito/rettificato, non disponibile, non applicabile.

Non promettere che un documento sia sempre presente in un portale. Non usare link non verificati. Le istruzioni per i portali devono essere aggiornabili senza cambiare la logica del fascicolo.

### Fase 4 — Importazione locale
- Prima versione: PDF e immagini; altri formati solo dopo verifica di sicurezza e utilità.
- Lettura locale con librerie già disponibili o aggiunte solo se compatibili con il vincolo offline/privacy.
- Il file originale resta locale.
- Mostrare anteprima dei campi riconosciuti, testo illeggibile e confidenza/limiti del riconoscimento.
- L'utente conferma o corregge ogni campo prima che diventi dato confermato.
- Un documento può essere importato senza estrazione automatica; l'utente può classificarlo manualmente.
- Riconoscere possibili duplicati e versioni rettificate/sostitutive senza cancellare la fonte precedente.
- Non cancellare o sovrascrivere l'originale in caso di rettifica: collegare le versioni e marcare quella superata.

### Fase 5 — Spese, oneri, crediti e pagamenti
Attivare domande solo dopo la mappa reddituale di base:
- spese sanitarie e altre spese personali/familiari;
- mutui, assicurazioni, previdenza e istruzione;
- casa, lavori edilizi, locazioni e altre spese immobiliari;
- erogazioni liberali, contributi e ulteriori oneri;
- ritenute, F24, acconti, crediti e dichiarazioni precedenti.

Le categorie sono promemoria da approfondire, non garanzia di detrazione/deduzione. Requisiti, percentuali, limiti, tracciabilità, intestazione e documenti richiesti devono essere verificati per l'annualità. Nessun beneficio viene attribuito automaticamente in base al solo nome di una spesa.

### Fase 6 — Confronto con i servizi ufficiali
- L'utente apre personalmente il portale ufficiale con il proprio metodo di identità digitale.
- L'assistente mostra una checklist di confronto e può registrare manualmente l'esito dichiarato dall'utente.
- Non leggere la sessione del portale, non acquisire cookie, non usare scraping o automazioni di login.
- Le differenze diventano "da verificare", mai correzioni automatiche.

### Fase 7 — Controllo finale
Mostrare in linguaggio semplice:
- fonti di reddito dichiarate e numero di elementi per categoria;
- documenti acquisiti e documenti ancora da reperire;
- campi letti ma non confermati;
- possibili duplicati o documenti sostitutivi;
- risposte mancanti o incongruenze tra fonti;
- controlli ufficiali ancora da eseguire;
- questioni da sottoporre a CAF/professionista.

Non mostrare "dichiarazione completa" se esistono categorie non valutate o dati essenziali mancanti. Distinguere "percorso completato" da "dichiarazione verificata".

## Modello dati logico v1

### TaxCase
- id: identificatore casuale locale
- taxYear: anno d'imposta
- workflowVersion: versione del percorso
- createdAt / updatedAt
- status: in_progress | review_needed | ready_for_official_check | archived
- annualRulesStatus: unavailable | preliminary | verified
- userConfirmedScope: elenco delle categorie considerate/non pertinenti

### IncomeCategory
- id, taxCaseId
- categoryCode: employment | pension | self_employment | occasional | property | financial | foreign | other
- relevance: yes | no | unsure | later
- note facoltativa

### IncomeSource
- id, taxCaseId, categoryId
- sourceType e label
- payerOrInstitution (testo facoltativo)
- periodStart / periodEnd (se noti)
- country (solo se pertinente)
- status: declared | documents_pending | evidence_added | needs_review | user_verified
- sourceNotes

### TaxDocument
- id, taxCaseId
- documentType (classificazione provvisoria)
- taxYear e documentDate (se leggibili/confermati)
- issuer (se presente)
- originalFileBlob locale
- mimeType, fileSize, checksum locale
- importedAt
- extractionStatus: not_started | partial | extracted | failed | manually_classified
- reviewStatus: unreviewed | needs_confirmation | user_confirmed | superseded
- supersedesDocumentId (facoltativo)
- linkedIncomeSourceIds / linkedExpenseIds
- originalFileName (solo come etichetta locale; evitare percorsi assoluti)

### ExtractedField
- id, documentId
- fieldCode, rawValue, normalizedValue
- page/region (se disponibile)
- confidence (solo indicatore tecnico, non certezza fiscale)
- status: extracted | corrected_by_user | confirmed_by_user | rejected
- confirmedAt

### ExpenseItem
- id, taxCaseId, categoryCode, description
- beneficiary (solo se necessario)
- amount e currency
- date/period
- paymentMethod (solo se rilevante per la regola annuale)
- reimbursementAmount (se noto)
- linkedDocumentIds
- reviewStatus: declared | evidence_pending | needs_rule_check | user_verified
- applicability: unknown | potentially_relevant | not_applicable | professionally_review

### ChecklistItem
- id, taxCaseId
- topicCode, prompt, explanation
- status: to_understand | to_retrieve | imported | extracted | needs_confirmation | user_verified | unavailable | not_applicable
- linkedEntityIds / linkedDocumentIds
- ruleReferenceId (solo quando esiste una regola ufficiale verificata)
- lastCheckedAt

### RuleReference
- id, taxYear, topicCode
- sourceAuthority, sourceTitle, sourceUrl
- publicationDate, checkedAt
- validityStatus: draft | verified | superseded
- notes e testCaseIds

## Regole di integrità
- Tutte le entità appartengono a un solo TaxCase locale.
- Ogni documento conserva il collegamento al file originale.
- Un campo estratto non diventa confermato senza azione esplicita dell'utente.
- Importi memorizzati con rappresentazione decimale esatta (centesimi/interi minor unit), non floating point binario.
- Nessuna somma aggregata senza indicare quali elementi e documenti la compongono.
- Dati sconosciuti restano null/unknown, mai zero o "no".
- "Non applicabile" è distinto da "non so" e da "dato mancante".
- Cancellazione, backup e ripristino riguardano solo il database fiscale dedicato.
- Nessuna sincronizzazione cloud nel primo rilascio.

## Architettura tecnica proposta
- Modulo UI autonomo sotto `src/ui/tax-assistant-page.js`.
- Core fiscale separato in `src/core/tax/`, senza importare motori del Consulente del lavoro.
- Database IndexedDB dedicato, ad esempio `turnigpg-tax-assistant`, schema versionato e store separati per fascicoli, fonti, documenti, campi estratti, spese, checklist e riferimenti normativi.
- Il database fiscale non deve condividere nome, store, chiavi o migrazioni con gli archivi esistenti.
- File e dati restano sul dispositivo; backup esportato soltanto su comando esplicito e cifrato.
- Il modulo deve degradare in modo sicuro se IndexedDB, storage o librerie locali non sono disponibili: mostrare il problema e non fingere che il salvataggio sia avvenuto.
- Evitare dipendenze esterne nuove finché non sono state valutate dimensione, licenza, offline, sicurezza e compatibilità Android/iOS.

## Fasi di implementazione e criteri di accettazione

### Fase A — Percorso multi-fonte senza documenti
- Selezione annualità con stato normativo esplicito.
- Mappa entrate multi-selezione e schede ripetibili.
- Aggiunta/modifica/rimozione logica di più fonti.
- Salvataggio locale e ripristino.
- Nessuna modifica agli archivi principali.
**Accettazione:** test con più datori, una pensione, due immobili e un intermediario; tutte le fonti coesistono e persistono dopo riavvio.

### Fase B — Archivio fiscale locale
- Creazione DB IndexedDB dedicato.
- Importazione PDF/immagini, classificazione manuale e collegamento alle fonti.
- Stati documento e rilevamento duplicati.
**Accettazione:** i documenti fiscali restano separati da turni/cedolini; ricaricamento e riavvio non perdono dati; nessuna richiesta di rete con i file.

### Fase C — Lettura locale e conferma
- Estrazione locale con anteprima e modifica.
- Gestione scansioni, pagine mancanti e campi incerti.
**Accettazione:** nessun dato estratto diventa definitivo senza conferma; errori OCR visibili; originale sempre conservato.

### Fase D — Spese e controlli annuali
- Questionario spese, crediti, ritenute e pagamenti.
- Attivazione delle regole solo quando fonti ufficiali annuali sono verificate.
**Accettazione:** test positivi, negativi e casi incompleti; ogni regola mostra fonte, annualità e stato.

### Fase E — Confronto e controllo finale
- Checklist per confronto manuale con portale ufficiale.
- Riepilogo mancanze, dubbi e verifiche.
**Accettazione:** nessuna falsa dichiarazione di completezza; differenze non corrette automaticamente.

### Fase F — Integrazione
- Revisione accessibilità e compatibilità Android/iOS.
- Test PWA online/offline e cache.
- Verifica che il diff non tocchi turni, cedolini, Consulente del lavoro o archivi protetti.
- Integrazione in main soltanto dopo esito positivo e approvazione esplicita dell'utente.

## Primo incremento da sviluppare
Iniziare esclusivamente dalla Fase A: percorso multi-fonte e schede ripetibili, senza importare documenti e senza calcolare imposte. Prima di scrivere codice, definire e testare le domande/diramazioni e il modello dati; poi implementare il core isolato e la UI.

## Stato di attuazione — Fase A

La prima implementazione della Fase A è presente nel branch `tax-assistant-design`:

- mappa iniziale con otto categorie di entrata, nessuna preselezionata;
- più fonti ripetibili nella stessa categoria e più categorie attive contemporaneamente;
- possibilità di indicare "Non so", "Verifico dopo" e "Non mi riguarda", senza trasformare un dato sconosciuto in uno zero o in un'assenza certa;
- schede fonte con etichetta obbligatoria e soggetto pagatore/nota facoltativi;
- rimozione esplicita di una fonte e possibilità di aggiungerne altre in seguito;
- modello puro in `src/core/tax/income-map.mjs`;
- persistenza in IndexedDB dedicato `turnigpg-tax-assistant`, store `incomeMaps`, senza usare i database di turni/cedolini o localStorage per la mappa fiscale;
- nessuna importazione documenti, estrazione, somma, stima d'imposta o regola fiscale in questa fase.

La versione IndexedDB 1 contiene soltanto la mappa delle entrate; le successive fasi potranno aggiungere object store dedicati con una migrazione di versione esplicita. Se IndexedDB non è disponibile, l'interfaccia avvisa che le modifiche correnti restano limitate alla sessione e non finge di averle salvate.

Test dedicati aggiunti: modello multi-fonte e flusso browser con persistenza locale, rimozione, ricaricamento e controllo delle richieste esterne. Esito CI verificato: workflow `Tax assistant phase A tests` completato con successo sul commit `eaa0294a19e449dc4d58ae1071625bc15ae38241` (test modello e test browser).

## Incremento Fase B — fascicoli per annualità (prima parte)

La Fase B viene sviluppata in due passaggi distinti: prima il contenitore locale e la separazione per anno; solo in un passaggio successivo l'importazione di documenti. Questo evita di associare file o fonti a un anno non scelto dall'utente.

Implementato sul branch:

- fascicolo locale per anno d'imposta, con anno della dichiarazione successiva;
- apertura o creazione esplicita, senza creare fascicoli automaticamente;
- un solo fascicolo per annualità, riapribile e selezionabile;
- mappa delle entrate separata per fascicolo: due annualità non condividono le stesse fonti;
- database IndexedDB dedicato `turnigpg-tax-assistant`, versione 2, con store `taxCases`, `settings` e `incomeMaps`;
- migrazione non distruttiva dalla versione 1: la vecchia mappa senza annualità resta nel record legacy e viene segnalata; non viene assegnata automaticamente all'anno corrente;
- le regole annuali restano nello stato `unavailable`: nessun modello, limite, detrazione o calcolo viene attivato senza fonti ufficiali verificate;
- nessuna importazione o lettura documenti in questo incremento.

Il selettore distingue anno dei redditi e anno di presentazione (es. redditi 2026 / dichiarazione 2027). Cambiando anno, la mappa attiva viene nascosta finché l'utente non apre esplicitamente il nuovo fascicolo.

Questa è la parte archivistica della Fase B; il successivo incremento affronterà documenti locali, classificazione, collegamenti alle fonti e duplicati/rettifiche.


## Fase B — archivio documentale locale (secondo incremento)

Implementazione iniziale sul branch `tax-assistant-design`:

- Archivio `taxDocuments` nel database fiscale dedicato, schema IndexedDB versione 3.
- Accetta soltanto PDF, JPG, JPEG, PNG e WebP, con limite di 25 MB per file e verifica della firma binaria del formato.
- Ogni documento appartiene a un fascicolo/anno preciso; nessun documento viene importato se non è aperto un fascicolo.
- Classificazione manuale tra CU, documenti di lavoro, pensione/prestazioni, attività autonoma, immobili/locazioni, finanza, spese, pagamenti, estero e altro.
- Metadati facoltativi per data, ente emittente e collegamento a una fonte reddituale già presente.
- Impronta SHA-256 calcolata localmente per segnalare duplicati identici. Il duplicato non viene salvato una seconda volta.
- Rettifiche e sostituzioni vengono archiviate come nuovi file collegati alla versione precedente; il file precedente non viene sovrascritto.
- Download della copia originale ed eliminazione solo dopo conferma esplicita.
- Il contenuto del file non viene letto, estratto, inviato o sincronizzato. Lo stato resta "non letto"; la lettura locale e la conferma dei dati sono una fase successiva.
- Nessun collegamento con gli archivi dei turni o dei cedolini e nessuna dipendenza da AI esterne.

Test dedicati: modello documenti, migrazione IndexedDB v2→v3, archiviazione Blob originale, duplicato, recupero byte e cancellazione esplicita; controllo delle richieste di rete esterne nel test browser.


## Fase C — lettura locale e revisione assistita (incremento successivo)

- Lettura su richiesta di PDF con testo incorporato tramite PDF.js; pagine scansionate e immagini tramite OCR italiano Tesseract eseguito nel browser.
- Il documento viene elaborato da Blob/ArrayBuffer/canvas locali: non viene inviato a servizi OCR o AI remoti. Al primo utilizzo il browser può scaricare dal CDN i moduli PDF.js/Tesseract e i dati linguistici italiani; questo requisito di rete è dichiarato nella UI.
- Massimo 40 pagine per singola lettura per limitare memoria e tempi; eventuali pagine non lette vengono segnalate.
- Anteprima del testo estratto e dei campi candidati, con riga di evidenza, pagina e confidenza OCR indicativa.
- Ogni campo nasce `pending` (da verificare). L'utente può confermarlo, correggerlo o ignorarlo. Nessun campo viene scritto automaticamente nella mappa reddituale e nessuna imposta viene calcolata.
- Le letture e le verifiche sono conservate localmente in `taxDocumentReads`, database fiscale IndexedDB versione 4; gli originali restano immutati.
- La lettura non accede ad Agenzia Entrate, Cassetto fiscale, INPS, banche o altri account.

La Fase C non equivale ancora a una dichiarazione fiscale automatica: i campi riconosciuti sono suggerimenti documentali e richiedono sempre confronto con l'originale e conferma umana.
