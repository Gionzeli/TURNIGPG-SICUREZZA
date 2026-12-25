# Assistente fiscale — prima integrazione tecnica

## Stato
Prototipo integrato soltanto nel branch `tax-assistant-design`. Non è stato eseguito merge su `main`, deploy GitHub Pages o aggiornamento dell'app pubblicata.

## Cosa è stato aggiunto
- `src/ui/tax-assistant-page.js`: modulo autonomo che aggiunge una scheda fiscale alla pagina Consulente, accanto e separata dal Consulente del lavoro.
- `index.html`: caricamento del modulo con script module.
- Selezione informativa SPID, CIE o CNS.
- Collegamento diretto alla pagina ufficiale di accesso alla dichiarazione precompilata: https://infoprecompilata.agenziaentrate.gov.it/portale/accedi-precompilata.
- Percorso progressivo con una domanda per schermata: redditi, familiari, spese, altri dati/pagamenti e controllo finale.
- Quattro risposte per ogni passaggio: controllato, da verificare, non so, non mi riguarda. La risposta mostra un'indicazione contestuale e abilita il passaggio successivo.
- Pulsanti avanti/indietro e indicatore di avanzamento.

## Limiti intenzionali
- SPID, CIE, CNS, password, PIN e OTP non vengono richiesti né gestiti dall'app.
- Il modulo non legge il Cassetto fiscale e non importa automaticamente i dati della precompilata.
- Metodo di accesso, risposte e passaggio corrente vengono salvati in `localStorage` sul solo dispositivo, con chiave versionata `turnigpg.taxAssistant.v1`, per riprendere anche dopo la chiusura dell'app.
- I dati salvati sono esclusivamente stati di avanzamento: non contengono redditi, importi, documenti o credenziali e non vengono trasmessi a server o all'Agenzia.
- Se `localStorage` non è disponibile, la guida resta utilizzabile nella sessione corrente ma non può garantire la ripresa dopo la chiusura.
- Per azzerare il percorso si cancellano i dati del sito dal browser.
- Le modifiche e l'invio restano sul portale ufficiale.
- Nessun archivio fiscale o dato reddituale viene creato in questa prima integrazione.
- Nessuna modifica al motore, agli archivi o alla schermata esistente del Consulente del lavoro.

## Verifiche svolte
- Verificato staticamente il montaggio singolo dopo `#consultantWorkspace`, i tre metodi, il collegamento ufficiale, i cinque passaggi, le quattro risposte, la navigazione e la validazione dei dati ripristinati.
- La scelta del metodo, le risposte e il passaggio corrente sono gli unici dati salvati nella chiave locale `turnigpg.taxAssistant.v1`; il modulo non contiene chiamate di rete, caricamento documenti, campi per credenziali o accesso al Cassetto fiscale.
- L'utente ha verificato su Android la preview autonoma: completamento, ritorno ai controlli, correzione delle risposte e ripresa della schermata finale dopo chiusura/riapertura. Questo test riguarda la preview sul suo dominio, non ancora l'app PWA integrata su GitHub Pages.
- Aggiunta una fixture browser Playwright che verifica il flusso completo, la correzione delle risposte, il ripristino da `localStorage`, il collegamento ufficiale e l'assenza di richieste esterne.
- Aggiunto un controllo del precache PWA per assicurare che `src/ui/tax-assistant-page.js` sia incluso.
- Allineate nella branch la versione app, la cache Service Worker e le informazioni aggiornamento alla versione `3.762`.
- Nessun test su iPhone è stato eseguito.

## Limiti ancora aperti
1. La guida integrata non è ancora stata verificata manualmente nell'app PWA installata su Android; il test della preview autonoma non sostituisce questa verifica.
2. Nessun test su iPhone.
3. Il prototipo non raccoglie ancora le fonti di reddito, non importa o archivia documenti fiscali, non crea schede ripetibili per più redditi e non effettua controlli fiscali annuali: è una checklist preliminare, non l'assistente universale completo.
4. Il rilascio resta subordinato al completamento dei controlli automatici e alla successiva verifica manuale, senza merge o deploy automatico.

## Incremento Fase A — mappa delle entrate

Aggiunti sul branch `tax-assistant-design`:

