# Piano test sintetici — backup, ripristino e rollback legacy

Data: 2026-11-29  
Ambito: progettazione e copertura test; nessuna modifica runtime, nessun accesso a dati personali.

## Obiettivo e vincoli

Dimostrare, prima di qualsiasi migrazione, che il backup è completo rispetto al perimetro dichiarato, che i formati cifrati sono recuperabili con i segreti corretti, che input errati non alterano lo stato e che un ripristino interrotto non lascia una situazione parziale.

Tutti i casi devono usare fixture sintetiche generate nel test. Non leggere LocalStorage operativo, non importare file personali, non usare credenziali Firebase reali e non collegare i test alla pagina di produzione. I test di cifratura possono usare WebCrypto/Chromium con password e codici di recupero fittizi.

## Evidenze statiche di partenza

- Il backup JSON senza password serializza `params`, `profile`, `shifts` e `extra.quota/real/tpl/skills`.
- Il backup cifrato v3 usa AES-256-GCM, PBKDF2-HMAC-SHA256 e una chiave dati casuale avvolta separatamente con password e codice di recupero. Il flusso di creazione prova già a decifrare il contenitore con entrambi i segreti prima di scaricarlo.
- Il decoder conserva un percorso v2 (password) e seleziona v3 per `v === 3`.
- Il ripristino richiede `shifts` come array, ma filtra record incompleti, assegna ID mancanti e applica deduplicazione. Queste trasformazioni devono essere rese esplicite nel report e non devono eliminare dati senza consenso.
- Il rollback manuale della snackbar conserva soltanto `quota/real/tpl` tra gli extra; non conserva `skills` né `leavePayslip`. Il percorso catch non esegue un rollback esplicito dello stato già sostituito.
- Il payload di backup attuale non include `leavePayslip`, storico modifiche e archivio formazione separato. Non considerarli implicitamente coperti dal backup.

## Prerequisito architetturale per test affidabili

Estrarre le funzioni pure di serializzazione, cifratura/decifratura, validazione e preparazione del piano di ripristino in un modulo importabile senza inizializzare l'app, leggere/scrivere storage o montare UI. Separare poi:
1. **prepare**: parse, decifra, valida e produce un piano immutabile con conteggi/avvisi;
2. **commit**: applica il piano in un'unica operazione logica con snapshot completo e rollback;
3. **report**: riepiloga inclusioni, esclusioni, trasformazioni, record scartati e conflitti prima della conferma.

Non introdurre un test che importa `index.html` o esegue i listener di produzione come scorciatoia: l'inizializzazione della pagina ha effetti collaterali e rende il test fragile.

## Matrice di test prioritaria

| ID | Priorità | Scenario sintetico | Risultato richiesto |
|---|---|---|---|
| BKP-001 | P0 | Export plaintext con ogni sezione supportata | Manifest completo e schema/versione dichiarati; nessuna sezione persa in silenzio |
| BKP-002 | P0 | Sezioni extra assenti, vuote, nulle o di tipo errato | Distinzione tra “assente”, “vuoto” e “non valido”; nessun reset implicito |
| BKP-003 | P0 | v2 cifrato: password corretta/errata, payload alterato | Solo password corretta decifra; errore non modifica lo stato |
| BKP-004 | P0 | v3 cifrato: password corretta/errata | Password valida recupera il payload esatto; password errata non produce dati parziali |
| BKP-005 | P0 | v3 cifrato: codice recupero corretto/errato | Codice corretto recupera lo stesso payload della password; codice errato fallisce in modo indistinguibile e sicuro |
| BKP-006 | P0 | v2/v3 con IV, salt, wrapper, algoritmo o iterazioni malformati/fuori limite | Rifiuto prima di applicare qualsiasi dato; nessuna eccezione con segreti o payload nel messaggio |
| RST-001 | P0 | Restore valido con profilo, parametri, turni ed extra | Piano riepilogativo corretto; applicazione completa solo dopo conferma esplicita |
| RST-002 | P0 | Turni mancanti/corrotti, date invalide, ID duplicati o mancanti | Nessuna eliminazione o generazione ID silenziosa; elementi isolati e conteggiati, scelta esplicita |
| RST-003 | P0 | Errore in ciascun punto di scrittura/applicazione simulato | Rollback integrale di profilo, parametri, turni, skills, quote, mensili, modelli, snapshot ferie/permessi e storico interessato |
| RST-004 | P0 | Undo dopo ripristino riuscito | Ripristino esatto dello snapshot precedente, incluse tutte le sezioni; nessun riferimento mutabile condiviso |
| RST-005 | P0 | JSON malformato, file vuoto, formato sconosciuto o `shifts` non array | Rifiuto senza variazione di alcun dato o UI persistente |
| RST-006 | P0 | Restore ripetuto dello stesso file | Idempotenza definita e verificata; niente duplicati o mutazioni cumulative inattese |
| RST-007 | P0 | Stato locale con `leavePayslip`, restore del backup standard che omette il campo | Il campo assente non deve azzerare lo snapshot; se la policy prevede sostituzione, richiede scelta esplicita e anteprima |
| RST-008 | P0 | Restore con `extra` assente, `extra` vuoto e `extra` completo | I tre casi hanno semantica distinta e verificata; nessuna sovrascrittura implicita di skills, quote o modelli |
| RST-009 | P0 | Errore simulato dopo modifica in memoria, dopo salvataggio extra e dopo salvataggio turni | Ogni interruzione ripristina lo stato completo, inclusi skills e snapshot ferie/permessi, oppure il commit non diventa visibile |
| COV-001 | P0 | Confronto tra manifest del backup e dati supportati | Inclusioni/esclusioni esplicite per `leavePayslip`, storico, formazione separata e ogni store; nessuna promessa di backup completo se esclusi |
| COV-002 | P1 | Backup parziale con campo assente rispetto allo stato locale | Politica esplicita: preserva, sostituisce o chiede conferma; mai azzeramento implicito |
| SEC-001 | P0 | Alterazione ciphertext, tag, AAD o wrapper | Autenticazione GCM fallisce; nessun plaintext restituito o stato applicato |
| SEC-002 | P1 | Segreti, PIN/hash/salt e dati sensibili nei log/report/errori | Nessun segreto o valore personale nei messaggi, log o riepiloghi |
| SEC-003 | P1 | File molto grande, sezioni sovradimensionate, array oltre limiti | Limiti documentati e rifiuto controllato prima di allocazioni/applicazioni eccessive |
| COMP-001 | P1 | Backup v2 storico e v3 nuovo con fixture golden | Compatibilità documentata e mantenuta, oppure migrazione esplicita del formato |

