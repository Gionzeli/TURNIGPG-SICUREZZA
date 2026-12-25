# Assistente guidato per la dichiarazione dei redditi

## Stato
Documento di riferimento per l'assistente fiscale completo. La branch `tax-assistant-design` contiene un primo prototipo di guida alla precompilata, ma non implementa ancora l'intero percorso universale descritto in questo documento. Nessun merge su `main` o deploy è stato eseguito.

## Obiettivo
Integrare in **Consulente** un percorso guidato che accompagni una persona non esperta nella preparazione della dichiarazione dei redditi. L'utente non deve conoscere la terminologia fiscale né sapere in anticipo quali documenti servono: l'app pone domande semplici, spiega cosa cercare, accompagna ai portali ufficiali e organizza i documenti importati.

Prima annualità progettuale: **redditi 2026 / dichiarazione 2027**. Anno e modello dichiarativo dovranno comunque essere configurabili e verificati in base alla normativa e alle scadenze ufficiali dell'annualità.

## Principi non negoziabili
- Esperienza guidata, una domanda semplice alla volta, con possibilità di tornare indietro e correggere.
- Modello universale: nessuna presunzione che l'utente abbia solo reddito da lavoro dipendente.
- Più fonti e più rapporti per ogni categoria; una persona può aggiungere, ripetere, modificare o dichiarare non pertinente ciascuna categoria.
- Nessun reddito, importo, documento o dato personale viene inventato o considerato presente senza conferma/evidenza.
- Importazione e lettura dei documenti sul dispositivo, con anteprima prima del salvataggio.
- Archivio fiscale separato dagli archivi di turni e cedolini già esistenti.
- Nessuna modifica alle funzioni approvate di turni, calendario, cedolino, Consulente del lavoro o ai relativi archivi.
- Nessuna integrazione Gemini.
- SPID, CIE, accesso ai cassetti personali, consultazione della precompilata e invio restano nei portali ufficiali. L'app non raccoglie né conserva credenziali, PIN, OTP o sessioni di autenticazione.
- L'app prepara, organizza e controlla i dati; non si presenta come sostituto dell'Agenzia delle Entrate, di un CAF o di un professionista abilitato.

## Esperienza principale

### 1. Avvio semplice
L'utente sceglie l'anno d'imposta. L'app spiega in linguaggio comune cosa sta preparando e chiede se vuole iniziare da:
- recuperare i documenti;
- indicare le entrate avute;
- continuare un percorso già salvato.

### 2. Mappa delle entrate
Domande comprensibili, senza gergo e senza una risposta preimpostata. Categorie iniziali da poter ampliare e aggiornare:
- lavoro dipendente e assimilati (una o più Certificazioni Uniche/datori);
- pensione e prestazioni;
- lavoro autonomo, professionale o impresa;
- prestazioni occasionali e altri compensi;
- fabbricati, terreni e locazioni;
- redditi finanziari e investimenti;
- redditi da capitale e partecipazioni;
- redditi diversi e altre categorie previste per l'anno.
Le categorie sono selezionabili più volte e possono contenere più soggetti pagatori, immobili o documenti. Le categorie non pertinenti possono essere saltate; l'app può riproporre una verifica finale per evitare omissioni.

### 3. Centro documenti: «Dove trovo quello che mi serve»
Per ogni dato richiesto, l'app mostra:
1. il nome semplice del documento;
2. a cosa serve;
3. chi normalmente lo rilascia;
4. il portale ufficiale da aprire;
5. istruzioni passo-passo per raggiungere la sezione corretta;
6. cosa scaricare e in quale formato, se indicato dal portale;
7. il comando per tornare all'app e importare il file.

Fonti/portali da contemplare, in base alla situazione dell'utente:
- Agenzia delle Entrate: area riservata, Cassetto fiscale, dichiarazioni e documenti disponibili, precompilata;
- INPS: Certificazione Unica e documenti relativi a pensioni/prestazioni;
- datore di lavoro o sostituto d'imposta: Certificazione Unica e documentazione non disponibile altrove;
- banche, intermediari, assicurazioni, enti, amministratori o altri soggetti che rilasciano documenti fiscali;
- documentazione personale dell'utente.