- `src/core/tax/income-map.mjs`: categorie, stato di pertinenza e operazioni pure per aggiungere/rimuovere fonti ripetibili.
- `src/core/tax/income-map-storage.mjs`: persistenza in IndexedDB dedicato `turnigpg-tax-assistant`, object store `incomeMaps`, separato dagli archivi operativi.
- `src/ui/tax-assistant-page.js`: nuova sezione "Quali entrate hai?" con otto categorie non preselezionate e più schede per categoria.
- `tests/tax-income-map.test.mjs`: test del modello e delle regole di integrità.
- `tests/browser/tax-income-map-flow.html` e `tests/tax-income-map-browser.test.mjs`: fixture e test browser per inserimento di più datori, più categorie, persistenza dopo reload, rimozione e assenza di richieste esterne.
- `.github/workflows/tax-assistant-phase-a.yml`: workflow CI dedicato.

La guida SPID/CIE/CNS già presente è stata mantenuta. I due moduli fiscali sono inclusi nel precache PWA. Nessuna modifica al motore del Consulente del lavoro, ai turni, ai cedolini o ai relativi archivi. Non sono stati aggiunti documenti, lettura PDF, calcoli fiscali, accessi automatici o servizi esterni.

Verifica CI dedicata: `Tax assistant phase A tests` PASS sul commit `eaa0294a19e449dc4d58ae1071625bc15ae38241`; sia i test del modello sia il test browser Playwright sono riusciti. Il test browser copre inserimento di due datori e una prestazione, due categorie simultanee, persistenza dopo reload, rimozione persistente e assenza di richieste esterne.

Nota tecnica: la mappa viene salvata solo nel database IndexedDB fiscale dedicato; non usa localStorage. Se il browser non supporta IndexedDB, i dati restano temporanei nella sessione e viene mostrato un avviso.

## Incremento Fase B — fascicolo locale per annualità

Aggiunti:

- `src/core/tax/tax-case.mjs`: modello puro, validazione dell'anno d'imposta e creazione/normalizzazione del fascicolo;
- `src/core/tax/tax-case-storage.mjs`: apertura, elenco e selezione dei fascicoli nel database fiscale dedicato;
- `src/core/tax/income-map-storage.mjs`: schema IndexedDB versione 2 e chiavi della mappa reddituale distinte per fascicolo;
- `src/ui/tax-assistant-page.js`: selettore annualità, apertura/creazione esplicita, ripresa dell'ultimo fascicolo e avviso sulle fonti legacy non associate ad alcun anno;
- `tests/tax-case.test.mjs`: test del modello e blocco delle regole non verificate;
- test browser esteso per migrazione da IndexedDB v1, separazione fra due annualità, persistenza e rimozione.

La mappa precedente senza annualità viene mantenuta nel record `income-map-v1`; non viene copiata né attribuita al 2026 o ad altri anni. Ogni fascicolo usa una chiave separata `case:<id>`. Le regole fiscali restano disattivate e lo stato normativo è sempre `unavailable` finché non viene verificato per l'annualità.

Nessuna gestione di documenti o file in questo incremento. Nessuna modifica agli archivi operativi, turni o cedolini.


## Fase B — archivio documentale locale

Aggiunto il modulo indipendente `src/ui/tax-document-vault.js`, montato dopo la mappa delle entrate del fascicolo fiscale. Il core è separato in `tax-document.mjs` e `tax-document-storage.mjs`. IndexedDB passa alla versione 3 e aggiunge esclusivamente lo store `taxDocuments`; la migrazione crea lo store senza cancellare o riscrivere fascicoli, fonti o dati legacy.

L'importazione consente PDF/JPG/PNG/WebP fino a 25 MB. Controlla estensione, MIME e firma binaria, genera un hash SHA-256 locale, rileva duplicati identici e conserva il Blob originale. Classificazione e collegamento alla fonte sono scelti dall'utente. Una rettifica crea una nuova versione collegata, senza sovrascrivere l'originale precedente. Eliminazione protetta da conferma; download della copia archiviata.

Non è stata implementata estrazione del testo, OCR, lettura automatica, calcolo, rete, sincronizzazione o AI. I file restano sul dispositivo. La UI mostra lo stato "non letto" per evitare di suggerire che i dati siano già stati analizzati.


## Fase C — lettura locale e revisione assistita

Il lettore fiscale è separato dal lettore dei turni e dal lettore dei cedolini. `src/core/tax/tax-document-reader.mjs` estrae il testo dei PDF con PDF.js e usa OCR italiano Tesseract per immagini e pagine PDF scansionate. I file vengono passati al motore come Blob/ArrayBuffer/canvas locali: non sono caricati a un servizio OCR remoto. Il motore e i relativi asset linguistici possono essere scaricati dal CDN al primo utilizzo; l'interfaccia lo dichiara prima della lettura. Per limitare memoria e tempi, vengono elaborate al massimo 40 pagine per operazione.