### Casi aggiuntivi derivati dall'audit del 2026-11-29

Il ripristino attuale ricostruisce `leavePayslip` tramite `cleanX` anche quando il campo manca dal backup; il backup standard lo omette. Inoltre lo snapshot di annullamento non comprende `skills` e `leavePayslip`. I test RST-007/008/009 sono quindi gate P0, non semplici casi di regressione opzionali.

La pagina Core di anteprima usa al momento `inspectLegacyExport` e non passa un archivio a `inspectLegacyReconciliation`. La riconciliazione tra `extra.skills` e `tg_training_local_v1` va testata separatamente dall'importatore: non considerare il report dell'adapter visibile o approvato finché la UI non riceve esplicitamente l'archivio e non mostra gli esiti in modo minimizzato.

## Regole di implementazione e accettazione

- Ogni test deve verificare anche l'invariante **stato identico prima/dopo** in caso di errore, non soltanto la presenza di un messaggio.
- Le fixture devono includere tutte le sezioni, con valori sentinella univoci e sintetici, così da rilevare omissioni e contaminazioni tra sezioni.
- Per i test di rollback, iniettare un errore deterministico dopo ogni fase del commit; confrontare lo stato completo con una copia profonda iniziale.
- Per i test crittografici, verificare sia il recupero del payload sia l'assenza di modifiche allo stato in caso di password/codice errato o ciphertext alterato.
- I test non devono chiamare download reali, LocalStorage, IndexedDB operativo o endpoint esterni. Per il file input usare oggetti File sintetici in memoria.
- Il backup deve avere un manifest/versione di schema che elenchi le sezioni incluse e quelle escluse; un cambiamento del perimetro richiede aggiornamento delle fixture golden.
- Nessuna importazione verso DSM Core è autorizzata da questo piano: prima occorrono mapping canonico, revisione utente, quarantena e test separati per la destinazione.

## Sequenza consigliata

1. Estrarre il modulo puro e introdurre test unitari BKP/SEC su WebCrypto.
2. Implementare `prepare` e i test RST-001/002/005 senza scritture.
3. Implementare commit atomico/rollback e completare RST-003/004/006.
4. Definire il manifest e risolvere esplicitamente le sezioni escluse; completare COV-001/002.
5. Aggiungere fixture golden v2/v3 e integrare i test nel workflow Playwright.
6. Solo dopo esiti CI ripetibili, aggiornare la matrice di parità. Questo non costituisce approvazione alla fusione o al cutover.

## Stato

Piano statico derivato dall'ispezione del codice legacy e della suite attuale. I casi elencati non sono ancora implementati né eseguiti. Nessun backup reale è stato aperto, creato o ripristinato.