I collegamenti devono essere ufficiali e verificati. L'app non deve promettere che ogni documento sia sempre disponibile online né simulare accessi automatici ai portali. Le istruzioni possono variare: mostrare data/annualità e mantenere una procedura aggiornabile.

### 4. Importazione e archivio
- Importazione di PDF e, dove utile, immagini.
- Lettura locale; nessun invio a servizi AI esterni.
- Riconoscimento della tipologia, dell'anno, del soggetto emittente e dei campi utili, quando presenti.
- Anteprima dei dati estratti con possibilità di correggere.
- Stato per documento: da reperire, importato, letto, da verificare, verificato, non applicabile.
- Rilevazione di duplicati e documenti relativi ad anni diversi.
- Collegamento del documento a una o più voci, mantenendo la fonte originale.
- Nessun dato estratto viene confermato o usato per il riepilogo fiscale senza conferma dell'utente.
- Conservazione locale in un archivio IndexedDB dedicato, con esportazione/backup e cancellazione controllata da progettare.

### 5. Spese, detrazioni e deduzioni
Questionario guidato per individuare le spese potenzialmente rilevanti. Per ogni voce: domanda semplice, esempi, documenti probatori, periodo e intestatario. L'app non presume che una spesa sia detraibile: verifica requisiti, limiti e regole dell'anno prima di classificarla.

### 6. Confronto con la precompilata
L'utente accede direttamente al portale ufficiale con il proprio metodo di identità digitale. L'app fornisce una lista di controllo per confrontare i dati disponibili con documenti e risposte raccolti. Eventuali differenze sono mostrate come elementi da verificare, non corrette automaticamente.

### 7. Controllo finale
Riepilogo in linguaggio semplice:
- dati e documenti acquisiti;
- elementi mancanti;
- informazioni da confermare;
- possibili incongruenze o duplicati;
- punti che richiedono verifica sul portale ufficiale o con un professionista.
L'app non invia la dichiarazione. L'utente completa l'eventuale invio sul canale ufficiale e può importare ricevuta e protocollo nell'archivio.

## Interfaccia proposta
Un'unica schermata principale con:
- avanzamento del percorso;
- prossimo passo consigliato;
- documenti mancanti;
- redditi già inseriti;
- azione evidente «Continua».
Le singole schermate mostrano una domanda per volta. Evitare dashboard dense, codici fiscali non spiegati e lunghe liste tecniche.

## Dati e separazione tecnica
Progettare un modulo autonomo, senza riutilizzare o alterare gli archivi di turni e buste paga:
- `src/core/tax/tax-assistant-engine.mjs`
- `src/core/tax/tax-checklist.mjs`
- `src/core/tax/tax-document-archive.mjs`
- `src/core/tax/tax-return-workflow.mjs`
- `src/ui/tax-assistant-page.js`

Nomi e suddivisione sono indicativi fino alla verifica dell'architettura corrente. Archivio IndexedDB con database/store dedicati e schema versionato; nessuna migrazione o scrittura nei database esistenti.

## Fasi di realizzazione
1. Approvare il flusso e il linguaggio delle domande.
2. Mappare categorie reddituali, documenti e fonti ufficiali per l'annualità 2026/2027.
3. Definire schema dati e archivio locale isolato.
4. Realizzare prima il prototipo UI del percorso, senza collegarlo agli archivi esistenti.
5. Implementare lettura locale dei documenti e anteprima.
6. Aggiungere controlli e checklist per annualità, con test e verifica separata.
7. Integrare la voce in Consulente solo dopo test e approvazione.

## Fuori ambito
- Modificare turni, calendario, buste paga, consulente del lavoro o archivi già approvati.
- Automatizzare login SPID/CIE o memorizzare credenziali.
- Inviare dichiarazioni o operare al posto dell'utente sui portali.
- Usare Gemini o altri servizi AI esterni per leggere documenti.
- Calcolare imposte definitive senza regole ufficiali aggiornate e dati verificati.