Il riconoscimento propone soltanto campi testuali con la relativa riga di evidenza, pagina e confidenza OCR indicativa. Non calcola imposte, non presume che un importo sia corretto e non aggiorna automaticamente la mappa dei redditi. Ogni proposta resta `Da verificare` finché l'utente non la conferma, la corregge o la ignora. Il testo completo estratto è consultabile nell'anteprima.

`src/core/tax/tax-document-review-storage.mjs` conserva letture e revisioni umane in un nuovo store IndexedDB `taxDocumentReads`; la versione del database passa da 3 a 4 senza cancellare i fascicoli, le mappe o i file originali. Le revisioni sono collegate al documento e al fascicolo. L'originale non viene modificato.

La lettura può richiedere connessione al primo utilizzo per scaricare PDF.js/Tesseract e il modello linguistico italiano. Se i componenti non sono disponibili, la lettura si interrompe senza modificare il documento originale. Nessun accesso automatico ad Agenzia Entrate, Cassetto fiscale, banche o altri account.

### Verifica tecnica aggiuntiva della Fase C

Il lettore locale espone ora adattatori interni iniettabili per PDF.js, OCR e canvas, senza cambiare il comportamento normale dell'app. Questo consente di testare i percorsi di lettura senza scaricare o inviare documenti a servizi esterni.

I test dedicati coprono:
- PDF con testo incorporato e pagina scansionata che passa al percorso OCR;
- conservazione di pagina, valore testuale e confidenza OCR;
- limite di pagine e avviso esplicito sulle pagine non lette;
- terminazione del worker OCR e distruzione del documento PDF anche dopo l'elaborazione;
- OCR locale di un'immagine;
- stato iniziale pending per tutti i campi e assenza di conferme automatiche.

La CI Tax assistant phase A-C tests è riuscita sul commit c3dad4aab8c14e684242d5c2650d11432cc51906, inclusi il passaggio dei test modello e il test browser Playwright. I motori reali PDF.js/Tesseract e l'accuratezza su documenti fiscali reali restano da verificare su dispositivi e file di prova reali; questi test simulati non dimostrano la qualità dell'OCR.


### Riconoscimento guidato dal tipo di documento

Il lettore riceve ora il tipo documentale già scelto dall'utente nell'archivio. Le proposte vengono filtrate per evitare, ad esempio, che una voce relativa a locazioni venga proposta durante la lettura di una CU o che dividendi vengano presentati come compensi da lavoro autonomo. Codice fiscale e anno d'imposta restano campi trasversali; per gli altri campi sono previste associazioni conservative per CU, cedolino, pensione, lavoro autonomo, immobili, finanza, spese e documenti generici.

La classificazione del documento è una scelta dell'utente, non un riconoscimento automatico. Se il tipo selezionato non è corretto, l'utente deve correggerlo nell'archivio e rileggere il documento. I campi continuano a essere proposte testuali, non dati fiscali convalidati; nessun calcolo o trasferimento automatico alla mappa reddituale.

Sono stati aggiunti test unitari per il filtraggio per tipologia e test d'integrazione simulati per passare il tipo scelto dalla scheda documento al lettore. Il workflow `.github/workflows/tax-assistant-phase-a.yml` esegue esplicitamente anche `tests/tax-document-reader.test.mjs`, oltre ai test dei modelli e ai test browser Playwright.

Il parser riconosce le diciture "redditi di lavoro dipendente" e "redditi da lavoro dipendente". Sono stati aggiunti anche candidati conservativi per documenti di pagamento/F24 (importo da versare) e documenti esteri (reddito prodotto all'estero e imposte pagate all'estero). Ogni campo richiede un'etichetta e un importo presenti nella stessa evidenza testuale; il valore resta una proposta pending e richiede conferma/correzione manuale. Queste regole non interpretano codici tributo, non stabiliscono la natura fiscale del pagamento e non calcolano crediti o imposte estere.

**Verifica CI aggiornata:** Tax assistant phase A-C tests PASS sul commit `b8c8b7b58b63057a84581bea1976d353c5216f78`, run [51788768769](https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/51788768769). Sono passati i test dei modelli, del lettore locale, l'installazione Chromium e i test browser. I test PDF/OCR usano adattatori simulati e non dimostrano l'accuratezza su documenti reali; resta necessaria la verifica manuale su Android/iPhone con originali di prova.


La revisione distingue ora la provenienza di ogni campo: testo estratto direttamente dal PDF oppure OCR locale. Il punteggio di confidenza viene mostrato soltanto per i campi OCR; per il testo PDF non viene presentato un falso punteggio OCR. La confidenza resta un indicatore tecnico e non certifica la correttezza fiscale del valore.