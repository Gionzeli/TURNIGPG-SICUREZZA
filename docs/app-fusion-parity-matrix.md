# Matrice di parità funzionale — Legacy → DSM Core

Riferimento branch: `codex/employee-shift-date-range-query`
Commit base inventario: `92c4eaf9865b6a2f24538eb2809f02724b0b3abb`

Questa matrice è una prima ricognizione statica. “Core presente” significa che esistono repository/servizi o componenti di base, non che la UI completa sia migrata o pronta per gli utenti.

| Area | Runtime legacy | DSM Core / nuova struttura | Stato | Passo per la fusione |
|---|---|---|---|
| Avvio/PWA/offline | `index.html`, manifest, service worker | Non sostituito | Conservare avvio e offline; progettare nuova shell solo dopo inventario UI |
| Turni/calendario | UI e logica nel runtime legacy | `ShiftRepository`, `ShiftService`, `shift-page.js`; demo browser isolata con CRUD e teardown | Vertical slice locale verificata in demo; shell legacy non sostituita | Estendere test di parità su tipi/flag/calendario e definire il bridge di navigazione reversibile |
| Profilo e parametri paga | UI/calcoli legacy | `ProfileRepository`, `ProfileService` e schema parametri | Core dati parziale | Verificare tutte le variabili e formule, confrontare calcoli con fixture sintetiche |
| Assenze/ferie/permessi | Ferie/permessi da turni annuali + quote manuali; snapshot ferie/permessi da cedolino; malattia e riposi compensativi come tipi turno | `AbsenceService` gestisce intervalli ferie/permesso/malattia e riepiloghi di giorni calendario; nessun saldo/maturazione | Modello dati Core parziale e semanticamente diverso; nessuna parità saldo | Definire unità e fonte autorevole, calendario lavorativo, quote e maturazione, conversione legacy, sovrapposizioni e workflow; testare senza sovrascrivere saldi |
| Storico | Runtime legacy | Repository/service e UI storico/CSV | Componenti presenti | Verificare parità, formato export, filtri e contenuto sensibile |
| Impostazioni | Runtime legacy | `SettingsRepository` con limiti; nessun SettingsService allowlist/UI completa | Solo base dati | Definire allowlist e interfaccia; escludere segreti e dati personali non necessari |
| Account e identità | Login e account Firebase legacy | Account context/guard/lifecycle, Firebase adapter, bridge canonico | Integrazione predisposta ma non attivata | Non abilitare auth; verificare flusso di sessione in emulatori prima della migrazione |
| Collaboratori/inviti/ruoli | UI legacy e Firebase client | Membership service/UI inviti e policy backend; binding canonico UID↔Employee | Backend e UI inviti parziali; nessun roster manager autorizzato o collegamento attivo | Completare policy per ruolo/scope e UI solo dopo mapping e test; mantenere deny-by-default |
| Backup/export/import | JSON in chiaro e cifrato v3, restore legacy e CSV; backup non include tutto `X` | Adapter e riconciliazione read-only; job/quarantine senza esecuzione | Preview presente, restore legacy non transazionale e copertura backup incompleta | Inventariare ogni store/campo, correggere round-trip/rollback, validare tutto prima di mutare e testare fixture/restore atomici |
| Formazione/qualifiche | CRUD locale attestati/corsi/abilitazioni, date rilascio/scadenza, ente, ore, note e promemoria locali | `inspectLegacyExtras` anteprima read-only e quarantine; nessun repository/service/UI Core dedicato | Dati riconosciuti in anteprima, non migrati; nessuna parità funzionale | Validare date/ore/tipi, provenienza e privacy note, scadenze e notifiche; creare modello/servizio/UI Core e test prima dell'importazione |
| OCR/documenti/AI locale | Script bootstrap e reader/AI locali; asset dichiarati incompleti | Non è stata individuata una sostituzione Core completa | Legacy/feature limitata | Inventario moduli, asset e stato reale; mantenere offline e senza servizi remoti |
| Busta paga/cedolino | Calcolo mensile, previsione, import OCR e alias locali; formula legacy dettagliata sotto | `ProfileService` conserva parametri/profile, ma nessun motore payroll Core né DTO/endpoint payroll | Legacy-only; Core contiene solo storage parametri incompleto rispetto al legacy | Specificare contratto e unità dei parametri, isolare formule, costruire fixture di riferimento e test di parità prima di portare UI o dati payroll |
| Condivisione/QR/notifiche | Funzioni runtime legacy | Non è stata verificata parità Core | Da inventariare | Catalogare modalità e permessi; non trasferire credenziali o dati sensibili nei link |
| Tema/accessibilità/UI mobile | UI legacy | Nessuna shell Core sostitutiva confermata | Legacy mantenuto | Portare design system e accessibilità dopo shell e navigazione |

## Audit tecnico del calcolo busta paga legacy

File di riferimento: `index.html` (funzioni `mergeTurni`, `dailyOvertimeMap`, `calc`, `render` e forecast). Verifica statica del codice, senza esecuzione su dati personali.

### Formula e regole rilevate

- **Fisso mensile:** somma `paga_base + scatti + altre_fisse`, conteggiata una volta nel mese.
- **Accorpamento turni:** `mergeTurni` raggruppa turni lavorativi con stessa data, tipo e orari, sommando ore e unendo flag/postazioni. Il raggruppamento ignora la postazione come chiave; la parità deve preservare questa regola o decidere esplicitamente se correggerla.
- **Straordinario giornaliero:** per ogni data assegna fino a `min(7.25, ore_turno)` ore ordinarie; nel riposo lavorato assegna zero ordinarie, quindi tutte le ore diventano straordinarie.
- **Tariffa straordinario:** usa `straordinario_ora` se maggiore di zero; altrimenti `(fisso / (ore_mensili || 173)) * (1 + straordinario_perc / 100)`.
- **Indennità:** importo fisso per turno notturno e piantonato; importo orario domenica/festivo; importo fisso per riposo non goduto o tipo `turno_riposo`. Le condizioni possono sommarsi sullo stesso turno.
- **Lordo:** fisso + straordinario + indennità.
- **Trattenute stimate:** INPS percentuale sul lordo; IRPEF percentuale sul lordo meno INPS, con minimo imponibile zero; poi sindacato, cessione e altre trattenute fisse. Netto limitato inferiormente a zero.
- **Buoni pasto:** massimo uno per data con almeno un turno lavorativo marcato; mostrati separatamente e non sommati al netto.
- **Previsione mensile:** variabile maturato + turni futuri registrati + proiezione lineare del variabile medio per giorno trascorso sui giorni rimanenti senza turni registrati; fisso conteggiato una volta.

### Gap e rischi di parità

1. Il Core `ProfileService` ammette 17 parametri economici ma non include `payroll_aliases`, né il Core contiene un servizio di calcolo equivalente.
2. La previsione legacy è una stima semplificata; non equivale a un calcolo fiscale/contributivo ufficiale e usa un'aliquota IRPEF effettiva piatta, non scaglioni/detrazioni/conguagli.
3. Le regole di accorpamento, pairing 12h e straordinario giornaliero devono essere verificate con casi limite. Il pairing 12h è usato per la presentazione/contatori, mentre la logica di straordinario usa la mappa giornaliera.
4. Le flag notturno/festivo possono essere inserite o calcolate in momenti diversi; occorre testare cambio data, turno notturno oltre mezzanotte, festività mobili e sovrapposizioni.
5. Aliquote, maggiorazioni e valori sono personali e contrattuali: non introdurre default fiscali o contrattuali universali e non importare esempi dimostrativi come dati reali.
6. Il D-02 approvato riguarda una vista limitata dei compensi propri, non autorizza il trasferimento nel Core di trattenute, cedolino completo o export payroll.

### Set minimo di fixture sintetiche prima di implementare

- turno ordinario 7,25 ore; turno 8 ore; turno 12 ore; turno riposo lavorato;
- due postazioni con stessi orari nella stessa data; due turni distinti nella stessa giornata;
- notturno che attraversa mezzanotte; domenica e festività fissa/mobile; flag sovrapposti (notturno + piantonato + festivo);
- buono pasto su più segmenti nella stessa data e su date diverse;
- tariffa straordinario esplicita e tariffa derivata; ore mensili zero (fallback 173);
- aliquote zero, INPS e IRPEF non zero, trattenute fisse e netto a zero;
- mese corrente con soli turni passati, futuri, giorni non pianificati e nessun giorno trascorso;
- dati incompleti o duplicati e valori decimali/arrotondamenti.

Per ogni fixture salvare input, output atteso del legacy e confronto con il futuro motore Core. Non usare dati di cedolini reali in CI. Nessun calcolo payroll va esposto a utenti o sincronizzato finché mapping, D-02 e test dedicati non sono chiusi.

## Audit tecnico ferie, permessi e assenze — confronto legacy/Core

### Comportamento rilevato nel legacy (`index.html`)

- Le categorie giornaliere comprendono `ferie`, `permesso`, `malattia`, `riposo` e `riposo_compensativo`; sono registrazioni sul calendario/turni, non un motore di workflow HR.
- Il riepilogo annuale conta le registrazioni di tipo `ferie` come giorni utilizzati. Non calcola maturazione mensile, ratei, anzianità, part-time, festività o giorni lavorativi.
- I permessi usati sono la somma di `hours` sui record `permesso`; i record senza ore vengono esclusi e segnalati.
- Le quote annuali spettanti (`X.quota.ferie`, `X.quota.perm`) sono inserite manualmente e salvate nel profilo extra locale. Il residuo mostrato è quota manuale meno utilizzo registrato, limitato a zero nella barra grafica.
- Il parser del cedolino può importare separatamente maturate/godute/residue ferie (giorni) e permessi (ore), conservandoli in `X.leavePayslip` con timestamp. Questi valori sono presentati come snapshot e non aggiornano quote, turni o calcoli dei residui.
- Malattia e riposo compensativo sono categorie registrabili, ma il riepilogo ferie/permessi non attribuisce loro un saldo o una maturazione.

### Comportamento rilevato nel Core

- `AbsenceService` accetta solo `ferie`, `permesso`, `malattia` e solo i campi `kind`, `startDate`, `endDate`.
- `summarizeRange` conta giorni di calendario inclusivi per categoria, limita i record all'intervallo richiesto e segnala le sovrapposizioni; non distingue giorni lavorativi, festività, part-time, ore di permesso o quote individuali.
- I test browser `ABS-001/ABS-002` coprono CRUD, audit, persistenza, isolamento account, date bisestili, date con anno inferiore a 0100, intervalli invalidi, revisioni obsolete e riepilogo/sovrapposizioni. Non verificano maturazione o saldo contrattuale.
- Non emerge nel servizio un modello per quote, ratei, snapshot da cedolino, riposi compensativi o stati richiesta (pending/approved/rejected).

### Gap da non nascondere nella fusione

1. **Unità diverse:** legacy usa giorni registrati per ferie e ore per permessi; Core restituisce giorni di calendario inclusivi per entrambe le categorie.
2. **Maturazione assente:** nessuno dei due modelli osservati implementa un motore affidabile di maturazione contrattuale; la quota legacy è manuale e lo snapshot cedolino è una fonte distinta.
3. **Doppio conteggio:** legacy conta record-giorno, non date uniche; duplicati possono gonfiare il consumo. Core calcola giorni unici per categoria ma segnala soltanto sovrapposizioni, non le impedisce.
4. **Calendario:** il Core non esclude weekend/festività e non conosce il calendario lavorativo individuale. Non convertire automaticamente giorni di calendario in giorni ferie.
5. **Permessi:** il Core non ha una quantità oraria; non è possibile mappare un permesso orario legacy in modo fedele usando soltanto un intervallo di date.
6. **Categorie e stati:** il riposo compensativo non è una categoria AbsenceService; il servizio non modella richieste o approvazioni. Le assenze sanitarie e le relative motivazioni restano fuori da viste e DTO ordinari.
7. **Fonti discordanti:** quota manuale, consumo ricostruito dal calendario e snapshot del cedolino devono rimanere tre fonti distinte con data/provenienza; nessuna deve sovrascrivere automaticamente le altre.

### Gate prima di migrare o implementare

- Definire per ciascun tipo unità (giorni lavorativi, giorni calendario, ore), calendario, arrotondamento e regola di consumo.
- Definire fonte autorevole del saldo iniziale, data di efficacia, storicizzazione e gestione delle rettifiche.
- Decidere maturazione per contratto/part-time/anzianità solo sulla base di regole verificate e versionate; niente formule universali.
- Definire il trattamento di duplicati, sovrapposizioni, mezze giornate, permessi orari, festività e trasferimenti tra anni.
- Progettare DTO e workflow con campi minimi, senza motivazioni sanitarie; autorizzazioni e approvazioni manageriali restano bloccate dai gate D-03/D-05.
- Preparare fixture sintetiche con saldi iniziali separati, consumo per date/ore, duplicati, sovrapposizioni, anno bisestile, fine anno e rettifiche; confrontare output legacy e Core prima di qualsiasi import.

Non è stata modificata logica runtime, non sono stati importati dati personali e non è stata eseguita una migrazione di saldi.

## Audit tecnico backup, ripristino e riconciliazione — legacy/Core

### Backup legacy: copertura effettiva

I due pulsanti di backup (`index.html`) serializzano `params`, `profile`, `shifts` e solo una selezione di `extra`: `quota`, `real`, `tpl`, `skills`. Il backup cifrato v3 usa lo stesso payload. L'oggetto locale `X` contiene anche `leavePayslip`, quindi lo snapshot cedolino ferie/permessi non è incluso in questi due backup. Lo storico modifiche e la chiave separata `tg_training_local_v1` non sono inclusi nel payload principale, benché l'archivio read-only sappia riconoscere chiavi separate.

La cifratura v3 usa AES-256-GCM con chiave dati casuale, chiavi di wrapping derivate da password/codice di recupero via PBKDF2-HMAC-SHA256 e autenticazione dei dati tramite AAD. Il codice di recupero è mostrato all'utente una sola volta. Il vecchio formato v2 è ancora decifrabile; l'adapter di inventario riconosce i contenitori cifrati ma non li decifra.

### Ripristino legacy: rischi osservati

- Il restore richiede soltanto che `shifts` sia un array; quindi non applica in modo uniforme la validazione approfondita dell'adapter read-only prima di mutare lo stato.
- Filtra silenziosamente gli elementi turno privi di `date` o `type`, assegna valori predefiniti e richiama `dedupe(true)`: dati scartati o accorpati possono non essere evidenziati in un report completo.
- Aggiorna parametri, profilo, turni ed extra in memoria e poi scrive su LocalStorage. Non emerge una fase di staging con validazione completa e commit atomico di tutti gli store.
- Il ripristino degli extra chiama `cleanX` sul sottoinsieme presente. Se il backup non contiene `leavePayslip`, il valore locale può essere azzerato; il payload attuale non lo esporta.
- Il rollback offerto tramite azione dello snackbar ripristina `params`, `profile`, `shifts` e soltanto `quota/real/tpl` di `X`: non ripristina `skills` né `leavePayslip`. Non è un rollback completo.
- Se si verifica un errore dopo alcune mutazioni ma prima del completamento, il catch mostra un messaggio ma non ripristina esplicitamente lo snapshot precedente. La gestione errori non equivale a transazione atomica.
- Il backup JSON senza password contiene dati personali e contrattuali leggibili: va trattato come documento sensibile, non caricato su servizi terzi o condiviso senza consapevolezza.

### Core: stato e limiti

- `inspectLegacyExport`, `inspectLegacyArchive` e `inspectLegacyReconciliation` sono funzioni di analisi in memoria/read-only. La riconciliazione confronta differenze profilo/extra, ID turno, firme dei record e possibili duplicati; non sceglie una fonte vincente e non produce un piano di scrittura.
- `legacy-migration-page.js` visualizza conteggi e warning e dichiara che non esegue scritture nel database.
- `MigrationJobRepository` e `QuarantineRepository` persistono metadati minimali e stati controllati, ma non implementano il trasferimento effettivo, la risoluzione/release dei dati o una transazione multi-store. Il rilascio dalla quarantena è esplicitamente bloccato.
- L'inventario archivio riconosce le chiavi LocalStorage principali, le copie pre-backup, le chiavi per-utente, lo storico e la formazione separata; per i backup cifrati registra solo versione/contenitore e non può valutarne il contenuto senza decifratura.

### Verifica della copertura test esistente (ispezione statica)

Nel file `tests/browser/database-core.test.js` sono presenti fixture sintetiche per:

- `LEGACY-006/007/008`: parsing extra, quote, valori mensili, modelli, skills, snapshot ferie/permessi e mancata esposizione di PIN/salt; quarantena di record formazione senza titolo.
- `LEGACY-009/010`: inventario read-only di chiavi LocalStorage, backup precedenti, chiavi per-utente, storico e formazione separata; riconoscimento del contenitore cifrato v3 senza decifrarlo.
- `LEGACY-011/012/013` e `LEGACY-019/020/021/022`: copie identiche, ID discordanti, possibili duplicati con/senza ID e record non validi.
- `LEGACY-014/015) e `LEGACY-023/024/026`: anteprima export non cifrato, differenze nei dati extra, campi mancanti e parametri/profilo discordanti.
- `LEGACY-025/027/028`: conteggio quarantena, blocco import automatico e minimizzazione degli errori rispetto a etichette potenzialmente personali.
- `DB-009A/C/D` e `QUAR-001`: isolamento account, persistenza di job/quarantena e transizioni consentite.

**Copertura mancante confermata dalla suite e dal suo README:** nessun test end-to-end di generazione backup legacy, round-trip cifrato v2/v3, decifratura password/codice di recupero, restore del backup nell'app legacy, rollback completo, errore simulato tra scritture, ripristino di `leavePayslip` e di tutti gli extra, idempotenza di un import, o migrazione effettiva verso Core. Il README dichiara esplicitamente che backup, cifratura e migrazione non sono coperti. Le fixture di parsing e riconciliazione non colmano questi gap.

Nota di precisione: `inspectLegacyExtras` riconosce e restituisce una rappresentazione minimizzata di `leavePayslip`, e il test LEGACY-006 ne verifica il parsing. Questo non significa che il pulsante backup lo serializzi: il payload dei pulsanti legacy include soltanto `quota/real/tpl/skills` dentro `extra`, quindi il dato resta fuori dal backup prodotto. La lacuna riguarda il round-trip del backup, non il parser read-only.

Questa verifica è una lettura statica dei test e del README: **non è stata eseguita la suite in questa sessione** e non viene dichiarato alcun nuovo esito PASS/FAIL.

### Gate obbligatori prima di qualsiasi migrazione

1. Definire un manifest di copertura versionato: ogni chiave/store legacy, ogni campo, cardinalità, fonte, sensibilità, destinazione Core e trattamento (migrare, mantenere locale, ignorare motivatamente, quarantena).
2. Includere o escludere esplicitamente `leavePayslip`, storico, formazione legacy separata e ogni dato `X`; backup e restore devono avere round-trip completo o dichiarare chiaramente i dati esclusi.
3. Implementare restore in due fasi: parsing/validazione e preview senza mutazioni; poi applicazione atomica con checkpoint/rollback completo di tutti gli store, inclusi extra e skills.
4. Nessuna eliminazione silenziosa: ogni record scartato, normalizzato, accorpato o duplicato deve comparire nel report con fonte e motivo.
5. Definire regole per backup parziali: un campo assente non deve azzerare automaticamente dati locali; richiedere scelta esplicita tra sostituzione completa e merge selettivo.
6. Riconciliare più snapshot senza assumere che il più recente sia autorevole; conflitti di profilo/parametri e turni con ID diversi richiedono revisione.
7. Testare con fixture sintetiche: backup v2/v3 cifrati, password/codice errati, JSON troncato, sezioni mancanti, extra sconosciuti, 0/1/200/201 skills, duplicati intra/inter fonte, leavePayslip presente/assente, errore simulato a ogni fase, rollback completo e ripetizione idempotente.
8. Prima di importare dati reali, fornire all'utente riepilogo leggibile, backup originale conservato, consenso esplicito e piano di ripristino verificato.

L'audit è statico sul codice del branch. Non sono stati generati backup reali, non sono stati decifrati file utente, non è stato eseguito restore o import, e non sono state modificate funzioni runtime.

## Audit tecnico formazione, attestati e qualifiche — legacy/Core

### Funzioni presenti nel legacy (`index.html`)

- La schermata Skill supporta i tipi Attestato, Corso, Qualifica, Abilitazione, Certificazione e Altro.
- Campi: titolo obbligatorio (max 100), ente/organizzatore (max 100), data rilascio, data scadenza, durata in ore non negativa e note (max 500).
- CRUD locale: creazione, modifica e cancellazione; limite di 200 record nella struttura `X.skills`.
- Visualizza stato in base alla scadenza: non indicata, scaduta, oggi, entro 30 giorni o valida; ordinamento per data di scadenza.
- Promemoria a 30 giorni, 7 giorni, il giorno della scadenza e dopo la scadenza. Le notifiche sono controllate all'apertura e al ritorno in primo piano; non sono pianificate in background e non sono garantite se l'app resta chiusa.
- Lettura formazione tramite OCR/parser locale con anteprima e conferma; salva solo dopo conferma esplicita. Gli asset/runtime AI non inclusi restano un limite operativo.
- Backup JSON normale e cifrato include `extra.skills`; la chiave legacy `tg_training_local_v1` viene riconciliata come corsi legacy evitando duplicati tramite ID derivato.

### Adapter Core di migrazione

- `src/core/legacy/legacy-read-adapter.js` espone `inspectLegacyExtras` e `inspectLegacyArchive` in modalità read-only; riconosce skills e restituisce record pronti/quarantena, ma non scrive nel database.
- Per le skills verifica la presenza di un titolo testuale non vuoto, limita lunghezze e quantità e normalizza alcuni campi. Record senza titolo finiscono in quarantena.
- Le date sono controllate con un pattern ISO superficiale, non con validazione del giorno reale; ore non numeriche/negative sono normalizzate a zero invece di essere sempre messe in quarantena. Tipo, coerenza rilascio/scadenza e note non hanno ancora una validazione semantica completa.
- L'adapter non restituisce PIN/hash/salt; la presenza di materiale credenziale produce un warning e non viene importato.
- La quarantena accetta `skill` come tipo, ma ciò non equivale a un flusso di importazione o a una UI di revisione completa per i dati formazione.

### Gap e rischi prima della parità

1. **Nessun Core operativo:** nell'albero `src/core/services`, `src/core/repositories` e `src/ui` non è presente un servizio, repository o pagina Skill dedicata.
2. **Validazione date insufficiente nell'adapter:** una stringa come data formalmente ISO ma impossibile può superare il controllo regex; servono date reali, anni limite e regola expiry >= date.
3. **Normalizzazione distruttiva:** ore malformate possono diventare zero e perdere l'indicazione di dato non attendibile; meglio quarantena con codice motivazione.
4. **Identità e duplicati:** l'ID derivato per `tg_training_local_v1` e l'ID del record `extra.skills` devono essere riconciliati con regole esplicite; titolo/ente/data non bastano da soli per deduplicare certificazioni ricorrenti.
5. **Scadenze:** i promemoria dipendono dall'apertura/visibilità dell'app; non promettere notifiche in background. Le chiavi di deduplica notifiche sono locali e non costituiscono audit server.
6. **Privacy:** note libere possono contenere dati non necessari o sensibili; OCR può leggere documenti con dati personali. Conservare solo i campi necessari, non inviare immagini o testo a servizi remoti e non includere note in roster o export non autorizzati.
7. **Provenienza:** distinguere inserimento manuale, OCR confermato, backup legacy e archivio training locale; conservare fonte e data di importazione per ogni record.

### Gate e fixture sintetiche

- Definire schema Core allowlistato: tipo, titolo, ente, data rilascio, scadenza, ore, note minimizzate, fonte/provenienza e revision.
- Validare date calendario reali (incluso 29 febbraio), data futura/assente ammessa, expiry precedente al rilascio, stringhe malformate, ore decimali/negative/non numeriche e limiti massimi.
- Testare tutti i tipi, record senza titolo, 200/201 elementi, ID duplicati, stessa certificazione rinnovata, record legacy `tg_training_local_v1`, campi extra e credenziali legacy.
- Testare scadenze a -1, 0, 7, 30 e 31 giorni, cambio fuso/orario e ritorno in primo piano; documentare il limite no-background.
- Verificare che backup/restore e rollback includano l'intero insieme extra, senza perdita di skills o snapshot; nessun dato reale nei test.
- Non sincronizzare note o documenti OCR e non esporre formazione nel roster manager finché campi e permessi non sono approvati.

L'audit è statico: nessun OCR è stato eseguito su documenti reali, nessun record è stato importato e nessuna logica runtime è stata modificata.

## Stato verificato — vertical slice e dominio Employee

- **Turni Core:** `src/ui/shift-page.js` è montata nella demo browser isolata con `ShiftService`; il test sintetico crea un turno, ne verifica la comparsa e lo elimina. Il runner Playwright ora asserisce esplicitamente `data-shift-smoke-result="pass"`.
- **CI browser:** commit `8e69c28bd3f4acbfa78a2be91c345af07fa55961` — workflow `indexeddb-browser-tests` concluso con successo il 2026-11-29. La verifica riguarda la suite browser/IndexedDB, non certifica l'intera applicazione.
- **D-01 self employment profile:** mapper DTO, loader Firestore server-side, callable handler e test Emulator sintetici sono presenti. Il percorso `accounts/{accountId}/employees/{employeeId}/employmentProfiles/current` risulta approvato nella decisione specifica `dsm-d01-employment-profile-self-read-implementation-2026-11-27.md`, che integra la decisione Firestore generale. Restano aperti provenienza/verifica dei valori, semantica temporale/versionamento e display label; niente wiring UI, migrazione o produzione.
- **D-03 roster manager:** la policy approva in principio una proiezione minima, ma `membership-policy.js` modella il manager soltanto con scope `site` e non assegna una permission dedicata al roster Employee. `authorizeResource()` verifica il contenimento organizzativo, non concede accesso al profilo. Non risultano callable/UI roster. Va ancora deciso se l'idoneità sia limitata al site o includa department (oggi non modellato per il ruolo manager), oltre al mapping dei campi e ai test Emulator negativi. Nessun endpoint o UI roster è pronto.
- **D-02 self compensation:** la policy approva soltanto una lettura limitata dei compensi propri (base, straordinari, maggiorazioni e indennità con relative decorrenze). Nel Core esaminato non è presente una permission payroll in `membership-policy.js`, né la matrice attesta DTO/callable payroll: nessun accesso è quindi esposto. Restano da mappare schema, unità/periodi, permission self, loader/callable e test Emulator. Cedolino completo, trattenute, IBAN, export, scritture, cache offline e accesso manageriale restano esclusi.
- **Payroll e assenze sanitarie:** restano separati e deny-by-default; nessun dato retributivo o sanitario va aggiunto alla vista Employee ordinaria.

Questi punti distinguono componenti presenti, test sintetici e funzionalità effettivamente abilitate. Nessuna callable Employee viene collegata al client Firebase reale in questa fase.

## Verifica dei confini Employee — stato del backend

Ricognizione statica di `functions/src/membership/` e dei test Emulator:

- **Self shift:** esiste un callable per il dipendente autenticato, con binding UID↔Employee, placement canonico per data e DTO allowlist. La lettura per intervallo ha un test Emulator che verifica anche il limite dei risultati e l'assenza di campi payroll, sanitari e audit nella risposta.
- **Self employment profile D-01:** mapper, loader, handler callable e permission `dsm:employee:employment-profile:read:self` per `member` sono presenti. Il percorso `accounts/{accountId}/employees/{employeeId}/employmentProfiles/current` è approvato dalla decisione D-01 specifica del 2026-11-27, come integrazione della tabella storage generale. Restano aperti provenienza/verifica dei valori, semantica temporale/versionamento e display label. Codice isolato: non collegarlo alla UI né attivarlo per utenti prima dei gate residui e dei test end-to-end.
- **Permessi membership correnti:** `membership-policy.js` assegna al ruolo `member` i permessi self shift e `dsm:employee:employment-profile:read:self`; manager e admin non ricevono permessi Employee-domain equivalenti. Il ruolo non sostituisce comunque il binding individuale né la verifica di placement.
- **Manager shift D-04:** la policy membership assegna i permessi shift solo al dipendente (`read/propose/decide:self`); l'adapter Firestore controlla ruolo `member`, binding UID↔Employee e placement per data, e nega l'accesso delegated manager/admin. Le callable `proposeOwnEmployeeShiftChanges`, `approveOwnEmployeeShiftProposal` e `rejectOwnEmployeeShiftProposal` sono un workflow self-service: `proposerUid` e binding devono coincidere con il dipendente che decide, quindi non implementano l'approvazione indipendente di una proposta manageriale né la lettura del calendario di squadra. Non risultano permessi manager dedicati né workflow D-04 completo. Sono ancora da definire manager/approver eleggibili, scope (manager oggi site-only), campi e tipi di modifica, quorum, notifiche/scadenza, revisioni e audit. Nessun endpoint manageriale è pronto o autorizzato.
- **Manager absence D-05:** `createManagerAbsenceAvailabilityService` è solo una base tecnica con authorizer esterno iniettato: richiede che questo verifichi identità, membership attiva/revocata, permesso dedicato e placement sull'intero intervallo. La policy membership non concede oggi un permesso Employee absence ai manager; `absence:read:availability` è soltanto il valore passato al callback, non un'autorizzazione canonica. Il servizio restituisce intervalli di indisponibilità e audit minimizzato, ma non lo stato `pending/approved/rejected` richiesto dalla decisione B. Test con authorizer sintetico non dimostra l'integrazione reale. Mancano callable end-to-end, DTO allowlist con stato workflow e test Emulator negativi completi: non è una feature pronta.
- **Audit read D-06:** il Core scrive metadati audit server-side in collezioni distinte (`organizationAudit`, `employeeAudit`, `membershipAudit`), in genere atomicamente con l'operazione; nel catalogo callable esaminato non emerge una callable di lettura/ricerca/export audit e la membership policy non assegna un permesso audit-read dedicato. Le scritture `tx.create` non provano immutabilità contro privilegi Admin né integrità crittografica/retention. I log non sono una feature consultabile: servono tassonomia e DTO allowlist, ruoli/scope, pseudonimizzazione, governance retention, separazione dei compiti, audit degli accessi e test anti-tampering/cross-scope.
- **Export D-07:** la UI Core contiene `history-page.js` con export CSV locale degli eventi caricati da `HistoryService` (DTO con data, etichette generiche, descrizione fissa e revisione; senza payload/ID nel CSV e con escaping anti-formula). Non applica però una permission export backend distinta, audit request/completion o limiti server-side verificati; i dati provengono dal repository locale. Quindi non dimostra conformità D-07. Il legacy mantiene backup/export; il bridge attuale analizza backup in sola lettura senza import. Nell'entrypoint Firebase non risultano callable export/report; compensi, assenze e audit non hanno export protetto. Specificare se e a quali condizioni mantenere il CSV locale, e completare ruoli/scope/campi/finalità/limiti/delivery/retention e test prima di qualsiasi export protetto.
- **Roster manager D-03:** non è stata trovata una callable/UI di roster Employee. La decisione resta bloccata dal mapping dei campi, dai ruoli eleggibili e dallo scope canonico.

I test Emulator presenti nel repository non sono da confondere con un'esecuzione CI appena completata: la CI indexeddb-browser-tests citata sopra verifica la demo browser e IndexedDB, non esegue automaticamente l'intera suite Firebase Emulator backend.

## Dipendenze trasversali D-01–D-07

La verifica congiunta distingue policy approvate, primitive già presenti e funzionalità non ancora autorizzate. Le dipendenze condivise sono:

- **Identità e ownership:** token verificato con revocation checking, membership canonica attiva e binding UID↔Employee sono prerequisiti per ogni endpoint Employee. Il binding self non autorizza accesso manageriale.
- **Ruoli e scope:** D-03, D-04, D-05 e D-06 richiedono un modello esplicito di manager eleggibili e scope per risorsa/data. Oggi il manager è site-scoped; non va inferito un department-scope né un permesso Employee dal solo ruolo organizzativo.
- **Placement storico e lifecycle:** turni, assenze e audit devono risolvere la collocazione valida alla data dell'evento/risorsa e considerare trasferimenti, revoche e archiviazioni. La membership corrente da sola non basta per gli accessi storici.
- **Workflow e audit:** D-04 richiede approvatore indipendente e mutazione atomica con revisione; D-05 richiede stato workflow; D-06 richiede lettura minimizzata e audit dell'accesso. Le scritture audit esistenti sono primitive, non un servizio completo di consultazione o garanzia di integrità.
- **Export:** D-07 dipende da permission e DTO per dominio, scope server-side, limiti, consegna/retention e audit request/completion. L'export CSV locale dello storico non soddisfa questi requisiti e non deve diventare implicitamente un export di altri domini.

**Ordine tecnico prudente (non costituisce autorizzazione):** (1) chiudere mapping e lifecycle dei dati; (2) definire e testare il modello manager/approver e scope; (3) completare separatamente i DTO/endpoint D-03–D-05 con test negativi Emulator; (4) definire governance e lettura audit D-06; (5) solo dopo, progettare export D-07 che dipendono da permessi e audit già funzionanti. D-01 e D-02 restano verticali self-service separati e non devono essere prerequisiti impliciti per accesso manageriale.

## Verifiche statiche dei test esistenti

Nel file `tests/browser/database-core.test.js` sono presenti casi dedicati:
- DB-007 — persistenza turno dopo riapertura del database.
- SVC-001–003 — normalizzazione, rifiuto dati invalidi e update profilo con revisione.
- SVC-004–005 — turno valido normalizzato e rifiuto data/orario/flag invalidi.
- SVC-005A — date con anni inferiori a 0100.
- SVC-006 — conflitto revisione update turno.
- SVC-009 — intervalli incompleti o durata zero rifiutati.
- SVC-011 — turno notturno con passaggio a mezzanotte.
- SVC-012–013 — validazione ore e campi sconosciuti.
- HIST-000 — eventi profilo e turno registrati automaticamente.

Sono **inventariati dal codice**, non eseguiti in questo aggiornamento. Per l'esito CI della demo turni vedere la sezione “Stato verificato”; non estendere quell'esito ai test Emulator backend o all'intera matrice.

## Decisioni operative

1. Il runtime legacy resta la fonte di riferimento funzionale finché i test di parità non dimostrano equivalenza.
2. Il DSM Core è il target architetturale, ma i servizi dati presenti non implicano una UI pronta.
3. Il primo collegamento deve essere reversibile e isolato; non sostituire l'entry point.
4. Le migrazioni dati restano preview/reconciliation-only; import automatico e cancellazioni sono esclusi.
5. Le formule paga e le funzionalità documentali non vengono dichiarate migrate finché non hanno test dedicati.
6. La seconda app da fondere non è identificata in questo repository: serve il suo repository o un export/versione sorgente. Questo blocco non impedisce la progressione legacy → DSM Core sul repository attuale.

## Sequenza implementativa suggerita

- **Fase A — Baseline**: fixture sintetiche per turni, profili, assenze e storico; test di parità del comportamento legacy.
- **Fase B — Shell/Core bridge**: avvio isolato DSM Core e una prima vista di prova senza scritture sul runtime legacy.
- **Fase C — Vertical slice**: una funzione turni end-to-end su repository/service Core, test CRUD e confronto risultati.
- **Fase D — Espansione**: profilo/calcoli, assenze, storico e impostazioni con feature flag e rollback.
- **Fase E — Migrazione dati**: riconciliazione, checkpoint, quarantena, report di esito; solo futura autorizzazione esplicita per import.
- **Fase F — Cutover**: solo quando la parità e le autorizzazioni sono verificate; fuori scope di questo branch senza autorizzazione.

## Non autorizzato / non eseguito

Nessuna modifica a main, merge, deploy, pubblicazione, account reali, auth canonica, Firebase reale o dati personali.

### D-01 — gate residui del profilo lavorativo

La collocazione `accounts/{accountId}/employees/{employeeId}/employmentProfiles/current` è approvata dalla decisione D-01 specifica del 2026-11-27 (`dsm-d01-employment-profile-self-read-implementation-2026-11-27.md`), che integra la decisione storage generale. La decisione autorizza il documento `current` con `schemaVersion`, `revision`, stato e i cinque campi D-01; non autorizza da sola la veridicità dei valori né uno storico dei termini. Restano da definire provenienza e verifica manuale, semantica/versionamento di `effectiveDate` e display label canonico. Nessun wiring UI, migrazione o uso in produzione finché i gate residui non sono chiusi.


### Verifica formazione separata — inventario e quarantena

La chiave separata `tg_training_local_v1` viene analizzata senza normalizzazioni distruttive:
- Le voci oltre 200 sono conteggiate singolarmente in quarantena.
- Titolo, provider e campi testuali opzionali sono controllati per tipo e lunghezza.
- Date impossibili, ore non numeriche/negative/fuori limite e campi non mappati portano la singola voce in quarantena.
- Il report espone solo indice e motivo; non restituisce il record grezzo né i campi sconosciuti.
- Una data presente ma impossibile non viene trasformata in stringa vuota.

Il test sintetico `LEGACY-029` copre data impossibile, ore testuali, campo sconosciuto e superamento del limite. L'inventario rimane read-only: non importa né unisce la formazione separata con `extra.skills`. Deduplicazione e provenienza tra le due fonti restano da definire prima di un trasferimento.

### Verifica copertura del backup standard — domini esclusi esplicitamente

L'analisi di `inspectLegacyExport` conferma che un JSON formalmente valido non rappresenta tutti i dati locali:

- Il payload standard include `params`, `profile`, `shifts` e le sezioni extra selezionate (`quota`, `real`, `tpl`, `skills`).
- Lo snapshot `leavePayslip` non è incluso nel payload standard.
- Lo storico `tg_change_history_v1` e la chiave separata `tg_training_local_v1` richiedono un inventario distinto.
- Sezioni principali mancanti, sotto-sezioni extra mancanti e campi top-level sconosciuti sono esposti in un manifest di copertura.
- La copertura complessiva è marcata incompleta quando esistono domini esclusi, anche se le sezioni presenti superano i controlli preliminari.

La UI mostra le esclusioni e non dichiara completa l'anteprima standard. I test sintetici `LEGACY-014B` e Playwright verificano sezioni mancanti ed esclusioni note. Resta un processo read-only: non recupera, decifra, unisce o importa i domini separati.

### Audit tecnico dell'adapter di migrazione — limiti di validazione e rischio di perdita silenziosa

L'ispezione statica di `src/core/legacy/legacy-read-adapter.js`, `src/ui/legacy-migration-page.js` e dei test browser rileva i seguenti punti:

1. **Limiti con troncamento non segnalato:** `inspectLegacyExtras` esamina `tpl.slice(0, 12)` e `skills.slice(0, 200)`. Gli elementi oltre soglia non vengono conteggiati, messi in quarantena o accompagnati da un warning. Il riepilogo può quindi rappresentare solo un sottoinsieme del file senza dichiararlo.
2. **Date formazione validate superficialmente:** `date` ed `expiry` sono accettate con una regex `YYYY-MM-DD`, senza verifica del calendario. Una data come `2026-02-30` può essere conservata come se fosse valida.
3. **Ore formazione normalizzate in modo distruttivo:** valori non numerici diventano zero tramite `Number(item.hours) || 0`; valori negativi sono portati a zero e quelli oltre 10000 limitati a 10000. Non viene messo in quarantena il record né conservato un esito di trasformazione che richieda conferma.
4. **Campi testuali tagliati:** titolo, ente, note, tipo e ID vengono troncati ai limiti del mapper senza una quarantena esplicita o un warning per il valore modificato. Due identificativi diversi possono così convergere allo stesso valore troncato.
5. **Modelli turno:** gli elementi oltre il dodicesimo sono ignorati; alcuni campi vengono convertiti con `String`/ `Boolean` o limitati a 80 caratteri senza un rapporto puntuale di trasformazione.
6. **Riconciliazione non equivale a piano d'importazione:** `inspectLegacyReconciliation` produce conteggi e indicatori di conflitto, imposta sempre `automaticImportAllowed: false` e non restituisce una selezione canonica né operazioni di scrittura. Il valore `no-conflicts-detected` significa soltanto che i controlli implementati non hanno rilevato conflitti; non certifica completezza, correttezza semantica o importabilità.
7. **UI di anteprima:** `legacy-migration-page.js` legge il file in memoria e non scrive su IndexedDB o Firebase. Il messaggio “Backup pronto per la revisione d'importazione” non significa che l'importazione sia implementata o autorizzata. La UI deve continuare a dichiarare esplicitamente che non avviene alcuna scrittura.
8. **Copertura test:** i casi `LEGACY-006/008` verificano parsing e quarantena di alcune voci, ma non i limiti 12/200, date impossibili nelle qualifiche, ore negative/non numeriche, collisioni da troncamento o conteggio degli elementi scartati. Non esiste un test di importazione effettiva, coerentemente con l'assenza del relativo flusso.

#### Test aggiuntivi obbligatori prima di qualsiasi import

- `MIG-VAL-001`: 13 modelli e 201 qualifiche; il report deve conteggiare ogni elemento, senza omissioni silenziose.
- `MIG-VAL-002`: date reali, impossibili, bisestili e anni inferiori a 0100 per data/expiry; le date impossibili devono essere messe in quarantena.
- `MIG-VAL-003`: ore `-1`, stringa, `NaN`, infinito, zero e oltre soglia; nessuna correzione distruttiva senza decisione esplicita.
- `MIG-VAL-004`: titolo/ente/note/tipo/ID ai limiti e oltre i limiti; nessuna collisione dopo normalizzazione e nessun taglio silenzioso.
- `MIG-VAL-005`: ogni campo convertito o normalizzato deve apparire nel report con valore originale preservato in una quarantena protetta, oppure bloccare il record.
- `MIG-REC-001`: export con campi top-level non riconosciuti e sezioni non previste; la riconciliazione deve segnalare la copertura incompleta, non mostrare un esito rassicurante.
- `MIG-REC-002`: una fonte con sezione extra assente e una con sezione presente ma vuota; differenza semantica e politica di merge devono essere esplicite.
- `MIG-REC-003`: fixture oltre i limiti e record scartati; i totali devono coincidere con il numero effettivo di elementi di origine.

**Gate:** prima di progettare un importatore, introdurre un esito per ogni elemento sorgente (pronto invariato, trasformato con conferma, quarantena, escluso con motivazione), conteggi coerenti con l'input e un manifest di copertura. Nessun campo deve sparire o cambiare valore in modo implicito. Solo dopo si potrà definire un piano di importazione transazionale, con approvazione utente, rollback completo e test dedicati.

Questa è un'analisi statica del codice e dei test esistenti: non sono state modificate funzioni runtime, non è stato importato alcun dato e i nuovi casi non sono ancora implementati o eseguiti.

## Audit mirato archivio: formazione duplicata e storico legacy

Verifica statica di `inspectLegacyArchive` e `inspectLegacyReconciliation` (branch `codex/employee-shift-date-range-query`).

### Formazione e competenze: due fonti distinte, nessuna riconciliazione incrociata

- `inspectLegacyArchive` valida in modalità read-only la chiave separata `tg_training_local_v1`: titolo, limiti testuali, date reali, ore numeriche e campi ammessi; le voci oltre 200 o non valide vengono messe in quarantena con indice e motivo.
- Il backup standard può contenere anche `extra.skills`, analizzato da `inspectLegacyExtras`. I due insiemi hanno nomi di campo e normalizzazioni differenti: per esempio la formazione separata usa `provider`, mentre l'extra usa `issuer`; inoltre la chiave separata assegna un ID tecnico derivato dall'indice e non conserva l'ID sorgente nella voce pronta.
- `inspectLegacyReconciliation` confronta `extra.skills` tra snapshot che contengono la sezione `extra`, ma non riceve né incorpora il contenuto di `tg_training_local_v1`. Non rileva quindi duplicati o divergenze tra la formazione separata e le competenze incluse nel backup.
- Non è corretto accorpare automaticamente i due insiemi: prima servono una mappatura semantica approvata dei campi, una regola per conservare gli ID originali/provenienza e criteri per distinguere duplicati esatti, rinnovi dello stesso attestato e corsi omonimi distinti.
- Stato: entrambe le fonti restano separate e read-only. Nessun record viene scelto, sovrascritto o eliminato.

### Storico: inventario strutturale, non verifica d'integrità

- Per `tg_change_history_v1`, l'archivio verifica che il JSON sia un array, ne conta le voci e raccoglie i valori `kind` riconoscibili (stringhe fino a 40 caratteri).
- Le voci-oggetto non vengono validate campo per campo: non sono verificati identificativi, timestamp, riferimenti al record, revisione, ordinamento, duplicati o coerenza con lo stato corrente.
- Le voci non-oggetto generano un warning generico; non vengono esposte nel report. Un array composto da oggetti incompleti può comunque risultare `valid: true`.
- Lo storico è separato dal backup standard e non è incluso nella riconciliazione tra snapshot. Non va interpretato come prova di audit immutabile o come registro completo delle modifiche.
- Prima di qualsiasi migrazione occorre definire uno schema storico versionato, regole di validazione e conservazione della provenienza, controlli su duplicati/ordinamento/riferimenti e una politica esplicita per voci non valide. Eventuali collegamenti con i record correnti devono essere solo diagnostici finché non approvati.

### Gate aggiuntivi prima della fusione/importazione

1. Definire una funzione di riconciliazione cross-source per `extra.skills` e `tg_training_local_v1`, con firme canoniche versionate e confronto che non usi il solo titolo come prova di duplicato.
2. Conservare per ogni voce fonte, chiave archivio, indice e ID originale quando presente; l'ID tecnico generato per la preview non deve sostituire la provenienza.
3. Separare esiti `identical`, `possible-match`, `same-title-different-data` e `unmatched`; non fondere automaticamente attestati o rinnovi.
4. Validare lo storico con schema e fixture sintetiche per voci valide, campi mancanti, timestamp/data non validi, duplicati, ordine incoerente e riferimenti orfani.
5. Aggiornare preview e test per mostrare conteggi e motivi senza esporre note o payload sensibili; mantenere `writesPerformed: false` e import automatico disabilitato.

Questa è un'analisi statica del codice esistente. Non sono state aggiunte funzioni runtime, non sono stati letti archivi personali e non sono stati eseguiti test in questa sessione.

### Precisazione sulla struttura e sul rischio privacy dello storico

L'ispezione del codice legacy `index.html` ha chiarito anche il contenuto effettivo delle voci:

- `recordChange` salva `{id, at, kind, before, after, label}`; conserva al massimo le ultime 50 voci nella chiave LocalStorage `tg_change_history_v1`.
- I tipi osservati comprendono modifiche ai parametri retributivi (`params`) e aggiunta/modifica/eliminazione di turni (`turn_add`, `turn_edit`, `turn_delete`). I campi `before` e `after` sono copie complete degli oggetti passati alla funzione: possono quindi contenere dettagli del turno o l'intero insieme dei parametri retributivi, non soltanto un delta minimale.
- Le etichette sono testo libero costruito dal chiamante e possono contenere data, sede/postazione o descrizioni del parametro. Non vanno trattate come metadati sempre innocui.
- L'interfaccia consente l'annullamento dell'ultima operazione supportata; questo meccanismo applicativo non rende lo storico immutabile, non dimostra l'identità di chi ha operato e non garantisce che ogni modifica sia registrata. Il codice dichiara esclusi importazioni di documenti e ripristini da backup.
- Il limite di 50 voci è una finestra di cronologia locale, non una politica di conservazione/audit. L'errore di scrittura può lasciare la cronologia non aggiornata.

Conseguenza: non trasferire automaticamente `before`, `after` o `label` in un audit server-side o in un report condiviso. Prima servono minimizzazione per tipo evento, allowlist dei campi, classificazione dei parametri economici, regole di accesso/retention e una distinzione esplicita tra cronologia locale reversibile e audit verificabile. Nessuna di queste proprietà è provata dall'attuale chiave LocalStorage.

### Verifica implementata: validazione strutturale dello storico locale

L'archivio read-only ora valida ogni voce di `tg_change_history_v1` rispetto alla struttura osservata nel runtime legacy (`id`, `at`, `kind`, `before`, `after`, `label`):

- riconosce i soli tipi effettivamente osservati: `params`, `turn_add`, `turn_edit`, `turn_delete`;
- richiede ID non vuoto e univoco, timestamp ISO canonico, etichetta testuale entro 200 caratteri e campi esatti;
- verifica la coerenza minima di `before/after` con il tipo evento e l'identificativo del turno;
- espone soltanto conteggi, tipi e indice/motivo degli eventi in quarantena; non restituisce ID, etichette, timestamp né payload `before/after`;
- marca lo storico non valido se almeno una voce è in quarantena. Non modifica o ripara il contenuto originale.

Aggiornato il caso sintetico `LEGACY-030` per timestamp impossibile o regressivo, payload incoerente, campo non mappato, ID duplicato e assenza di esposizione dei dati. La fixture storica precedente è stata aggiornata con un evento strutturalmente valido.

**Limiti residui:** la validazione è strutturale, non certifica la veridicità dell'evento, l'identità dell'autore, la completezza della cronologia o l'immutabilità. Verifica l'ordine temporale non decrescente rispetto alla sequenza legacy (gli eventi sono accodati con `push`); un timestamp regressivo viene messo in quarantena. Non verifica la coerenza degli eventi con lo stato corrente né prova che lo storico sia completo. La riconciliazione incrociata `extra.skills` ↔ `tg_training_local_v1` resta da progettare; nessun merge o import è stato implementato.

### Riconciliazione formazione tra archivio separato e backup

`inspectLegacyReconciliation(candidates, archiveEntries)` supporta ora, quando viene fornito l'archivio locale già esportato, un confronto read-only tra `tg_training_local_v1` e i record `extra.skills` dei backup candidati.

Il confronto usa titolo normalizzato, ente/provider, data, scadenza e ore. Produce solo conteggi e riferimenti numerici limitati (numero fonte e indice), senza titoli, ID, note o etichette delle fonti. Distingue coppie identiche, stesso titolo con dati diversi e record senza corrispondenza. Non decide quale copia sia autorevole e non esegue deduplicazione.

Le differenze e le voci archivio in quarantena richiedono revisione. Il confronto non certifica che due attestati con gli stessi campi siano lo stesso documento: rinnovi, omonimie e fonti incomplete restano casi da verificare. I riferimenti dettagliati sono limitati ai primi 20 per categoria, con indicatore di troncamento.

Aggiunto il test sintetico `LEGACY-031`: verifica una coppia identica, una con stesso titolo ma ore diverse, due record senza corrispondenza, privacy del report e assenza di scritture/merge. Il test è stato aggiunto ma non ancora eseguito.

Anche i record senza corrispondenza richiedono revisione quando entrambe le fonti sono disponibili: non sono errori né duplicati, ma non possono essere ignorati nel piano di migrazione. Se la chiave archivio separata non è presente, il confronto viene segnalato come non disponibile e non genera falsi record mancanti. La presenza di una fonte assente non viene quindi confusa con una lista vuota verificata.

#### Rafforzamento del confronto formazione

Il confronto è ora uno-a-uno: ogni voce dell'archivio può essere abbinata al massimo a una voce di backup e viceversa. I gruppi con firme identiche o titoli ripetuti vengono segnalati come ambigui, invece di generare combinazioni molti-a-molti che gonfierebbero i conteggi. L'assenza della chiave `tg_training_local_v1` quando viene fornito un archivio non viene interpretata come archivio vuoto verificato: la riconciliazione risulta non disponibile e richiede revisione.

Aggiunto `LEGACY-032` per fonte assente, duplicati ambigui e abbinamento uno-a-uno. Test aggiunto, non ancora eseguito.

Il flag di revisione considera anche gli archivi presenti ma non validi (ad esempio JSON malformato o contenuto non-array), anche quando non è possibile estrarre singoli record da mettere in quarantena. In questo modo un errore di parsing non viene scambiato per una fonte vuota e senza differenze.

### Audit ripristino legacy — perdita di campi e rollback incompleto

Verifica statica di `index.html`, `src/ui/legacy-migration-page.js` e `src/core/legacy/legacy-read-adapter.js` (branch `codex/employee-shift-date-range-query`).

**Comportamento effettivo del ripristino legacy:**

- Il backup JSON standard esporta `params`, `profile`, `shifts` e `extra.quota/real/tpl/skills`; non include `extra.leavePayslip`, lo storico `tg_change_history_v1` né la chiave separata `tg_training_local_v1`.
- Il ripristino richiede soltanto che `shifts` sia un array. Filtra le righe senza `date` o `type`, assegna ID mancanti, applica `dedupe(true)` e aggiorna lo stato in memoria: non presenta un esito individuale per ogni record scartato o trasformato.
- Quando `extra` è presente, `cleanX` ricostruisce anche `leavePayslip`; se il backup standard non contiene quel campo, il valore diventa `null`. Quindi ripristinare un backup standard può azzerare lo snapshot ferie/permessi già presente sul dispositivo.
- Il backup standard non contiene la formazione separata `tg_training_local_v1`; il ripristino non la riconcilia né la include nel ripristino.
- Lo snapshot usato per l'annullamento conserva parametri, profilo, turni e solo `quota/real/tpl` di `X`: non conserva `skills` né `leavePayslip`. Se il ripristino riesce e l'utente annulla dall'avviso, questi due insiemi non vengono ripristinati allo stato precedente.
- Se si verifica un errore dopo le prime mutazioni ma prima del completamento, il `catch` mostra un messaggio ma non esegue un rollback esplicito dello stato già modificato. La sequenza non è una transazione atomica multi-store.

**Anteprima Core e collegamento UI:**

- `mountLegacyMigrationPage` importa e usa `inspectLegacyExport`; non invoca `inspectLegacyArchive` né `inspectLegacyReconciliation`. La riconciliazione cross-source della formazione implementata nell'adapter non è quindi ancora esposta da questa pagina e non può essere considerata parte del flusso di revisione effettivamente disponibile all'utente.
- L'adapter Core rimane read-only: non esegue il ripristino legacy e non dimostra che le operazioni sopra siano state rese sicure dal nuovo percorso.
- Nessun ripristino o import è stato eseguito durante questa verifica.

**Gate obbligatori prima di sostituire o integrare il ripristino:**

1. Preparare e validare l'intero piano senza mutare stato, con conteggi e motivazione per ogni record pronto, trasformato, escluso o in quarantena.
2. Distinguere esplicitamente campo assente, campo presente vuoto e campo escluso dal formato; non azzerare `leavePayslip` o altri dati locali per omissione non intenzionale.
3. Definire un manifest versionato di copertura che includa anche storico e formazione separata, oppure dichiari chiaramente che restano fuori dal ripristino.
4. Acquisire uno snapshot completo di tutti gli store e delle viste interessate, inclusi `skills` e `leavePayslip`, e garantire rollback anche per errori a ogni punto di scrittura.
5. Applicare i cambiamenti con transazione o strategia commit/rollback verificabile; nessuna mutazione parziale deve sopravvivere a un errore.
6. Aggiungere fixture sintetiche per backup con/senza `extra`, `leavePayslip` presente/assente, record turno invalidi, ID duplicati, errori in ciascun passaggio, annullamento dopo successo e verifica dello stato completo prima/dopo.
7. Collegare la riconciliazione formazione alla UI soltanto dopo aver definito il passaggio esplicito dell'archivio; mostrare conteggi e ambiguità senza esporre titoli, note o payload sensibili.

**Stato:** ripristino legacy non atomico e non sicuro come base per una migrazione senza ulteriori correzioni. Importazione Core ancora non implementata e non autorizzata. Questa sezione documenta un audit statico; non modifica il comportamento runtime e non dichiara test eseguiti.
## Gate complessivo pre-fusione — esito: BLOCCATO

Questa sezione riassume i prerequisiti di integrazione; non costituisce autorizzazione al merge, al cutover o alla migrazione dati.

| Gate | Evidenza attuale | Esito |
|---|---|---|
| Identificazione di entrambe le applicazioni | Nel repository è censita una sola PWA (index.html) e un Core modulare non sostitutivo. Manca il secondo repository/export autonomo. | **Bloccato** |
| Parità funzionale | Restano gap su calendario completo, payroll, formazione, OCR/documenti, backup/ripristino, collaboratori e workflow assenze. | **Bloccato** |
| Integrità backup/ripristino | Il restore legacy può azzerare leavePayslip, non ripristina integralmente skills nell'undo e non garantisce rollback atomico. | **Bloccato — P0** |
| Copertura dati e provenienza | Backup standard esclude storico e archivio formazione separato; ID e storico legacy non sono prove di autenticità. | **Bloccato** |
| Sicurezza identità e accessi | Auth canonica resta disattivata; policy e flussi manager/collaboratori non sono completi. | **Bloccato** |
| Payroll e dati sensibili | Nessun motore payroll Core equivalente; policy deny-by-default e D-02 limitata non autorizzano il trasferimento di cedolini o trattenute. | **Bloccato** |
| Test e CI | Sono presenti suite e harness sintetici, ma non è stata verificata una CI verde sul commit corrente né una prova end-to-end di migrazione. | **Non verificato** |
| Piano reversibile e approvazione | Non esiste un cutover autorizzato; l'utente deve verificare il piano prima di qualsiasi fusione. | **In attesa** |

### Condizioni minime per riaprire il gate

1. Ricevere il secondo progetto (URL del repository o export completo) e ripetere l'inventario su entrambe le fonti.
2. Aggiornare la matrice con mapping schermata-per-schermata e dato-per-dato, includendo i conflitti e le funzioni non equivalenti.
3. Chiudere i gate P0 di backup, copertura, rollback, autorizzazione server-side e privacy; nessuna omissione o trasformazione silenziosa.
4. Ottenere test automatici ripetibili e CI verde sul branch candidato, oltre a verifica manuale dei casi di parità con sole fixture sintetiche.
5. Presentare all'utente un piano di fusione e rollback con impatti, dati coinvolti e limiti; attendere approvazione esplicita prima di iniziare la fusione.

**Decisione attuale:** proseguire solo con audit e preparazione isolata sul branch autorizzato. Non unire branch, non attivare Firebase canonico, non importare/ripristinare dati, non pubblicare e non modificare main.
### Dettaglio del gate autorizzazioni e della prova CI

- D-01 è un percorso ristretto di lettura del profilo lavorativo proprio, basato su binding UID↔Employee reciproco; non concede letture manageriali né payroll.
- D-02 resta senza loader/DTO/callable: unità, periodi, provenienza e validità temporale dei valori economici non sono risolti. Payroll e trattenute restano deny-by-default.
- D-03 non dispone di fonte canonica verificata per display identity, ruolo operativo o qualifiche; non esistono permission dedicata, roster callable o DTO manager. Accesso roster negato.
- D-04 non implementa accesso delegato a turni/proposte di altri dipendenti. Le permission organizzative del manager non implicano accesso ai turni; le operazioni delegate restano negate.
- La verifica delle autorizzazioni deve essere server-side e aggiornata al momento dell'operazione; ruoli, ID, scope o binding forniti dal client non sono prova di autorità.
- Le evidenze CI storiche citate nel decision register appartengono ai rispettivi commit e non certificano il branch corrente. Lo stesso registro segnala una pipeline backend storicamente non verde (222 passati, 4 falliti nel lane mailbox congelato).
- Per il commit corrente non è stata verificata una run CI verde. La presenza dei test nel repository non equivale alla loro esecuzione.

Questi punti sono gate autonomi: la sola disponibilità della seconda applicazione non li risolve e non autorizza ad allargare le permission esistenti.
### Gate aggiuntivo P0 — restore legacy reale non sicuro

L'ispezione del flusso `index.html` conferma che il restore operativo non implementa il contratto PREPARE/COMMIT simulato da HAR:

- lo snapshot di annullamento omette `skills` e `leavePayslip`;
- `cleanX` imposta `leavePayslip` a null quando il campo manca dall'oggetto extra; l'export standard non lo include;
- l'annullamento non ripristina skills o leavePayslip;
- non è presente un rollback esplicito nel catch per un errore successivo a mutazioni parziali;
- turni incompleti vengono filtrati, ID mancanti generati e deduplicazione eseguita nel flusso operativo.

**Decisione:** ripristino legacy non idoneo a migrazione o uso su dati da preservare. HAR-001..018 è un modello test-only e non prova il comportamento del restore reale. Il gate resta P0 fino a estrazione di logica pura, manifest completo, staging, rollback verificato e test sintetici collegati al codice operativo.
### Audit supplemento — test autorizzativi e confini Firebase (2026-11-29)

**Firestore Rules legacy/access requests**

- `tests/firebase-emulator/rules.test.mjs` include FR-12b, che documenta come comportamento attuale consentito la creazione di una richiesta da utente autenticato ma non verificato (`assertSucceeds`).
- FR-25 documenta che il proprietario può riscrivere `createdAt` mantenendo `status: pending`.
- Le stesse Rules negano lettura/scrittura diretta di Employee, employment profile, compensation, placement, binding e employeeShifts; FR-27 nega anche l'enumerazione della collezione turni.
- Queste prove riguardano le Firestore Rules, non le callable Admin SDK: le autorizzazioni callable devono essere verificate nel backend.

**Backend callable e integrazione**

- `employee-shift-authorization.emulator.test.js` esercita il loader self-service con fixture Firestore Emulator e controlla binding reciproco, revisioni, placement, stato membership/Employee/site e revoca. Manager role viene negato.
- `employee-shift-list-range.emulator.test.js` invoca `listOwn` con fixture sintetiche e controlla range, DTO allowlist, esclusione di payroll/salute/audit privato e blocco delle mutazioni dirette.
- `employee-employment-profile.auth-emulator.integration.test.js` copre identità verificata, binding reciproco, DTO allowlist e revoca binding.
- Il test `employee-absence-availability.emulator.test.js` verifica minimizzazione dei dati e rami di diniego, ma inietta `authorizeManagerAvailability` come stub: non prova la risoluzione reale di membership, assegnazione manager e scope. Non è quindi una prova end-to-end di autorizzazione manager.
- Il workflow `functions-backend-tests.yml` esegue unit test e suite Auth/Functions/Firestore Emulator con identità e chiavi sintetiche; il workflow Rules esegue l'emulatore Firestore locale. La configurazione dei workflow non dimostra che siano partiti sul commit attuale.

**Esito e azioni**

- FR-12b e FR-25 sono gap di integrità delle richieste legacy/accesso da correggere o accettare formalmente prima di riattivare quel flusso; non ampliare l'accesso Employee per compensarli.
- La vista manager delle assenze resta non attivabile finché un test Emulator end-to-end non usa il resolver canonico reale e prova membership, assegnazione manager, scope e revoca al momento della lettura.
- D-03 roster e D-04 turni manageriali restano negati. Nessun payroll, motivo sanitario o nota privata deve entrare nel DTO manager.
- Nessun test è stato eseguito in questa sessione; la verifica è statica sui sorgenti e sulle definizioni CI. Le suite emulator sono presenti ma non vanno descritte come superate sul commit corrente.
### Chiusura codice FR-12b / FR-25 — in attesa di CI

Nel branch candidato sono state ristrette le Firestore Rules per le richieste legacy:

- Creazione: ora richiede `signedIn()` (claim `email_verified == true`), oltre alla corrispondenza UID/email e allo stato pending.
- Aggiornamento del proprietario: i soli campi modificabili sono `name`, `role` e `note`; `createdAt` non è più modificabile dal proprietario e `status` non può essere riscritto dal percorso self-service.
- I test FR-12b e FR-25 sono stati invertiti in asserzioni negative (`assertFails`); FR-05 continua a verificare la creazione valida da utente verificato e FR-09 l'aggiornamento di un campo consentito.

**Stato:** correzione sorgente e test presenti nel branch, ma non ancora verificati da esecuzione Emulator/CI sul commit corrente. Non considerare i gate chiusi fino a una run verde. La modifica riguarda esclusivamente il flusso legacy `accessRequests`; non attiva Firebase canonical auth e non modifica membership Employee.

### Audit supplementare — flussi Firebase/legacy e regressione registrazione (2026-11-29)

Verifica statica dei file `firebase-client.js`, `firebase-ui.js`, `firebase-config.js`, `firestore.rules`, `tests/firebase-emulator/rules.test.mjs` e del bootstrap presente in `index.html`.

**Distinzione dei due percorsi collaboratori**

- Il modulo Firebase (`firebase-ui.js` + `firebase-client.js`) usa `accessRequests/{uid}`, `members/{uid}` e `notifications/{uid}/items/{id}`. Questo è il percorso coperto dalle Firestore Rules e dai test FR-05/FR-12b/FR-25.
- Il bootstrap legacy in `index.html`, quando è disponibile `window.claude`, usa invece `claude.use("db")` e la raccolta `requests/{uid}`. È un percorso distinto, non dimostrato come collegato al progetto Firestore configurato; non si deve affermare che le regole Firestore appena modificate lo proteggano.
- La configurazione Firebase legacy ha `enabled: true`; questo non equivale all'attivazione del bootstrap Auth canonico del DSM Core, che resta un gate separato e disabilitato. Non confondere i due stati.

**Regressione introdotta dalla nuova regola di verifica email**

- `register()` in `firebase-client.js` crea l'account, invia l'email di verifica e tenta immediatamente di scrivere `accessRequests/{uid}`, prima che l'utente possa aprire il link di verifica.
- La regola attuale richiede `request.auth.token.email_verified == true` anche per la creazione. Di conseguenza il primo invio della richiesta dentro `register()` viene negato; la funzione può interrompersi prima del logout e prima che la UI mostri il messaggio di registrazione completata.
- Il percorso `submitAccessRequest()` dopo login verificato è compatibile con la regola, ma la sequenza di registrazione deve essere riallineata: creare l'account e inviare la verifica senza scrivere la richiesta; dopo verifica e login, mostrare/inviare esplicitamente la richiesta. Servono test d'integrazione Emulator per registrazione non verificata (nessuna richiesta scritta), login verificato e successiva creazione richiesta, oltre a verifica del messaggio/errore UI.
- FR-12b da solo dimostra il diniego della scrittura non verificata; non dimostra che il flusso di registrazione completo resti funzionante. Il gate di compatibilità resta aperto.

**Identità amministrativa**

- `firestore.rules` determina l'amministratore confrontando direttamente `request.auth.token.email` con un indirizzo email letterale. Anche `firebase-config.js` e la UI Firebase contengono una configurazione amministrativa basata su email.
- Questo non è un ruolo verificato server-side né una membership canonica. Non sostituire il valore con un UID/claim inventato e non ampliare i permessi: occorre prima definire e verificare una fonte autorevole di ruolo, poi testare le regole e i flussi amministrativi con fixture sintetiche.

**Stato della verifica**

- Audit statico; nessuna modifica runtime in questa sezione e nessun test Emulator eseguito in questa sessione.
- Per il commit `90e03eb08eb599922de0c9f018d9091407dd632b` la ricerca delle run associate e dei commit status non ha restituito run/check. Questo non è un esito CI verde.
- Azioni prima di riattivare o migrare l'accesso: riallineare la sequenza di registrazione con il requisito email verificata; aggiungere test Emulator d'integrazione del flusso; definire identità amministrativa autorevole; verificare separatamente il backend del percorso legacy `requests` senza presumere che sia Firestore.


### Correzione del flusso di registrazione Firebase — in attesa di verifica

Nel branch, `firebase-client.js` è stato aggiornato affinché `register(email, password)` crei l'account, invii il messaggio di verifica ed esegua il logout senza tentare di creare subito `accessRequests/{uid}`. La UI chiama ora la funzione senza nome/mansione: dopo aver verificato l'indirizzo e aver effettuato il login, `activate()` mostra il modulo per inserire nome e mansione e `submitAccessRequest()` crea la richiesta con l'utente verificato.

La modifica elimina la scrittura che veniva negata dalla regola FR-12b durante la registrazione. Il nome inserito nel form di registrazione non viene conservato né trasferito automaticamente: l'utente lo inserisce nuovamente nel modulo richiesta dopo il login verificato. Non vengono memorizzati localmente dati aggiuntivi per colmare il passaggio.

**Verifica ancora necessaria:** test d'integrazione con Firebase Auth + Firestore Emulator che copra account nuovo, email non verificata, invio verifica, logout, login dopo verifica e creazione richiesta; test UI per messaggi ed errori e verifica che nessun documento `accessRequests` venga creato prima della verifica. I test Rules FR-05/FR-12b coprono le regole isolate, non l'intera sequenza Auth/UI. Nessun test è stato eseguito in questa sessione.


### Audit supplementare — attivazione effettiva del cloud Firebase legacy (2026-11-29)

**Blocco P0/P1 rilevato nel wiring UI-client**

- `firebase-ui.js` destruttura dal modulo client le funzioni `loadPrivateData` e `savePrivateData`, poi le invoca durante `prepare()` e nel listener `turni-data-save`.
- Il modulo `firebase-client.js` attuale esporta `register`, `login`, `getAccess`, `submitAccessRequest`, notifiche e funzioni di approvazione/sospensione, ma non esporta `loadPrivateData` né `savePrivateData` (né esistono altre esportazioni con quei nomi nel modulo esaminato).
- Di conseguenza, quando un membro approvato o l'amministratore raggiunge `prepare()`, la chiamata a `loadPrivateData(u.uid)` non è disponibile e il flusso di preparazione cloud fallisce. Il listener di salvataggio non può funzionare correttamente neppure dopo l'attivazione.
- Le Firestore Rules negano esplicitamente tutte le operazioni su `privateData/{uid}`, anche per l'amministratore. Non è quindi corretto aggiungere semplicemente le due funzioni client: servono prima un modello dati e autorizzazioni sicure, ownership verificata, DTO/allowlist e test emulator; evitare di aprire la collection con regole permissive.
- La configurazione Firebase legacy può risultare attiva, ma ciò non dimostra che sincronizzazione privata sia operativa. Separare il flag/configurazione dal funzionamento end-to-end.

**Gate di verifica**

1. Definire un percorso di sincronizzazione supportato e autorizzato (preferibilmente callable/backend con controllo server-side e DTO minimizzato), oppure dichiarare esplicitamente la funzione cloud non disponibile e mantenere il fallback locale.
2. Aggiungere test che verifichino esportazioni/importazioni del modulo e il percorso UI di membro approvato, oltre a test emulator di isolamento tra UID, accesso non membro, account sospeso, payload non consentito e revoca.
3. Verificare che nessun dato payroll, sanitario o altro dato escluso entri nel payload cloud.

Audit statico dei file `firebase-client.js`, `firebase-ui.js`, `firestore.rules` e workflow `firebase-rules-emulator-tests.yml`; nessuna scrittura dati o test eseguito. Il workflow Rules Emulator si attiva su push con path pertinenti nei branch configurati, ma non è stata trovata una run sul commit corrente. Il flusso cloud Firebase legacy resta non idoneo all'attivazione/uso operativo finché il gate non è chiuso.


### Rettifica audit cloud Firebase legacy — entrypoint effettivamente caricato (2026-11-29)

**Rettifica importante alla sezione immediatamente precedente.** Il controllo precedente ha esaminato `firebase-ui.js`, ma non è il file caricato dall'applicazione: `index.html` include `firebase-ui-v3-13.js?v=2.3.9`. L'affermazione che il percorso UI effettivo invochi `loadPrivateData` e `savePrivateData` è quindi errata e non deve essere usata come diagnosi del runtime attivo.

Verifica del file realmente caricato:

- `firebase-ui-v3-13.js` non importa né invoca `loadPrivateData` o `savePrivateData`; non installa il listener `turni-data-save` e non invia eventi `turni-firebase-data-load`.
- Il codice effettivo indica che turni e buste paga restano sul dispositivo; l'accesso Firebase attivo gestisce account, richiesta/approvazione, notifiche e aggiornamenti. Non è implementata in questo entrypoint la sincronizzazione cloud dei dati privati.
- Il file `firebase-ui.js` che invoca le due funzioni è un artefatto alternativo/non referenziato dall'`index.html` corrente. Va trattato come codice obsoleto o non attivo fino a prova contraria; non è una regressione runtime dimostrata.
- Il form di registrazione passa quattro argomenti a `register`, mentre `firebase-client.js` ne dichiara due. Gli argomenti aggiuntivi JavaScript vengono ignorati: nome e mansione non vengono salvati in quella chiamata; la UI effettiva prevede un modulo separato per la richiesta dopo login verificato.
- `firebase-config.js` imposta `enabled: true`, mentre il commento iniziale dice che l'integrazione resta disattivata. Il comportamento reale è determinato dal valore runtime `enabled`; il commento è incoerente e va aggiornato o il flag va gestito con una decisione esplicita. Non modificato in questo audit.
- Rimangono validi e separati i gate già documentati: identità amministrativa basata su email letterale, assenza di test end-to-end della sequenza Auth/UI sul commit corrente e necessità di verificare le autorizzazioni delle operazioni amministrative. Le Rules negano `privateData/{uid}`, ma l'entrypoint attivo non tenta di usarla.

**Conclusione corretta:** al momento non risulta una sincronizzazione cloud dei dati privati nell'entrypoint caricato; i dati turni/buste paga sono dichiarati locali. Non aprire `privateData` né aggiungere funzioni di sincronizzazione come correzione automatica. Prima occorre una decisione di prodotto e un disegno di sicurezza; in alternativa, mantenere esplicitamente il modello locale. Audit statico, nessun test eseguito.


### Audit supplementare — ciclo amministrativo Firebase e integrità membership (2026-11-29)

**Perimetro verificato:** entrypoint caricato `firebase-ui-v3-13.js`, `firebase-client.js`, `firestore.rules` e casi relativi in `tests/firebase-emulator/rules.test.mjs`. Solo analisi statica; nessuna operazione su account o dati reali.

**Rischi e lacune rilevati**

1. **Ruolo amministrativo legato all'email.** Le Rules usano un confronto letterale su `request.auth.token.email`; la UI usa `cfg.ADMIN_EMAIL` per mostrare il pannello e alcune azioni. È una singola identità configurata, non un ruolo canonico verificato tramite membership/claim amministrativo gestito server-side. Le prove FR-19/FR-23/FR-24 usano una claim sintetica con quell'indirizzo: provano il comportamento delle Rules nell'emulatore, non il processo di assegnazione/revoca del ruolo reale. Non cambiare identità né ampliare privilegi senza una fonte autorevole e una migrazione controllata.

2. **Scritture membership senza schema stretto.** Le Rules consentono all'amministratore create/update/delete su `members/{uid}` senza allowlist dei campi, tipi o vincoli sulle date. La UI scrive `active`, `name`, `email`, `start`, `end`, `updatedAt`, ma le Rules non impongono che le date siano ISO valide, che start non superi end o che email/UID siano coerenti. I test FR-23f verificano che l'admin possa aggiornare/eliminare, non validano schema o intervalli temporali.

3. **Approvazione non atomica.** `approveMember()` esegue in sequenza una scrittura su `members/{uid}`, un aggiornamento di `accessRequests/{uid}` e una creazione notifica. Se una fase successiva fallisce, le precedenti restano applicate: può esistere una membership attiva mentre la richiesta è ancora pending o senza notifica. Non è usata una transazione/batch e non sono presenti test di fault injection per i fallimenti intermedi.

4. **Sospensione/rimozione e sessione.** La sospensione aggiorna `active:false` e poi crea la notifica separatamente. La UI ascolta il documento membership e aggiorna la presentazione, ma il token Auth resta valido; l'accesso a eventuali dati protetti deve quindi dipendere sempre da una verifica membership server-side a ogni operazione, non dal solo stato UI o dal token già emesso. La rimozione elimina il documento membership; il codice UI riceve snapshot e mostra stato non attivo, ma non è una prova di revoca immediata di ogni eventuale callable o sessione preesistente.

5. **Date e stato lato UI.** L'entrypoint calcola la validità con confronto lessicografico di stringhe data e accetta start/end vuoti. Questo è coerente solo se il formato è rigorosamente `YYYY-MM-DD`, ma le Rules non lo garantiscono. Input date HTML aiuta l'utente ma non sostituisce validazione lato server/Rules.

**Gate richiesti prima di considerare affidabile il ciclo amministrativo**

- Definire un'autorità amministrativa canonica, con assegnazione/revoca tracciabile e nessuna dipendenza da email hardcoded nel client o nelle Rules.
- Vincolare i documenti membership a schema allowlist, UID, tipi, date normalizzate e intervalli coerenti; validare anche in un backend fidato.
- Rendere approvazione e sospensione coerenti/atomiche, ad esempio callable server-side con transazione e gestione esplicita di notifiche/outbox; stabilire semantica di retry e idempotenza.
- Per ogni accesso a dati protetti, risolvere membership e scadenza sul backend al momento dell'operazione; la UI è solo presentazione.
- Aggiungere test Emulator/backend con identità sintetiche per campi extra, date invalide/invertite, approvazione parzialmente fallita, retry, sospensione e revoca durante sessione, senza usare credenziali reali.

**Esito:** ciclo amministrativo non ancora sufficientemente robusto per essere assunto come fondamento della fusione o per autorizzare accessi a dati sensibili. Nessuna modifica runtime, nessun test eseguito in questo audit e nessuna run CI attribuita al commit corrente.


### Audit supplementare — freschezza autorizzazioni callable e assenze manager (2026-11-29)

**Perimetro:** `functions/src/index.js`, `auth/verify-identity.js`, `membership/employee-shift-firestore-authorization.js`, `membership/employee-shift-callable-handlers.js`, `membership/employee-domain-authorization.js`, `membership/employee-absence-availability-service.js` e relativi test Emulator. Analisi statica; nessun test eseguito in questo intervento.

**Controlli positivi confermati per il percorso turni self-service**

- Le callable turni passano il bearer token a `verifyIdentity`; il verificatore chiama `verifyIdToken(token, true)`, quindi richiede il controllo di revoca del token.
- Ogni operazione turni esegue il caricamento del principal dentro una transazione Firestore. Il loader rilegge account, membership, binding UID→Employee, binding inverso, Employee, controllo e storico placement; controlla stato attivo, revisioni reciproche, permesso specifico, scope e stato di sito/reparto.
- Il percorso implementato resta esplicitamente self-service: il loader richiede ruolo `member`; accesso manager/admin delegato ai turni è negato. La health callable dichiara `employeeDelegatedShiftAuthorizationImplemented: false`.
- Il test Emulator del loader esercita sospensione account, cambio scope, ruolo manager, sospensione Employee e revoca binding. Questo costituisce evidenza di test sul loader; non prova ogni race condition distribuita o ogni endpoint non ancora implementato.

**Limite importante — disponibilità assenze manager**

- Il servizio `employee-absence-availability-service.js` richiede un authorizer iniettato e documenta correttamente che esso deve provare identità revocation-checked, membership attiva, permesso esplicito e scope placement/delega.
- Il test Emulator relativo inietta però uno stub `authorizeManagerAvailability` che restituisce placement IDs sintetici secondo una modalità di test. Verifica minimizzazione del DTO, filtro placement e rami di diniego per scope errato/oversized, ma non prova che il sistema risolva davvero membership manager, ruolo, delega, placement e revoca.
- Nel composition root `functions/src/index.js` esaminato non è istanziato né esportato alcun handler callable per questo servizio. Quindi non è un endpoint manager attivato: è un servizio isolato con test del contratto e authorizer sostituito.
- Il DTO restituito contiene solo employeeId, intervallo e intervalli indisponibili; non restituisce tipo assenza, diagnosi, note o riferimenti documentali. Questo confine di minimizzazione va preservato.

**Gate e decisione**

- Il percorso turni self-service può essere considerato implementato in modo ristretto e con controlli server-side aggiornati a ogni transazione, soggetto alle run CI sul commit da verificare.
- Non estendere tale conclusione a roster, turni delegati o disponibilità assenze manager: restano non implementati/non provati end-to-end e devono continuare a negare l'accesso.
- Prima di attivare assenze manager: implementare un resolver server-side reale e callable, con lettura transazionale della membership e delle deleghe correnti, controllo revoca token, scope intersecting date range, DTO minimizzato e test Emulator integrato che non usi stub per il ramo autorizzativo; aggiungere test di sospensione/revoca e cambio placement.

Nessuna modifica runtime o alle regole; nessuna run CI/test attribuita al commit corrente. Non si autorizza alcuna attivazione manager/delegata.


### Audit supplementare — inventario callable esportate e moduli backend non attivati (2026-11-29)

**Perimetro:** `functions/src/index.js`, `functions/package.json`, directory `functions/src/membership`, test backend e workflow `functions-backend-tests.yml`. Analisi statica del branch; nessuna esecuzione test/deploy.

**Distinzione tra codice presente e API effettivamente pubblicate**

- Il punto d'ingresso `functions/src/index.js` istanzia ed esporta callable per account canonici, inviti membership, provisioning dipendenti, mutazioni organizzative, turni personali e lettura del profilo occupazionale personale. Le operazioni esportate inoltrano ai relativi handler e convertono gli errori in HttpsError.
- Il medesimo entrypoint non esporta callable per disponibilità assenze manager, roster, turni delegati, approvazione amministrativa legacy, né per connessione/lettura caselle email o ingestione pianificata.
- `employee-absence-availability-service.js` è un servizio isolato con authorizer iniettato; il test Emulator usa uno stub. Non è istanziato dall'entrypoint.
- Il worker mailbox e il composition root esistono come moduli, ma il composition root dichiara espressamente che non è esportato come trigger Firebase. Lo scheduler è default-off e non ha wiring di trigger. Non risultano esportati da `index.js` handler di connessione OAuth, worker o trigger pianificato. I test unit/integration di questi moduli non equivalgono a un servizio attivo.
- La risposta `health` è esplicita: `employeeScheduleEmailIngestionCoreImplemented: true`, ma `employeeScheduleEmailWorkerEnabled: false`, `employeeScheduleEmailProviderConnectionsEnabled: false`, `employeeSchedulePdfParserEnabled: false`, `employeeDelegatedShiftAuthorizationImplemented: false`, `protectedEmployeeDataApisImplemented: false`. Questi flag descrivono capacità differenti; non devono essere riassunti come “ingestione email attiva” o “API dati dipendenti complete”.
- `functions/package.json` descrive il backend come scaffold isolato per test Firebase Emulator; il workflow esegue suite unit e Auth/Functions/Firestore Emulator con identità sintetiche. La presenza del workflow non dimostra una run riuscita sul commit corrente.

**Conseguenza per parità e attivazione**

La matrice di parità deve classificare ciascuna capacità in modo distinto: implementazione di libreria, handler callable esportato, trigger/worker attivo, integrazione provider, UI collegata e test end-to-end. Per questa revisione, assenze manager e mailbox schedulata restano non attive; roster e turni delegati restano negati. Non considerare i moduli isolati equivalenti a funzionalità disponibili nell'applicazione.

**Gate:** prima di dichiarare una funzione pronta, verificare export nel composition root, configurazione di deploy, collegamento UI, autorizzazione server-side, test Emulator end-to-end e run CI riferita al commit. Nessuna modifica runtime o di configurazione è stata apportata; nessun servizio è stato attivato.


### Audit supplementare — provisioning dipendente e coerenza dei binding (2026-11-29)

**Perimetro:** `employee-provisioning-service.js`, handler callable, `employee-binding-service.js`, `employee-binding.js`, `membership-policy.js`, `verify-identity.js`, `index.js` e test di provisioning/revoca. Analisi statica; non sono stati eseguiti test in questa sessione.

**Controlli positivi nel flusso attivo**

- Le callable `proposeEmployeeProvisioning`, `approveEmployeeProvisioning` e `revokeEmployeeBinding` sono esportate da `index.js`. L'identità deriva dal bearer token verificato con `checkRevoked=true`; è richiesta email verificata.
- Proposta e approvazione richiedono un membro admin canonico attivo, con autenticazione recente (finestra 5 minuti) e secondo fattore TOTP. La proposta ha scadenza di 24 ore.
- L'approvazione richiede un secondo UID amministratore distinto dal proponente, ricontrolla che entrambi siano ancora admin attivi e che il destinatario sia un membro canonico attivo.
- Creazione Employee, binding UID→Employee, binding inverso, controllo revisioni, transizione proposta e audit sono scritti nella stessa transazione Firestore. Collisioni su Employee o binding esistenti sono negate; non c'è sovrascrittura automatica.
- La revoca aggiorna entrambi i binding, incrementa la revisione del controllo e aggiunge l'audit nella stessa transazione. Il loader turni rifiuta binding revocati o revisioni incoerenti.
- I test Emulator presenti costruiscono fixture sintetiche e verificano approvazione a due persone, target inattivo, collisioni, account non valido, atomicità dei binding e revoca delle due direzioni.

**Limiti e ambiguità da non ignorare**

1. `verificationRef` è validato solo come stringa ID opaca e conservato nella proposta. Il commento del servizio chiarisce che non è prova crittografica né sostituto della verifica umana. Il codice non dimostra chi abbia svolto il controllo, quale evidenza abbia esaminato o che la persona corrisponda al UID target. La procedura umana deve essere definita, tracciata e verificata fuori da questo campo.
2. Il modulo separato `employee-binding.js` usa uno schema diverso (`profileId`) e dichiara che il path canonico e il provisioning non sono ancora approvati. Il flusso attivo di provisioning e autorizzazione turni usa invece `employeeId` e le collezioni `employeeBindingsByUid/ByEmployee`. Il modulo separato non è importato dal composition root `index.js`; non va considerato prova di un secondo binding runtime né mescolato allo schema attivo senza decisione di migrazione.
3. I test callable verificano derivazione dell'attore e rifiuto di campi extra, ma i test Emulator di provisioning invocano direttamente i servizi. La combinazione copre servizio e handler separatamente; non equivale a un singolo test end-to-end che attraversi callable Functions Emulator, verifica token Auth Emulator e transazione Firestore Emulator per l'intero ciclo.
4. La revoca del binding non sospende automaticamente la membership dell'utente né cancella lo storico Employee/placement. Il risultato atteso è negare il collegamento al dipendente; eventuale sospensione account/membership è un'operazione distinta e deve restare esplicita.

**Gate richiesti**

- Definire e documentare il protocollo di verifica umana dell'identità target e la gestione dell'evidenza; mantenere `verificationRef` come semplice riferimento non autorevole finché non esiste un processo verificabile.
- Scegliere formalmente un solo schema Employee/binding e classificare `employee-binding.js` come legacy/isolato oppure pianificare una migrazione esplicita; non unire `profileId` e `employeeId` implicitamente.
- Aggiungere un test integrato callable + Auth Emulator + Firestore Emulator con identità sintetiche per proposta, approvazione da secondo admin, collisione, revoca e successivo diniego di lettura turni.

**Esito:** il percorso canonico `employeeId` ha solide garanzie transazionali nel servizio e test Emulator mirati; l'identificazione umana del destinatario e la coesistenza di un modulo binding alternativo restano punti da chiudere prima di considerare il provisioning pienamente pronto per la fusione. Nessun dato reale, credenziale reale o servizio Firebase di produzione è stato usato o modificato.


### Audit supplementare — storico assegnazioni, trasferimenti e turni storici (2026-11-29)

**Perimetro:** `employee-placement-service.js`, `employee-shift-firestore-authorization.js`, `employee-shift-service.js`, `department-transfer-service.js`, `organization-mutation-service.js`, `index.js` e test di placement/turni/trasferimento. Analisi statica del branch; test non eseguiti in questa sessione.

**Garanzie presenti nel codice**

- Il servizio placement modella intervalli semiaperti `[validFrom, validUntil)`: un trasferimento chiude la collocazione precedente esattamente alla data di inizio della nuova, evitando sovrapposizione sul confine.
- Prima del trasferimento ricontrolla account, Employee attivo, revisioni, entrambi i binding UID↔Employee e corrispondenza delle revisioni; richiede una sola collocazione valida alla data e rifiuta intervalli sovrapposti o storico malformato.
- Aggiornamento della collocazione precedente, creazione della nuova, incremento di `placementRevision` e audit sono nella stessa transazione. Il test Emulator include un tentativo concorrente: una sola delle due operazioni sulla stessa data può riuscire.
- L'autorizzazione turni ricostruisce lo storico e pretende che il numero di record coincida con `placementRevision`; richiede una sola collocazione alla data del turno e confronta i riferimenti memorizzati nel turno con la collocazione canonica.
- Trasferimento di reparto e archiviazione di reparto/sede rifiutano risorse che hanno storico placement, per non spezzare i riferimenti storici. L'archiviazione controlla anche le membership ancora assegnate.

**Gap funzionali e di integrazione**

1. `employee-placement-service.js` è un servizio interno con dipendenze di autorizzazione e caricamento organizzativo iniettate. Non è importato né esposto da `functions/src/index.js`: non esiste nel punto d'ingresso esaminato una callable di creazione iniziale o trasferimento Employee. Il test Emulator invoca direttamente il servizio e inietta `authorizeActor` e `loadActiveOrg`; non prova un flusso di produzione completo né la risoluzione reale dei permessi e dell'organizzazione.
2. Il trasferimento Employee cambia la collocazione storica, ma non aggiorna nella stessa transazione la membership del dipendente. L'autorizzazione turni richiede che gli scope della membership corrispondano alla sede/reparto della collocazione alla data. Se la membership resta limitata al vecchio reparto, l'accesso ai turni successivi al trasferimento può essere negato; se viene sostituita con il nuovo scope, l'accesso ai turni del vecchio reparto può essere negato. Serve una decisione esplicita su scope multipli e validità temporale, o un modello di autorizzazione storico coerente; non ampliare automaticamente gli scope.
3. Il caricamento dello storico è limitato a 500 collocazioni per Employee (query a 501 per rilevare overflow). Oltre il limite, le operazioni protette falliscono chiuse. È un limite di sicurezza esplicito, ma manca una strategia documentata di archiviazione/partizionamento che preservi la verifica completa della revisione.
4. La validazione data in `employee-placement-service.js` accetta date ISO a quattro cifre tramite `Date.parse` e round-trip, ma non impone un anno minimo applicativo. Anche gli anni 0000–0099 possono superare il controllo JavaScript: aggiungere un limite di dominio esplicito prima di usare queste date in dati reali.
5. I controlli di autorizzazione turni richiedono che sede e reparto della collocazione siano ancora `active`. Le callable di archiviazione attuali impediscono di archiviare risorse con placement storico, riducendo il rischio di bloccare i turni passati; questa dipendenza deve restare coperta da test quando si introdurranno nuove modalità di dismissione o migrazione.

**Gate richiesti**

- Prima di dichiarare disponibile il trasferimento Employee, collegare il servizio a una callable autenticata e revocation-checked, con autorizzazione canonica non iniettata da UI/client, caricamento reale di sede/reparto nella transazione e test integrato Auth/Functions/Firestore Emulator.
- Definire come membership e scope seguono i trasferimenti senza concedere accesso retroattivo o futuro non autorizzato; testare lettura dei turni prima e dopo la data di trasferimento e dopo una modifica scope.
- Definire gestione dello storico oltre 500 record e introdurre un limite temporale applicativo per le date, con test sui confini.

**Esito:** la logica interna di placement ha una struttura transazionale utile e test mirati, ma il trasferimento Employee non è attivato come callable e il rapporto tra storico placement e scope membership non è risolto. Non considerare trasferimenti tra reparti/sedi una funzione pronta per la fusione. Nessun runtime, dato reale o configurazione Firebase è stato modificato.


### Audit supplementare — proposte di modifica turno, approvazione personale e concorrenza (2026-11-29)

**Perimetro:** `employee-shift-callable-handlers.js`, `employee-shift-service.js`, `employee-shift-firestore-authorization.js`, `employee-schedule-proposal-firestore-adapter.js`, `index.js` e test callable/Auth/Functions/Firestore Emulator. Analisi statica; test non eseguiti in questa sessione.

**Controlli positivi verificati**

- Le callable esportate sono `proposeOwnEmployeeShiftChanges`, `listOwnEmployeeShiftProposals`, `approveOwnEmployeeShiftProposal` e `rejectOwnEmployeeShiftProposal`. L'identità viene derivata da bearer token con `verifyIdentity`; il verifier configurato nell'entrypoint usa `verifyIdToken(token, checkRevoked)`.
- L'utente può operare soltanto sul proprio Employee ricavato dal binding canonico. Proposta, lettura, approvazione e rifiuto ricaricano membership e binding nella transazione; l'approvazione ricontrolla stato pending, proprietario/proponente, permesso decide e scope.
- L'approvazione ricontrolla revisioni attese dei turni, stato attivo, collocazione storica alla data del turno e scope. La data di un turno esistente è immutabile nella proposta update.
- Creazione, aggiornamento o cancellazione del turno, snapshot della revisione precedente, audit, decisione e transizione della proposta sono applicati nella stessa transazione. La decisione duplicata è impedita dal documento decisione e dallo stato della proposta.
- I lock per dipendente/data sono aggiornati atomicamente con le modifiche; la transazione verifica anche le collisioni con turni attivi non modificati. Il test Auth+Functions+Firestore Emulator include due approvazioni concorrenti sulla stessa data, cancellazione e ricreazione con incremento della revisione lock.
- Le mutazioni dirette callable `createOwnEmployeeShift`, `updateOwnEmployeeShift`, `deleteOwnEmployeeShift` sono esplicitamente disabilitate; il flusso previsto è proposta e approvazione personale. Il payload non può auto-dichiarare la provenienza email del datore.

**Limiti e condizioni da chiarire**

1. La semantica attuale è auto-approvazione del dipendente: `proposerUid` deve coincidere con l'UID che decide e le callable sono denominate `approveOwn`/`rejectOwn`. Non esiste approvazione manager/delegata. Non descrivere questa funzionalità come approvazione da parte del responsabile.
2. Le proposte manuali pending non hanno un campo di scadenza né un TTL applicativo visibile nel flusso esaminato. Le revisioni e lo scope vengono ricontrollati al momento dell'approvazione, quindi una modifica turno o una revoca/variazione di scope può far fallire la decisione; per proposte di sola creazione resta invece possibile approvare successivamente se account, membership, binding, placement e scope sono ancora validi. Va decisa una finestra di validità e una politica esplicita per proposte obsolete.
3. Il modulo adapter per proposte da email del datore applica controlli su job, lease/fencing, hash allegato, idempotenza e provenienza dichiarata verificata. Tuttavia la health function dichiara provider connections e worker disabilitati; il codice adapter non equivale a ingestione email attiva. L'approvazione dipendente accetta la sorgente employer solo se i campi di provenienza verificata sono presenti, ma la catena end-to-end di acquisizione non è attivata nell'entrypoint.
4. Il test Auth+Functions+Firestore Emulator attraversa le callable e verifica il caso concorrenziale e le mutation dirette disabilitate. I test di servizio coprono revisioni, collisioni, audit e validazioni. Nel test integrato esaminato non è stata trovata una sequenza esplicita che crei una proposta, revochi o modifichi membership/binding/placement prima dell'approvazione e verifichi il diniego; il controllo è presente nel codice, ma questa regressione merita un test dedicato.
5. Il caricamento collisioni è limitato a 200 turni per le date coinvolte e rifiuta oltre il limite. È un comportamento fail-closed; la capacità e il messaggio operativo per casi densi vanno considerati nel dimensionamento.

**Gate richiesti**

- Documentare chiaramente che l'approvazione corrente è personale e non manageriale; mantenere ogni flusso manager/delegato negato finché non esistano autorizzazione e DTO specifici.
- Definire scadenza e invalidazione delle proposte pending, inclusa la gestione delle proposte di sola creazione e dei cambi di collocazione.
- Aggiungere test integrati che, dopo la proposta, sospendano membership, revochino binding, cambino scope o trasferiscano il placement, quindi verifichino il diniego e l'assenza di scritture parziali.
- Mantenere separati i test del parser/adapter email dall'affermazione di disponibilità del worker; nessuna attivazione provider o trigger senza decisione esplicita.

**Esito:** il flusso personale di proposta/decisione è implementato nelle callable con controlli transazionali, revisioni e serializzazione per data. Non è un workflow di approvazione manager; le proposte manuali non hanno scadenza esplicita e mancano test di regressione integrati per revoca/cambio scope intervenuti dopo la proposta. Nessun servizio email è stato attivato. Nessun runtime, dato reale o configurazione Firebase è stato modificato.


### Audit supplementare — provenienza email aziendali e confine di fiducia PDF (2026-11-29)

**Perimetro:** `employee-schedule-email-ingestion.js`, `employee-schedule-email-ingestion-firestore-persistence.js`, `employee-schedule-proposal-firestore-adapter.js`, `mailbox-connection-service.js`, `mailbox-owner-identity-verifier.js`, worker/composition/scheduler e test relativi. Analisi statica; nessun provider reale collegato e nessun test eseguito in questa sessione.

**Controlli presenti**

- L'ingestion core richiede mittente normalizzato presente in `connection.allowedSenders`, e pretende da `verifyMessage` `authenticated=true`, `senderAllowed=true`, DMARC pass e almeno uno tra DKIM/SPF pass.
- Il collegamento mailbox richiede un actor canonico attivo; la modalità personale è riservata al membro Employee e l'indirizzo della casella deve corrispondere all'email canonica. La modalità shared richiede il permesso esplicito `manageSharedMailboxConnections`.
- I connettori Gmail/Microsoft hanno un verifier identità con endpoint fissi, token server-side, redirect disabilitati e confronto email esatto; OAuth state è hashato, monouso e con scadenza di 10 minuti.
- PDF limitato a 10 MiB, controllo magic header, scanner obbligatorio fail-closed, parser con confidenza minima 0,98, mapping Employee canonico, limiti su documenti/turni e blocco delle corrispondenze ambigue. L'assenza di una riga nel PDF non genera cancellazioni.
- Hash SHA-256 allegato, idempotenza provider+connection+messageId+hash, lease/fencing e persistenza transazionale della proposta impediscono retry stale e scrittura diretta del calendario. La proposta contiene hash e metadati minimali, non i byte del PDF.
- L'adapter Firestore ricontrolla job, lease mailbox, connessione attiva, account e binding UID↔Employee nella transazione di creazione proposta.

**Gap di provenienza da chiudere prima di attivare**

1. `verifyMessage` è una dipendenza iniettata nel core. Nei test esaminati viene sostituita da uno stub che restituisce sempre DMARC/DKIM/SPF pass; non è stata individuata un'implementazione provider-specific concreta nel composition root o un verifier end-to-end che estragga e verifichi gli header originali, l'allineamento DMARC e la catena di autenticazione. Quindi il controllo è un contratto richiesto al chiamante, non una garanzia già fornita dal repository.
2. `connect()` normalizza e salva `allowedSenders` ricevuti dall'actor, ma non esegue una procedura indipendente di verifica che il mittente/dominio appartenga davvero al datore di lavoro. DMARC/DKIM/SPF dimostrano aspetti di autenticazione del dominio mittente, non che quel dominio sia il datore corretto. In modalità shared un indirizzo scelto dall'actor non diventa automaticamente una fonte aziendale autorevole.
3. Il proposal adapter verifica `sourceVerified === true` come booleano e il formato del mittente, non una prova crittografica o un'attestazione firmata del verifier. Il confine è sicuro solo se l'adapter resta invocabile esclusivamente da codice server trusted e se il risultato del verifier concreto è vincolato a connessione, messageId, mittente, header e hash dell'allegato; questa catena non è dimostrata end-to-end dai test attuali.
4. `mailbox-owner-identity-verifier.js` prova l'identità della casella Google/Microsoft, non l'identità del mittente del singolo messaggio né il rapporto contrattuale con l'azienda. Gli altri provider dipendono da adapter iniettati.
5. Il worker, il composition root e lo scheduler sono moduli non pubblicati: scheduler default-off, nessun trigger Firebase esportato, provider connections e worker disabilitati, parser PDF di produzione non attivato. I test unitari/Emulator non equivalgono a ingestione operativa.
6. Il core accetta `application/octet-stream` se i byte iniziano con `%PDF-`; è una tolleranza MIME, non una validazione completa del formato. Lo scanner e il parser reali devono essere selezionati, isolati, versionati e verificati su fixture avversarie prima dell'attivazione.

**Gate richiesti**

- Implementare verifier provider-specific che operi sugli header originali, con parsing rigoroso di Authentication-Results/Received e verifica di allineamento DMARC; rifiutare header non attendibili inseriti dal mittente e non accettare risultati booleani provenienti dal client.
- Definire un onboarding verificabile dei mittenti aziendali: prova del dominio o conferma tramite canale indipendente e audit dell'approvatore. L'allowlist deve avere stato/provenienza/versione, non essere considerata verificata per il solo fatto di essere stata salvata.
- Vincolare la prova di autenticazione al messaggio e allegato esatti, con record server-side non falsificabile e idempotenza che includa l'identità provider del messaggio; mantenere hash e retention del documento secondo policy esplicita.
- Aggiungere test integrati con header sintetici validi, non allineati, spoofati e ambigui; allowlist non verificata; messaggio inoltrato; mailbox revocata durante il batch; allegato alterato e retry concorrenti.
- Non attivare provider, parser, scheduler o trigger finché verifier, onboarding mittenti, secret vault, scanner, parser e test end-to-end non sono completi e approvati.

**Esito:** il core di ingestione e la persistenza proposta hanno controlli di isolamento, idempotenza e fail-closed, ma la prova che un PDF provenga effettivamente dal datore di lavoro non è ancora implementata come catena verificata nel repository. La presenza di DMARC/DKIM/SPF come dipendenze e di un allowlist configurabile non basta a dichiarare attendibile il mittente. Nessun runtime, dato reale, credenziale o configurazione Firebase è stato modificato.


### Audit supplementare — ciclo di vita credenziali mailbox, refresh e revoca (2026-11-29)

**Perimetro:** vault astratto e adapter Google Secret Manager CAS, OAuth refresh/revocation, coordinator token lifecycle, lease Firestore, connection service, cleanup worker, journal/review e test. Analisi statica; nessun secret reale, provider OAuth o ambiente Firebase di produzione utilizzato.

**Controlli positivi**

- Il modulo `mailbox-credential-vault.js` non scrive token in Firestore: delega a un backend segreto e restituisce solo un riferimento opaco scoped ad account/connection. Il backend astratto richiede cifratura e access control, ma non li implementa da sé.
- L'adapter Google Secret Manager valida il formato del riferimento e usa un puntatore Firestore a versione del secret. Il refresh usa compare-and-swap sulla versione e verifica nella stessa transazione il lease mailbox (owner, fencing token, scadenza e revocationPending).
- Le operazioni di sostituzione/refresh sono legate a un journal durevole; il backend rifiuta l'assenza del journal salvo esplicita opzione di test. Le risposte ambigue e i completamenti non registrabili aprono una revisione manuale invece di ripetere ciecamente una scrittura provider.
- Il coordinator rilegge il token dopo aver acquisito il lease, mantiene il refresh token precedente se il provider non ne restituisce uno nuovo, usa endpoint OAuth fissi e non segue redirect. I token non vengono restituiti al client dalle callable esaminate.
- La revoca locale prima disabilita il refresh, registra un ticket durevole, elimina il secret e soltanto dopo completa audit e stato `revoked`. Il worker di cleanup verifica il gate `revocationPending`, applica retry/backoff limitati e porta i casi esauriti a ticket/alert per revisione.
- La connessione personale richiede mailbox uguale all'email canonica del dipendente; la connessione condivisa richiede permesso esplicito. I metadati Firestore contengono il riferimento al secret, non il token.

**Limiti e rischi residui**

1. Il vault generico è un'interfaccia: `putSecret/deleteSecret` devono essere implementati da un backend sicuro. La sicurezza effettiva dipende dalla configurazione IAM, cifratura, audit, retention e accesso runtime al Secret Manager. La sola presenza del modulo non prova che il backend sia configurato o attivo.
2. L'implementazione Google CAS usa Secret Manager e Firestore, ma il suo corretto comportamento operativo dipende dai mapper trusted, dal journal, dai lease e dalle policy IAM passate dal composition root. Non è esportata/attivata da `functions/src/index.js`; non c'è callable di connessione, refresh o revoca mailbox pubblicata nel punto d'ingresso.
3. Per Microsoft Graph il servizio dichiara esplicitamente che la revoca remota generalizzata non è supportata dal percorso OAuth delegato implementato. La revoca locale e cancellazione del secret impediscono l'uso da questa app, ma non equivalgono a revoca garantita del grant presso Microsoft: serve procedura provider/utente e comunicazione chiara dello stato.
4. Se la revoca remota Google fallisce, il servizio non deve dichiararla completata; la connessione locale resta comunque da disabilitare e ripulire. Va definito un flusso di riconciliazione che distingua revoca locale, cancellazione secret e revoca provider, senza un singolo stato ambiguo.
5. Il refresh invia il client secret OAuth come parametro form-urlencoded. La protezione dipende dal secret manager/configurazione server-side e dai log/strumenti di tracing: occorre dimostrare che body, token, header e risposte provider non siano registrati. I test unitari non provano policy di logging o IAM.
6. Il cleanup ha un numero massimo di tentativi; dopo l'esaurimento rimane una condizione di revisione/alert, non una prova di cancellazione. Non dichiarare eliminati i segreti quando il ticket è exhausted o la revisione manuale non è risolta.
7. L'adapter di inizializzazione `storeSecret` e quello CAS di refresh sono contratti distinti. Va verificato che il backend concreto di prima scrittura usi lo stesso progetto/secret naming, IAM, versioning e policy di distruzione del backend CAS, senza finestre in cui un secret orfano o una versione precedente resti accessibile.
8. Il codice non dimostra una policy completa di retention/distruzione delle versioni Secret Manager né un inventario automatico dei secret orfani fuori dai ticket. Occorrono riconciliazione periodica e prova di cancellazione/version destruction, mantenendo audit non sensibili.

**Gate richiesti**

- Collegare il vault a un progetto Secret Manager dedicato con IAM least-privilege, cifratura, audit log senza payload e policy versioni/retention/distruzione esplicite; verificare che nessun token o client secret compaia in log, errori, Firestore o DTO.
- Dimostrare con test Emulator/integration e staging sintetico la sequenza completa: OAuth connect, primo secret write, refresh/rotazione refresh token, CAS concorrente, lease scaduto, revocationPending, revoke, cleanup retry, secret già assente, errore audit e ticket exhausted.
- Separare e rendere osservabili gli stati `local_refresh_disabled`, `secret_deleted`, `provider_revocation_confirmed` e `manual_review_required`; per Microsoft documentare la procedura di revoca del grant e non presentare la cancellazione locale come revoca remota.
- Aggiungere una riconciliazione periodica dei secret orfani e delle versioni non correnti, con approvazione e audit prima della distruzione; non cancellare automaticamente riferimenti ambigui o cross-scope.
- Non attivare connessioni, refresh o cleanup schedulato: i moduli restano isolati e l'entrypoint non li esporta. Richiedere verifica CI sul commit d'attivazione e test provider sintetici prima di qualsiasi rollout.

**Esito:** il progetto contiene un disegno robusto di vault, CAS, lease, journal e cleanup fail-closed; tuttavia è un insieme di moduli non pubblicati e dipende da configurazione Secret Manager/IAM e policy di retention non dimostrate. La revoca Microsoft è esplicitamente solo locale nel codice presente. Non considerare le credenziali mailbox pronte per uso operativo o fusione. Nessun runtime, configurazione, segreto o dato reale è stato modificato.


### Audit supplementare — revoca membership, binding e disattivazione account (2026-11-29)

**Perimetro:** `revocation-service.js`, membership policy/callable exports, provisioning e binding, shift authorization, organizzazione e test Emulator. Analisi statica di codice e test; nessun dato reale o ambiente di produzione usato.

**Controlli presenti**

- `revokeMembership` richiede account attivo, admin canonico attivo e membership target valida; impedisce di revocare l'ultimo admin canonico e aggiorna membership + audit event nella stessa transazione.
- Il resolver delle autorizzazioni e le callable turni rileggono membership effettiva. Una membership revocata non supera più il controllo, quindi l'accesso ai turni personali viene negato anche se il token Firebase resta valido.
- `revokeEmployeeBinding` richiede admin con identità verificata e TOTP recente; revoca i due binding UID↔Employee, incrementa la revisione del controllo e scrive audit nella stessa transazione.
- I dati Employee, placement e turni storici non vengono cancellati automaticamente dalla revoca binding: evita distruzione implicita dello storico e mantiene separati account identity e record lavorativo.
- La policy membership usa intervalli effettivi `validFrom/validUntil`, ruoli e scope canonici; il token non costituisce da solo autorizzazione.

**Gap e rischi**

1. `revokeMembership` è un servizio interno ma non risulta esportato da `functions/src/index.js` né collegato a una callable. La suite Emulator lo invoca direttamente; non dimostra un percorso amministrativo effettivamente disponibile dall'app.
2. Non è presente una callable di sospensione/chiusura dell'account canonico. Le operazioni protette controllano `account.status === active`, quindi un account reso inattivo lato trusted backend verrebbe negato, ma manca il workflow operativo per farlo, approvarlo e registrarlo.
3. La revoca membership e la revoca Employee binding sono due operazioni distinte e non atomiche tra loro. La prima blocca l'accesso attraverso membership; la seconda invalida l'associazione UID↔Employee. Serve una procedura orchestrata per cessazione rapporto, compromissione account e uscita da un singolo account, con ordine, retry e audit definiti.
4. La revoca membership non chiude `validUntil` e cambia `status` in `revoked`; il record conserva i campi temporali precedenti. È coerente con il controllo di stato attuale, ma la semantica temporale dell'evento deve essere esplicita nei report e nelle query storiche.
5. La cancellazione dell'account Firebase Auth non è equivalente alla revoca della membership in ogni account e non deve essere usata come unico meccanismo: le membership sono multi-account e il backend deve negare immediatamente ogni scope interessato. Non è stato trovato un workflow di cancellazione Auth collegato a revoca globale, binding e retention.
6. La revoca Employee binding non sospende la membership: l'utente può restare membro e accedere alle altre risorse consentite dal ruolo/scope, mentre perde l'accesso Employee. Questo è un confine intenzionale ma deve essere esplicitato nell'interfaccia amministrativa.
7. I test Emulator verificano revoca, ultimo admin, audit duplicato e dinieghi; non è stata dimostrata una prova end-to-end con callable esportata, Auth Emulator revocato, più account dello stesso UID, revoca membership durante operazioni concorrenti e cleanup di credenziali mailbox.

**Gate richiesti**

- Esportare un flusso callable di revoca membership con verifica token revocation-checked, MFA recente, due-person approval dove richiesto, audit immutabile e test callable+Auth+Firestore Emulator.
- Definire stati e workflow distinti per: revoca da singolo account, sospensione temporanea, cessazione rapporto Employee, revoca binding e cancellazione globale identità; non confondere i relativi effetti.
- Implementare un orchestratore idempotente per cessazione/compromissione che applichi prima il blocco autorizzativo, poi invalidi binding/connessioni mailbox, registri gli esiti e mantenga lo storico Employee/turni secondo retention approvata.
- Definire il lifecycle account (active/suspended/closed), chi può sospenderlo/riattivarlo, gestione ultimo admin, versionamento, audit e blocco coerente di tutte le callable.
- Aggiungere test concorrenti e multi-account: revoca mentre una callable è in corso, token ancora valido, account chiuso, membership scaduta, binding attivo/revocato e connessione mailbox attiva; verificare assenza di scritture parziali e nessuna cancellazione dello storico.
- Non cancellare documenti Employee, placement, turni o audit per effetto della sola revoca. Retention e cancellazione devono essere processi separati, autorizzati e verificabili.

**Esito:** i controlli di autorizzazione negano correttamente l'accesso quando membership/account/binding non sono attivi, e i servizi di revoca hanno transazioni e audit. Tuttavia la revoca membership non è esposta come callable, non esiste un workflow di sospensione/chiusura account e manca un orchestratore per coordinare cessazione, binding e mailbox. Il ciclo di vita amministrativo non è quindi completo per uso operativo o fusione. Nessun runtime, dato, credenziale o configurazione Firebase è stato modificato.


### Audit supplementare — accesso allo storico dopo revoca e conservazione dati (2026-11-29)

**Perimetro:** privacy locale, history audit, session/lifecycle, Employee shift service e Firestore authorization. Analisi statica; nessuna lettura di dati personali reali, nessuna cancellazione o esportazione eseguita.

**Evidenze**

- Lo storico DSM locale registra eventi di turni, profili, impostazioni e assenze nella stessa transazione IndexedDB. Il servizio espone metadati minimali e non payload o valori precedenti; non è un audit immutabile, backup o sistema di restore. IndexedDB non è cifrato dal componente.
- La separazione account DSM è logica e client-side. Il lifecycle coordinator può invalidare risultati stale e pulire viste collegate, ma il wiring UI non è universale e non sostituisce autenticazione/autorizzazione.
- Nel backend Employee, l'autorizzazione turni richiede account, membership, binding reciproco, Employee attivo, controllo revisioni, storico placement integro e scope corrispondente. Di conseguenza la revoca membership/binding o lo stato Employee non attivo blocca anche le letture self dei turni storici tramite il medesimo percorso.
- I turni e gli eventi audit backend restano conservati dopo la revoca binding; non è stata individuata una API separata di accesso storico post-cessazione, né una procedura di export autorizzato per ex dipendenti o responsabili.
- Lo storico placement è caricato con limite 501 e le operazioni protette negano se supera 500 record o se il conteggio non coincide con placementRevision. È un fail-closed utile, ma non una strategia di archiviazione/partizionamento.
- La documentazione privacy dichiara che Firebase e servizi connessi possono trattare dati fuori dal dispositivo; la modalità OCR/AI locale non equivale a modalità local-only né a certificazione legale.
- Non è emersa una policy tecnica completa per retention, legal hold, export, cancellazione selettiva, backup/restore e distruzione verificabile dei dati Employee/turni/audit.

**Gap e rischi**

1. La revoca che blocca l'accesso operativo impedisce anche l'accesso personale allo storico precedente. Non esiste un percorso storico separato con identità verificata, scope limitato, durata e audit, né una procedura di consegna/export prima della cessazione.
2. Non esiste una policy per distinguere dati operativi correnti, storico lavorativo, audit di sicurezza, dati locali personali e segreti mailbox; applicare una cancellazione uniforme sarebbe rischioso e potrebbe distruggere prove o obblighi di conservazione.
3. Il servizio History DSM è locale, non cifrato e non resistente a modifiche dirette IndexedDB; non va presentato come prova ufficiale di turni o modifiche.
4. Le schermate operative non sono universalmente collegate al lifecycle coordinator: una vista non integrata potrebbe mantenere dati già caricati in memoria dopo switch/logout, anche se il backend nega le richieste successive.
5. Il limite di 500 placement può bloccare tutte le operazioni protette e quindi anche consultazione/gestione dei turni storici per dipendenti con storici lunghi.
6. Nessuna evidenza di test end-to-end su export autorizzato, revoca durante export, cancellazione account con più account associati, retention scaduta, legal hold, restore e verifica di assenza residui.

**Gate richiesti**

- Definire una matrice di retention per categoria, titolare, finalità, base autorizzativa, periodo, legal hold, destinatari export e procedura di cancellazione; approvazione umana e legale prima dell'implementazione.
- Separare accesso ai turni correnti da accesso storico post-cessazione: identità forte, soli record del dipendente, intervallo temporale e DTO minimali, scadenza, audit, nessun accesso manager implicito.
- Definire export firmato/integrità verificabile e minimizzato, con tracciamento di chi lo genera e consegna sicura; non usare `verificationRef` testuale come prova crittografica.
- Collegare lifecycle coordinator a tutte le viste/cache dell'app o dimostrare un composition root universale; testare switch/logout durante letture, export e operazioni pendenti.
- Progettare archiviazione placement oltre 500 senza indebolire i controlli storici; mantenere verifica di integrità e paginazione limitata.
- Implementare cancellazione e retention come processi separati e idempotenti, con inventario dei residui su Firestore, Secret Manager, backup e dispositivi; non cancellare audit o storico in base alla sola revoca.
- Aggiungere test Emulator/browser sintetici per accesso storico prima/dopo revoca, export, account multi-tenant, vista stale, retention, legal hold, cancellazione e restore.

**Esito:** i dati storici non vengono eliminati automaticamente, ma la revoca dell'identità Employee blocca anche la consultazione self dello storico attraverso le API correnti. Il progetto non dimostra ancora una policy di retention/export/cancellazione né una modalità di accesso storico post-cessazione. Non dichiarare pronto il trattamento dello storico per uso operativo o fusione. Nessun runtime, dato, segreto o configurazione è stato modificato.


### Audit supplementare — cifratura, copertura e ripristino backup legacy (2026-11-29)

**Perimetro:** export JSON/cifrato e restore in `index.html`, design PREPARE/COMMIT, harness e adapter test-only. Ispezione statica; nessun file personale aperto, nessun backup creato/decifrato/ripristinato.

**Controlli presenti**

- Export cifrato v3 usa AES-256-GCM per il payload e per avvolgere una chiave dati casuale; PBKDF2-HMAC-SHA256 deriva separatamente la chiave da password e codice di recupero, con salt e IV casuali e AAD distinti per payload e wrapper.
- La creazione del backup v3 prova a decifrare il contenitore sia con password sia con codice di recupero prima del download.
- Il decoder conserva compatibilità con v2 AES-256-GCM/PBKDF2; per v2 il decoder accetta iterazioni tra 100.000 e 5.000.000. V3 applica lo stesso intervallo ai wrapper.
- Il backup JSON non cifrato e quello cifrato contengono params, profile, shifts e extra quota/real/tpl/skills. La UI non invia automaticamente questi file a Firebase.
- Il modello HAR-001..018 verifica PREPARE/COMMIT/rollback in memoria e l'adapter reale ha test read-only di validazione/quarantena. Sono fixture e modelli, non esecuzione del restore runtime.

**Gap P0**

1. L'export standard e cifrato omette `leavePayslip`, storico modifiche e archivio formazione separato. Non c'è manifest di copertura versionato nel file; un utente può ragionevolmente scambiare il backup per completo.
2. Il restore reale modifica params, profile, shifts ed extra in sequenza. Filtra turni incompleti, genera ID mancanti e deduplica; queste trasformazioni non sono sottoposte a una preview completa né a conferma per singolo elemento.
3. Lo snapshot di undo conserva riferimenti precedenti a params/profile/shifts e solo quota/real/tpl in extra; omette skills e leavePayslip. Se una fase successiva fallisce, il catch mostra errore ma non ripristina esplicitamente le scritture già avvenute.
4. Anche il percorso Annulla non è un rollback integrale: può ripristinare solo le sezioni presenti nello snapshot parziale. Le modifiche a skills e leavePayslip possono quindi sopravvivere all'annullamento.
5. Il restore usa `cleanX` per ricostruire extra; se il backup standard non contiene leavePayslip, il valore può essere normalizzato a null e sovrascrivere quello esistente. Campo assente non è trattato in modo distinto da campo vuoto/escluso.
6. Il JSON non cifrato contiene dati personali e lavorativi in chiaro; non è protetto da password o autenticazione. Deve essere trattato come documento sensibile quando scaricato, copiato o condiviso.
7. Il cifrato v3 protegge riservatezza e integrità del contenitore, ma non risolve completezza, provenienza, freschezza, ownership o autorizzazione del ripristino. Chi possiede file e segreto può ripristinarlo; il contenitore non prova che sia l'ultimo backup né che appartenga all'account attivo.
8. Il decoder non implementa una policy anti-rollback o confronto di revisioni/freschezza: un backup valido ma vecchio può sostituire turni e parametri recenti. Non è previsto un confronto conflitti affidabile prima della scrittura.

**Limiti della prova**

- HAR-001..018 è un modello test-only, non importa il codice restore di produzione e non dimostra transazioni atomiche o rollback multi-store.
- I test adapter reali esercitano solo funzioni read-only e riconciliazione; non eseguono il ripristino.
- La presenza dei test nel runner non dimostra che siano stati eseguiti. In questa sessione non sono stati eseguiti test e non è stata trovata una run CI sul commit corrente.
- La specifica PREPARE/COMMIT è proposta documentale, non implementata.

**Gate richiesti prima di qualsiasi uso su dati da preservare**

- Implementare manifest esplicito di schema e copertura con stato incluso/escluso/assente per ogni store e dominio; mostrare l'anteprima prima del ripristino.
- Separare PREPARE senza scritture da COMMIT con conferma legata a fingerprint del piano e snapshot target; rifiutare piani obsoleti.
- Usare transazione atomica o journal/staging con rollback completo di tutti i domini interessati; in caso di rollback non verificabile entrare in recovery-required e bloccare ulteriori mutazioni.
- Non generare ID, filtrare, deduplicare o normalizzare record senza conteggio, motivazione e approvazione esplicita.
- Definire comportamento distinto per campo assente, vuoto, null, invalido ed escluso; preservare di default i dati non rappresentati nel backup.
- Aggiungere test collegati al codice runtime con fault injection dopo ogni fase, deep equality dell'intero stato, undo, idempotenza, backup v2/v3 golden, password/codice errati, ciphertext/tag alterati, file malformati e limiti dimensione.
- Definire avvisi e istruzioni per la custodia del backup plaintext; mantenere password e codice di recupero separati dal file e non registrarli in log.
- Non importare backup legacy nel DSM Core e non usare restore legacy per migrazioni finché i gate P0 non sono superati.

**Esito:** la cifratura v3 ha primitive moderne e autenticazione GCM, ma il perimetro del backup è incompleto e il restore runtime non è atomico né annullabile integralmente. Un restore può perdere o sovrascrivere dati locali, inclusi campi esclusi dal backup. Il ripristino legacy resta BLOCCATO per dati reali e fusione. Nessun runtime, backup, dato, segreto o configurazione è stato modificato.


### Audit supplementare — riconciliazione multi-sorgente e identità dei record (2026-11-29)

**Perimetro:** `inspectLegacyReconciliation`, `inspectLegacyArchive`, adapter read-only, pagina DSM e `tools/legacy-report.js`. Analisi statica di codice e test esistenti; nessun export reale selezionato e nessuna importazione eseguita.

**Controlli presenti**

- La riconciliazione accetta da 2 a 100 snapshot e confronta turni, ID legacy, parametri/profilo e dati extra; non sceglie una fonte vincente e dichiara sempre `automaticImportAllowed: false`.
- I turni sono confrontati con una firma composta da data, tipo, sede, orari, indicatori e ore. Gli ID sono confrontati separatamente: stesso ID e contenuto differente produce conflitto; record uguali con ID diversi o assenti possono essere segnalati come duplicati potenziali.
- I confronti delle qualifiche usano testo normalizzato NFKC, maiuscole/minuscole e spazi, più ente, date, scadenza e ore. Corrispondenze e collisioni per titolo sono conteggiate; non viene eseguito merge automatico.
- L'inventario archivio riconosce snapshot correnti/pre-backup, chiavi per-utente, storico, archivio formazione e backup cifrati; non espone i suffissi per-utente né decifra i backup.
- Il report multi-file limita dimensione e numero file, legge i file nel browser, omette nomi originali e dettagli personali dal report scaricabile e non scrive su storage o servizi remoti.

**Gap e rischi**

1. **Nessuna prova di identità tra fonti.** Le etichette `Export 1...` sono assegnate dalla UI e non attestano account, dipendente o dispositivo. Il profilo confrontato non contiene una chiave Employee canonica; nome/ruolo legacy sono dati modificabili e non verificati. La somiglianza di nome, ruolo, turni o qualifiche non deve mai essere usata per associare un archivio a un account o a un Employee.
2. **Provenienza e freschezza non sono dimostrate.** Gli export non hanno una firma server-side, un identificativo di dispositivo verificato, una revisione monotona o un timestamp attendibile comune. Un file valido può essere vecchio, duplicato, copiato o alterato prima dell'analisi. AES-GCM del backup cifrato autentica il contenuto rispetto alla chiave, ma non l'identità del proprietario né che sia la copia più recente.
3. **La riconciliazione non costruisce un piano record-level di decisione.** Restituisce conteggi e stato sintetico; non definisce per ogni record quale fonte prevalga, chi approvi il conflitto, né un riferimento stabile e verificabile alla decisione. Non può essere trattata come specifica di import.
4. **Il matching delle qualifiche non è un'identità univoca.** Coppie con firma identica ripetuta vengono abbinate per posizione nel gruppo; i casi sono marcati ambigui e richiedono review, ma le coppie conteggiate non dimostrano che si tratti dello stesso attestato. Stesso titolo con metadati differenti è solo candidato da verificare.
5. **L'archivio formazione separato non è collegato dalla UI di riconciliazione corrente.** L'adapter accetta opzionalmente `archiveEntries` e sa confrontare `tg_training_local_v1` con le qualifiche negli export; `tools/legacy-report.js` invoca però `inspectLegacyReconciliation(candidates)` senza tale argomento. La pagina corrente quindi non esegue quel confronto e non prova la completezza della formazione storica.
6. **Le chiavi per-utente sono solo conteggiate nell'inventario archivio.** I suffissi vengono intenzionalmente omessi e non esiste una procedura che dimostri a quale account appartengano, che accoppi snapshot online/extra o che individui la copia corrente.
7. **Il report aggregato sacrifica la tracciabilità operativa.** Omette nomi file, ID e ragioni dettagliate; è una scelta privacy corretta, ma non fornisce da solo un registro di decisioni per una migrazione. Occorre un fascicolo di review separato, minimizzato e custodito.
8. **La firma turno non è una prova di unicità.** Due turni legittimi possono avere gli stessi campi; un ID mancante o modificato rende più debole la correlazione. I gruppi duplicati sono candidati, non autorizzano cancellazione o deduplicazione.
9. **La funzione confronta al massimo 100 fonti, mentre l'archivio separato e le chiavi per-utente richiedono un flusso distinto.** Nessun risultato attuale prova di aver inventariato tutte le copie conservate su tutti i dispositivi/account.

**Gate richiesti**

- Associare ogni fonte a un'identità canonica soltanto dopo autenticazione e verifica indipendente dell'ownership; usare un binding UID↔Employee server-side già approvato. Nome, email, ruolo, filename e label non sono chiavi di identità.
- Registrare per ogni fonte hash del file, schema/versione, data di acquisizione, origine dichiarata, revisore e stato di attendibilità; distinguere metadati dichiarati da quelli verificati e non trattare timestamp client come prova.
- Acquisire separatamente le chiavi per-utente e gli archivi `tg_change_history_v1`/`tg_training_local_v1` con inventario completo e pairing esplicito, senza esportare PIN/hash/salt; rendere la UI capace di passare l'archivio validato alla riconciliazione.
- Produrre una matrice decisionale per record con source reference, hash/identificatore, esito (keep/duplicate/conflict/quarantine), motivazione e approvatore; nessuna decisione automatica su collisioni o dati personali.
- Definire un criterio di precedenza verificabile per copie divergenti (non semplicemente il timestamp più recente) e richiedere revisione umana per ogni conflitto, record ambiguo e campo assente.
- Collegare test sintetici a UI e adapter: fonti della stessa persona/due persone, identità non verificata, export alterato/vecchio, stesso ID con payload differente, turni uguali legittimi, qualifiche ripetute, archivi formazione assenti e pairing errato, limite fonti/file e report privacy.
- Solo dopo la review, progettare un import PREPARE/COMMIT indipendente dal restore legacy, con mapping canonico, ownership server-side, idempotenza, transazione/rollback e log di decisione.

**Esito:** il confronto read-only è utile per scoprire differenze e candidati duplicati, ma non stabilisce chi sia il proprietario delle fonti, quale copia sia autorevole o quali record debbano essere uniti. La UI attuale non collega l'archivio formazione separato al confronto multi-file. La riconciliazione è quindi diagnostica, non una base sufficiente per associare persone o importare dati. Nessun runtime, dato, credenziale, account o configurazione Firebase è stato modificato.


### Audit supplementare — schema Core, isolamento record e coerenza dei turni (2026-11-29)

**Perimetro:** IndexedDB schema/repository/service-validation, servizi turni Core, backend Employee shift service/authorization e test browser/Emulator. Analisi statica di implementazioni e test presenti; nessuna migrazione o scrittura dati eseguita.

**Garanzie presenti**

- IndexedDB DSM schema v2 crea object store separati per accounts, profiles, settings, shifts, absences, history, migration_jobs e migration_quarantine. I record account-scoped hanno indice `accountId` e indice composito unico `accountId_id`; il repository legge e modifica attraverso l'account attivo e la chiave composta.
- Le operazioni create/update/delete dei domini con history scrivono record e metadato evento nella stessa transazione IndexedDB. Le modifiche usano revisioni attese per rilevare update concorrenti.
- Test browser includono upgrade v1→v2 con conservazione di un profilo, collisione dello stesso ID tra account, cambio account durante operazioni pendenti, conflitti di revisione e validazione dei turni.
- Il backend colloca turni sotto `accounts/{accountId}/employeeShifts/{shiftId}`, memorizza Employee e placement canonici, revisioni e audit; i test Emulator verificano binding, scope, placement storico, DTO minimizzato e range date.
- I repository locali generano ID casuali con `crypto.randomUUID` o `getRandomValues` e rifiutano di operare senza account context attivo.

**Disallineamenti e rischi**

1. **Calcolo ore divergente:** `src/core/services/shift-service.js` conserva il valore `hours` fornito dall'utente anche quando sono presenti orari iniziale/finale; `functions/src/membership/employee-shift-service.js` ricalcola invece le ore dalla coppia oraria e ignora il valore fornito. Lo stesso turno (es. 08:00–16:00 con hours=7.5) può quindi avere rappresentazioni differenti nei due domini. Prima di migrare serve una regola canonica per pause, arrotondamenti, turni notturni e ore manuali.
2. **Policy anni/data incoerente:** il validator Core usa `setUTCFullYear` e i test `SVC-005A` accettano esplicitamente date dell'anno 0096. I validator backend in `employee-shift-service.js`, `employee-shift-firestore-authorization.js` e placement service usano regex ISO + parsing/round-trip senza un limite minimo di anno. La validità tecnica della data non equivale a validità nel dominio lavorativo; il perimetro 0000–0099 resta non escluso in modo uniforme e contrasta con la regola di progetto di evitare tali anni.
3. **Schema locale e backend non equivalenti:** IndexedDB usa un envelope comune `id/accountId/revision/schemaVersion/data`; Firestore usa documenti e campi di dominio con `employeeId`, placement, status e audit. Non è presente uno schema-versioned mapper unico che documenti conversione, valori mancanti, unità e provenienza per ogni campo.
4. **Identificativi non intercambiabili:** l'ID locale di un turno è generato dal repository; l'ID Firestore è selezionato dal chiamante trusted/backend e legato ad account/Employee. Non esiste una regola che autorizzi a riutilizzare ID locali come Employee ID, UID, placement ID o shift ID server-side.
5. **History locale non è audit server-side:** gli eventi IndexedDB registrano tipo entità, ID e revisioni, non un hash chain o firma. Sono modificabili da chi controlla il browser/storage; non vanno usati per autorizzare migrazioni o attestare provenienza.
6. **Versionamento non omogeneo:** `schemaVersion` è presente nell'envelope locale e nel documento account Firestore, ma non emerge un contratto di compatibilità end-to-end tra versione IndexedDB, versione export legacy, DTO callable e schema documenti Firestore.
7. **Migrazione schema limitata:** il test v1→v2 dimostra il caso sintetico del profilo conservato e l'aggiunta degli store, non la conversione/validazione di tutti i record storici, record senza accountId, duplicati preesistenti o recovery da upgrade interrotto su tutti gli object store.
8. **Job di migrazione non eseguono import:** il repository consente solo mode `read-only`; gli stati `approved`, `ready-to-execute` e `completed` sono elencati ma non raggiungibili dalle transizioni attuali. È coerente col gate di sola lettura, ma non costituisce un workflow di migrazione approvata.

**Gate richiesti**

- Definire un contratto dati canonico e mapper versionati Core↔legacy↔backend con unità, timezone, semantica dei campi assenti/null, provenienza e compatibilità.
- Unificare il calcolo ore e documentare pause, attraversamento mezzanotte, turni multipli, valori manuali e arrotondamenti; aggiungere test identici su Core e backend per gli stessi casi.
- Stabilire un limite minimo e massimo di date di dominio e applicarlo uniformemente a Core, legacy adapter, callable, placement, query range e fixture. Rifiutare anni 0000–0099 secondo policy, senza trasformazioni silenziose.
- Mantenere ID locali separati da UID/Employee/placement/shift server-side; ogni associazione deve essere prodotta da binding server-side e da un piano di migrazione approvato.
- Aggiungere test di upgrade IndexedDB con fixture sintetiche complete, record malformati/orfani, duplicati, abort a ogni fase e verifica di tutti gli store; non dedurre la riuscita dal solo caso profilo.
- Definire schemaVersion per ogni payload/documento e strategia di upgrade/rollback compatibile; non promuovere gli eventi History locali a prova o fonte di autorizzazione.
- Conservare la modalità read-only finché identità, ownership, mapper e restore/import atomico non sono approvati.

**Esito:** l'isolamento account-scoped e le revisioni locali sono buone basi, ma il modello locale e quello Firestore non sono ancora equivalenti. Sono emersi due rischi concreti di divergenza: calcolo ore non uniforme e accettazione di anni 0000–0099. Il Core non è pronto per una migrazione dati automatica o una fusione senza contratto canonico e test incrociati. Nessun runtime, schema, dato, account o configurazione Firebase è stato modificato.


### Audit supplementare — semantica economica, cedolini e saldi assenze (2026-11-29)

**Perimetro:** legacy `index.html`, `src/core/services/profile-service.js`, `absence-service.js`, repository profilo/assenze, DTO e loader employment-profile, decisione D-02 e mapping legacy. Analisi statica; nessun cedolino o dato personale reale è stato caricato o usato.

**Riscontri**

- Il mapping D-02 esistente è prudente: distingue candidati retributivi, campi non retributivi e trattenute escluse; non esiste ancora uno schema payroll, DTO, permission o callable per leggere compensi. Payroll resta deny-by-default.
- Il Core locale conserva 17 parametri numerici in un oggetto piatto. Applica default a zero a molti campi e `ore_turno=7.25`; questi valori sono fallback tecnici, non valori contrattuali verificati.
- Un solo `profile.effective_date` copre l'intero profilo; non esiste decorrenza separata per paga base, scatti, straordinario, notturno, domenica, piantonato o buono pasto.
- L'interfaccia legacy dichiara che il contratto non è identificato e che nessuna tabella contrattuale è applicata automaticamente. Il dizionario delle diciture cedolino è personale e locale; l'associazione OCR/alias è assistenza all'inserimento, non prova del significato contabile.
- Il loader server D-01 restituisce soltanto CCNL, sezione, livello, mansione e data decorrenza. Non restituisce parametri economici. Il mapper ammette il codice CCNL `HV17` e tre sezioni, ma il campo CCNL/sezione non prova da solo il contratto individuale né autorizza un calcolo paga.
- Il modello assenze Core registra intervalli datati e tipizzati (`ferie`, `permesso`, `malattia`), ma non rappresenta quote maturate, godute o residue. Il legacy conserva invece saldi aggregati (`quota.ferie`, `quota.perm`) e un riepilogo cedolino separato (`leavePayslip`, maturate/godute/residue). Non esiste un mapper che riconcili questi saldi con gli intervalli di assenza.
- `AbsenceService` valida date e intervalli, ma consente record sovrapposti; il riepilogo segnala le sovrapposizioni e conta giorni calendario unici per categoria. Non calcola maturazione contrattuale, festività, part-time, arrotondamenti, conversione ore/giorni o saldo progressivo.
- I parametri legacy includono anche contributi, imposte e trattenute aggregate. Il mapping D-02 li esclude dal self-read approvato; non devono essere copiati nel DTO D-01 né reintrodotti indirettamente in un profilo generico.

**Rischi di migrazione**

1. Copiare un default zero come se fosse un valore verificato può cancellare o falsare un dato contrattuale reale.
2. Riutilizzare la singola data decorrenza del profilo per tutti i componenti economici può attribuire importi al periodo sbagliato.
3. Sommare `paga_base`, `scatti` e `altre_fisse` senza definizioni di lordo/netto, periodo e inclusione può produrre doppio conteggio.
4. Trattare `straordinario_perc` e `straordinario_ora` come equivalenti o cumulabili senza una formula approvata può sovrastimare o sottostimare la paga.
5. Trasferire `quota.ferie/perm` o `leavePayslip` negli intervalli assenza, o viceversa, confonde saldo contabile e singoli eventi. Nessuna conversione automatica è giustificata.
6. Conteggiare intervalli sovrapposti come assenze distinte può duplicare giorni; il riepilogo attuale li segnala ma non decide quale record prevalga.
7. Le etichette OCR, le diciture personalizzate e i valori letti da un cedolino non dimostrano autenticità, completezza o decorrenza contrattuale.

**Gate richiesti**

- Approvare un dizionario semantico per ogni voce: natura, unità, valuta, periodo, lordo/netto, formula, eleggibilità, cumulo, arrotondamento e fonte autorevole.
- Sostituire il profilo economico piatto con componenti separati e intervalli di validità non sovrapposti, revisione e provenienza verificata; mantenere ogni componente non definito in quarantena.
- Non materializzare default zero come dato reale: distinguere assente, sconosciuto, non applicabile e valore verificato.
- Tenere D-01 (dati contrattuali descrittivi) separato da D-02 (compensi) e dalle trattenute escluse; ogni futuro DTO deve essere allowlist e self-only.
- Definire un modello separato per saldo ferie/permessi e per eventi di assenza, con regole approvate di maturazione, unità, conversione, festività e riconciliazione; non inferire i saldi dalle sole date.
- Aggiungere fixture sintetiche per decorrenze differenti, importi mancanti/zero, voci aggregate, OCR ambiguo, sovrapposizioni, conversione ore/giorni e variazioni contrattuali. Confrontare risultati con esempi attesi approvati dal responsabile del dominio.
- Non importare cedolini, trattenute, saldi o valori economici nel Core fino all'approvazione formale del contratto dati e della permission dedicata.

**Esito:** non è ancora possibile garantire equivalenza economica tra legacy e Core. Il profilo descrittivo D-01 è intenzionalmente ristretto; D-02 non è implementato. I saldi ferie/permessi legacy non sono equivalenti agli intervalli di assenza Core. La migrazione di importi e saldi deve rimanere esclusa e in quarantena finché le semantiche e le regole di calcolo non siano approvate. Nessun runtime, permission, callable, account, cedolino o dato reale è stato modificato.


### Audit supplementare — privacy operativa, cambio account, esportazione e cancellazione (2026-11-29)

**Perimetro:** privacy boundary, account lifecycle, coordinatore cross-tab, BaseRepository, HistoryService/UI/CSV e specifica lifecycle. Analisi statica di documenti e codice; nessun dato reale, export o account è stato utilizzato.

**Controlli presenti**

- Il HistoryService espone DTO minimizzati: data, categoria, azione, descrizione e revisioni; non espone ID entità, nomi, importi, orari o payload. Il CSV riusa questi DTO e neutralizza i prefissi tipici delle formule di foglio elettronico.
- Le modifiche a turni, profili, impostazioni e assenze registrano metadati History nella stessa transazione IndexedDB del record.
- Il coordinatore lifecycle invalida le generazioni, svuota il contesto, scarta risultati obsoleti e prova ad abortire le transazioni di scrittura pendenti. La session factory condivide il coordinatore tra repository e servizi.
- Il bridge cross-tab trasmette solo messaggi minimali di invalidazione, senza accountId o record; test sintetici coprono il comportamento tra schede.
- La documentazione privacy distingue correttamente OCR/AI locale dai servizi connessi: Firebase e altri provider possono trattare dati fuori dal dispositivo. Il manifest AI è ancora disabilitato e senza asset, quindi la promessa di AI offline non è attualmente verificata.

**Limiti e rischi**

1. **UI non integrata universalmente:** solo la pagina cronologia risulta collegabile al coordinatore e solo se il chiamante passa esplicitamente l'istanza. L'app operativa legacy, Firebase UI e le altre viste non hanno un composition root universale che garantisca pulizia DOM/cache e scarto dei risultati stale.
2. **Cross-tab best-effort:** il bridge è opzionale e non persistente; schede sospese/offline o aperte dopo una notifica possono non riceverla. Il canale non autentica i messaggi e non è una barriera di autorizzazione. Una notifica falsa può al più causare invalidazione/denial-of-service locale, non deve mai concedere accesso.
3. **Logout non cancella i dati:** la sessione invalida il contesto, ma IndexedDB resta persistente e non cifrato. Non è implementato un processo verificato di cancellazione selettiva o distruzione delle chiavi per dispositivo/account.
4. **Abort non equivale a rollback garantito:** il coordinatore tenta l'abort delle scritture ancora pendenti; una transazione già completata non può essere annullata. Le letture readonly vengono invalidate al ritorno, non necessariamente abortite.
5. **History non è audit immutabile:** gli eventi sono metadati locali, modificabili da chi controlla il browser/storage, senza hash chain o firma. Il CSV è un export volontario ma non un export completo dei dati né una prova forense.
6. **Export e retention non unificati:** backup JSON in chiaro, backup cifrati, CSV cronologia, archivio formazione separato, localStorage e IndexedDB hanno perimetri distinti. Non emerge un inventario unico di copie, scadenze, revoche, legal hold, cancellazione e verifica della distruzione su tutti i dispositivi/backup.
7. **Privacy AI non pronta:** asset OCR/AI offline non presenti nel manifest; la modalità local-only richiederebbe inoltre disattivare Firebase, mailbox, condivisione e funzioni remote. La documentazione non autorizza a dichiarare il sistema integralmente locale.
8. **Dati residui e viste non collegate:** anche se repository e cronologia DSM sono isolati correttamente quando configurati, non è dimostrato che tutte le viste legacy, cache, storage locali e schede si svuotino su logout, sospensione membership o revoca binding.

**Gate richiesti**

- Inventario dei dati per store e dispositivo: categorie, finalità, copie, esportazioni, provider, retention, titolare operativo e cancellazione.
- Composition root obbligatorio per ogni vista, repository e cache; test end-to-end A→B, logout, revoca membership/binding, schede multiple, risultati tardivi e UI legacy/Firebase.
- Protocollo cross-tab persistente e verificabile con gestione delle schede sospese/riaperte; mantenerlo come sola invalidazione, mai come autorizzazione.
- Definire cancellazione separata da logout: selezione account, conferma, enumerazione delle copie, cancellazione idempotente, verifica esito e gestione backup/retention obbligatoria.
- Cifrare i dati locali sensibili con chiavi gestite e ciclo di vita documentato; non confondere cifratura backup con cifratura IndexedDB.
- Verificare export/import con minimizzazione, avvisi sui file in chiaro, protezione formula injection, tracciabilità e custodia; non usare History locale come audit ufficiale.
- Non dichiarare AI offline o local-only fino a bundle asset verificato, test offline/zero richieste esterne e disattivazione esplicita dei servizi remoti per il profilo interessato.

**Esito:** esistono buone misure di minimizzazione e invalidazione nel perimetro DSM, ma non una garanzia uniforme sull'intera applicazione. Logout, cambio account e revoca non equivalgono a cancellazione dei dati persistenti; IndexedDB resta non cifrato. L'esportazione cronologia è minimizzata ma non è audit ufficiale. La postura privacy complessiva non è ancora pronta per uso operativo multi-account o fusione. Nessun runtime, account, storage, dato personale o configurazione Firebase è stato modificato.


### Audit supplementare — confine Auth/UI, rinnovo sessione e superfici amministrative (2026-11-29)

**Perimetro:** adapter Firebase DSM, session factory/lifecycle, coordinatore di rinnovo, endpoint `resolveAuthorization`, callable protette e entrypoint legacy `firebase-ui-v3-13.js`. Analisi statica di codice e test; nessun login reale, token o account utilizzato.

**Controlli presenti**

- L'adapter Firebase richiede email verificata, forza il refresh del token ID, delega la decisione a un resolver server-side e confronta UID, account selezionato e revisione della selezione prima di accettare il principal.
- L'endpoint canonico `resolveAuthorization` verifica il bearer token con controllo revoca, rilegge account e membership canonici e restituisce principal e scadenza breve (5 minuti).
- Le callable turni e profilo verificano autonomamente il bearer token e ricostruiscono membership/binding/placement sul server; la UI non è la fonte dell'autorizzazione.
- Il lifecycle Core invalida il contesto prima del cambio account/logout e tenta la pulizia delle risorse registrate. Le operazioni locali catturano generazione e account per scartare risultati tardivi.
- Il coordinatore rinnovo è fail-closed e protegge da risposte tardive con epoch, ma resta un modulo autonomo configurato dal chiamante.
- La UI Firebase legacy usa listener Auth e listener Firestore per aggiornare la presentazione; le regole Firestore costituiscono il confine effettivo delle operazioni legacy coperte, non il fatto che un pulsante sia nascosto.

**Gap e rischi**

1. **Rinnovo non integrato:** `firebase-auth-renewal-coordinator.js` dichiara di non osservare Firebase Auth e non è collegato automaticamente al session factory. La session factory accetta un adapter opzionale e attiva Firebase solo su chiamata esplicita. Non è dimostrato un flusso di produzione end-to-end che colleghi Auth state, resolver, selezione account, rinnovo a 5 minuti, invalidazione e UI.
2. **Scadenza locale non equivale a revoca immediata:** il lifecycle controlla `expiresAt` alle operazioni che catturano il contesto; non riceve autonomamente una notifica server di revoca membership. La garanzia effettiva dipende dalla nuova risoluzione e dai controlli server eseguiti da ogni callable protetta. Le viste che usano solo stato client non devono mostrare dati protetti come se la sessione fosse ancora valida.
3. **Doppio sistema di identità:** l'entrypoint legacy gestisce Auth, richieste e membership legacy, mentre DSM Core usa account/membership canonici e resolver separato. Non è presente un bridge approvato che trasformi una sessione legacy in principal DSM; non riutilizzare eventi UI, email, nome o ruolo legacy come credenziale canonica.
4. **Superficie admin legacy:** la visibilità del pannello e le azioni UI si basano sul valore admin configurato lato client, mentre le Firestore Rules confrontano una email letterale verificata. Non è un ruolo canonico basato su membership/claim e non deve essere migrato nel nuovo sistema come autorità. Le operazioni amministrative multi-scrittura restano non atomiche come già annotato nell'audit del ciclo amministrativo.
5. **Sessione e storage persistente:** invalidare il principal e svuotare viste non cancella IndexedDB né il contenuto già esportato. Una scheda sospesa o una vista legacy non collegata al lifecycle può conservare contenuto renderizzato; il test del solo adapter non dimostra il comportamento di tutte le schermate.
6. **Test a livelli separati:** i test adapter e renewal esercitano moduli isolati; le integrazioni Auth/Functions/Firestore esistenti coprono specifiche callable. Non risulta una prova unica UI→Auth→resolver→session lifecycle→rinnovo/scadenza→revoca membership→pulizia di tutte le viste, né un test end-to-end della UI amministrativa legacy con regole effettive.
7. **Risoluzione account:** il resolver canonico accetta un accountId come selettore non autorevole e poi verifica la membership per quel preciso account; il selettore non concede accesso. La lista account canonici ha limite 100 e fallisce oltre il limite, comportamento sicuro ma da gestire in UI senza fallback su account legacy.

**Gate richiesti**

- Definire un composition root unico per Auth, adapter, session factory, renewal coordinator e UI; rendere obbligatoria la revalidazione server-side e fail-closed a scadenza, revoca, cambio account e perdita rete.
- Aggiungere integrazione sintetica completa: login verificato, selezione account, principal server, scadenza/renewal, cambio account concorrente, risposta tardiva, revoca membership e binding, logout, errore di pulizia e ripresa.
- Collegare tutte le viste, cache e listener al lifecycle; testare contenuto già renderizzato, schede sospese/riaperte, logout e revoca mentre una richiesta è in volo.
- Separare formalmente identità legacy da identità canonica; nessuna promozione di email, display name, ruolo UI o evento custom a principal DSM.
- Sostituire il modello admin email-hardcoded con una fonte autorevole approvata e una callable atomica con schema/validazione; fino ad allora mantenere le operazioni admin legacy fuori dalla fusione.
- Verificare che ogni endpoint che usa Admin SDK applichi autorizzazione server-side corrente; Firestore Rules non proteggono automaticamente le callable Admin SDK.
- Gestire in modo esplicito il limite 100 account e mostrare errore/azione amministrativa, mai degradare a selezione legacy implicita.

**Esito:** i moduli canonici contengono buone difese server-side e contro race condition, ma non provano da soli un'integrazione completa con le schermate operative. Il coordinatore di rinnovo è autonomo; la UI legacy e il Core canonico restano due sistemi distinti. La superficie admin legacy continua a dipendere da identità hardcoded. Nessun runtime, policy, account, token, configurazione Firebase o dato è stato modificato.


### Audit supplementare — concorrenza, idempotenza e integrità delle approvazioni turno (2026-11-29)

**Perimetro:** `employee-shift-callable-handlers.js`, `employee-shift-firestore-authorization.js`, `employee-shift-service.js`, test callable e test Auth/Functions/Firestore Emulator. Analisi statica di implementazione e fixture; nessuna suite è stata eseguita in questa sessione.

**Controlli presenti**

- Le proposte sono limitate a 1–30 operazioni, validano campi e revisioni attese e memorizzano uno snapshot `before`; il client non può impostare account, Employee, placement o provenienza aziendale.
- L'approvazione rilegge nella stessa transazione account, membership, binding reciproco, Employee, storico placement, proposta, turni target e revisioni. Revoca o modifica concorrente dei documenti letti può causare retry o diniego.
- La decisione è protetta da un documento univoco per proposta e dalla transizione `pending`→`approved`/`rejected` nella stessa transazione delle modifiche: approvazione e rifiuto concorrenti non dovrebbero completarsi entrambi.
- Le approvazioni leggono e incrementano lock per dipendente/data nella stessa transazione delle scritture. Le collisioni di intervallo esatto sono ricontrollate contro i turni attivi invariati; revisioni precedenti vengono archiviate e audit, turni, decisione e stato proposta sono aggiornati atomicamente.
- Il test Auth + Functions + Firestore Emulator include due proposte concorrenti di creazione per stesso dipendente/data: si attende una sola approvazione, un solo turno attivo e revisione lock 1. Copre inoltre cancellazione e ricreazione con avanzamento lock a 2 e 3.
- Retry Firestore mantiene gli ID dei turni creati stabili durante i retry della singola transazione. Le mutazioni callable dirette restano disabilitate; il vecchio servizio interno separato usa revisioni attese e transazioni per turno/audit.

**Gap e rischi**

1. **Collisione significa duplicato esatto, non sovrapposizione temporale.** `shiftIdentityKey` confronta data, postazione normalizzata e orari identici. Due turni con intervalli parzialmente sovrapposti (es. 08:00–16:00 e 15:00–23:00) non sono bloccati da questo controllo. Serve una regola di dominio esplicita per turni sovrapposti, eccezioni e attraversamento mezzanotte; non presumere che ogni sovrapposizione sia sempre illegittima.
2. **Il lock è applicato al percorso di approvazione delle proposte.** Le callable dirette sono disabilitate, ma il servizio interno `employee-shift-service.js` conserva metodi create/update/delete. Prima di abilitarli o esporli, devono condividere lo stesso protocollo lock/collisione e la stessa policy di approvazione; altrimenti diventerebbero un percorso concorrente non coordinato.
3. **La prova concorrente è circoscritta.** Il test integrato verifica due creazioni concorrenti sulla stessa data e il ciclo delete/recreate. Non prova ancora due proposte concorrenti che modificano/cancellano lo stesso shift, approve contro reject della stessa proposta, trasferimento placement o revoca membership/binding mentre l'approvazione è in corso.
4. **La transazione garantisce atomicità Firestore, non l'intero processo esterno.** Non sono dimostrati test di fault injection su retry esauriti, timeout/risposta persa dopo commit, doppio invio callable da client e riconciliazione UI dello stato incerto. Il documento decisione aiuta a rileggere lo stato, ma il comportamento client idempotente va verificato.
5. **Proposte pendenti senza scadenza applicativa.** Non emerge una TTL o una policy esplicita di invalidazione temporale. Revisioni e autorizzazioni vengono ricontrollate all'approvazione, ma una proposta vecchia può restare visibile e tentare di essere approvata finché rimane `pending` e le condizioni sono ancora valide.
6. **Limiti query e conflitti:** la scansione turni esistenti è limitata a 200 record per dipendente/date e fallisce chiusa oltre il limite; va gestita senza fallback. I lock serializzano le approvazioni che li usano, ma non sostituiscono un vincolo canonico di unicità per ogni altro writer.
7. **Il servizio interno non equivale al percorso callable attivo.** I test del vecchio servizio usano authorizer e placement loader stub; non dimostrano che una sua futura esposizione sia protetta da Auth, membership e lock canonici.

**Gate richiesti**

- Definire e versionare la policy di sovrapposizione: intervalli semiaperti, pause, turni notturni, postazioni multiple, turni spezzati e casi leciti; implementarla identicamente in proposta, approvazione e ogni writer.
- Mantenere un solo percorso di scrittura: non esporre il servizio interno finché non riusa transazioni, lock, collision scan, autorizzazione e audit del flusso proposte.
- Aggiungere test Emulator concorrenti per update/update dello stesso shift, delete/update, approve/reject della stessa proposta, due proposte con intervalli parzialmente sovrapposti, revoca membership/binding e trasferimento placement concorrenti.
- Testare retry esauriti, timeout e risposta persa, reinvio della stessa callable, lettura dello stato dopo esito incerto e assenza di doppio audit/turno; definire un idempotency key lato richiesta se necessario.
- Definire scadenza e invalidazione delle proposte pendenti, con motivi di supersessione e comportamento UI; conservare la rivalidazione server-side al momento della decisione.
- Conservare il fail-closed oltre il limite 200 e documentare monitoraggio/gestione; verificare che nessun writer non coordinato possa ignorare i lock.

**Esito:** il percorso di approvazione ha una buona base transazionale e un test integrato concreto per due creazioni concorrenti sulla stessa data. La garanzia non copre ancora le sovrapposizioni parziali, tutti i conflitti tra operazioni e gli eventuali writer futuri. Non sono state eseguite suite o modifiche runtime; nessuna callable, autorizzazione, account o configurazione Firebase è stata attivata.


### Audit supplementare — ciclo di vita organizzativo e revoche concorrenti (2026-11-29)

**Perimetro:** `organization-callable-handlers.js`, `organization-mutation-service.js`, `organization-firestore-loaders.js`, `department-transfer-service.js`, `employee-placement-service.js`, `revocation-service.js` e test callable/Firestore Emulator. Revisione statica di codice e test esistenti; nessuna suite è stata eseguita.

**Controlli presenti**

- Le callable organizzative derivano `actorUid` da token verificato con controllo revoca, rifiutano campi identità forniti dal client e validano selettori, reason code e versione attesa.
- Le mutazioni organizzative rileggono account e membership canonica effettiva nella transazione; ruoli, permessi e scope sono verificati server-side. Creazione, archiviazione e trasferimento aggiornano risorsa e audit nella stessa transazione.
- Creazione reparto richiede sito attivo e manager nel relativo scope; trasferimento reparto richiede permesso e scope su entrambi i siti, versione attesa e siti attivi.
- Archiviazione sito/reparto è bloccata quando esistono placement storici e controlla assegnazioni membership attive; l'archiviazione del sito richiede prima la gestione dei reparti attivi.
- Il servizio di revoca membership rilegge account, attore, target e amministratori attivi nella transazione, valida le membership canoniche e impedisce di revocare l'ultimo admin account valido. Audit e revoca sono atomici.
- I test Emulator coprono trasferimenti concorrenti dello stesso reparto, archiviazioni con dipendenze, revoche concorrenti degli ultimi due admin, approvazione contro revoca e altre transizioni di membership. Sono fixture sintetiche, non esecuzioni verificate in questa sessione.

**Gap e rischi**

1. **Validazione date non uniforme:** `employee-placement-service.js` accetta date ISO valide anche negli anni 0000–0099; `organization-mutation-service.js` usa una validazione analoga per lo storico placement durante l'archiviazione. Ciò contrasta con la regola di progetto di escludere quegli anni e può far trattare come valido uno storico fuori dominio. Va introdotto un limite inferiore esplicito e applicato in tutti i validator/mapper pertinenti, con test di confine.
2. **Placement e membership non sono trasferiti insieme:** `transferEmployeePlacement` aggiorna lo storico Employee, ma non aggiorna membership manager/site. Il controllo turni richiede scope membership coerente con il placement storico alla data: dopo il trasferimento, l'accesso ai turni nuovi o storici può essere negato a seconda dello scope rimasto. Non ampliare scope automaticamente; serve un modello temporale/multi-scope approvato e una transazione coordinata.
3. **Placement service non è esposto da callable:** `employee-placement-service.js` resta servizio interno con `authorizeActor` e `loadActiveOrg` iniettati. Il test Emulator usa stub per entrambi e non dimostra l'intero percorso Auth + callable + membership/org reali. Nessun endpoint di create/transfer Employee è esportato da `index.js`.
4. **Archiviazione e trasferimento non equivalgono a disattivazione dipendente:** non esiste in questo perimetro un flusso unico che coordini stato Employee, membership, binding, accesso storico e conservazione. La revoca membership e quella del binding sono operazioni separate.
5. **Limiti query e crescita:** lo storico placement è limitato a 501 documenti e fallisce chiuso oltre 500; alcune verifiche di archiviazione interrogano collection group o intere collezioni senza un limite applicativo esplicito. Serve una strategia di partizionamento/archiviazione e limiti transazionali misurati prima di grandi organizzazioni.
6. **Revoca non è chiusura account:** `revokeMembership` marca la membership `revoked` e registra audit, ma non revoca token Auth, non elimina binding, Employee o dati, e non coordina altre membership dell'utente. Il backend deve continuare a rivalidare membership a ogni operazione protetta; il logout client da solo non è revoca.
7. **Il servizio di revoca non è una callable esportata in `index.js`.** Il test Emulator di membership lo invoca direttamente. Non è quindi dimostrata l'esposizione operativa end-to-end del processo di revoca canonica.

**Gate richiesti**

- Uniformare il dominio date con limite minimo esplicito (escludere anni 0000–0099) e testare 0099/0100, date impossibili, estremi e intervalli semiaperti.
- Definire il modello di scope dopo trasferimento Employee: storico autorizzativo temporale o multi-scope con finestre, revoche e DTO minimali; testare lettura dei turni prima/dopo trasferimento senza concedere accessi trasversali.
- Prima di esporre placement o revoca, aggiungere callable che derivino identità da token revocation-checked e risolvano membership/org reali dentro la stessa transazione; test Auth + Functions + Firestore Emulator senza authorizer stub.
- Definire un workflow approvato per cessazione/sospensione dipendente che coordini membership, binding, Employee, sessioni e conservazione; mantenere separati accesso corrente e accesso storico autorizzato.
- Stabilire limiti query e strategia oltre 500 placement, misurare costi/dimensioni transazione e rendere esplicito il fail-closed senza fallback.
- Aggiungere prove concorrenti archiviazione sito contro creazione reparto, archiviazione reparto contro nuovo placement, revoca membership contro ogni callable protetta e revoca binding contro trasferimento.

**Esito:** le mutazioni di sito/reparto e le revoche membership hanno una base transazionale e controlli canonici significativi, con test concorrenti sintetici già presenti. Il ciclo non è completo: placement Employee e revoca non hanno callable pubbliche nel backend, trasferimento Employee non coordina gli scope membership, e la validazione date accetta anni fuori dominio. Nessun runtime o dato è stato modificato.


### Audit supplementare — inviti, nomine amministrative e ciclo di vita dei privilegi (2026-11-29)

**Perimetro:** `canonical-membership-invite-service.js`, `canonical-membership-invite-callable-handlers.js`, `nomination-service.js`, `nomination-callable-handlers.js`, `employee-provisioning-service.js`, `membership-policy.js`, `functions/src/index.js` e test di servizio/callable. Analisi statica; nessuna suite eseguita.

**Controlli presenti**

- Gli inviti canonical richiedono admin account attivo, email verificata e TOTP recente; la proposta scade dopo 24 ore e richiede approvazione da un secondo admin ancora attivo.
- L'email invitata non è memorizzata in chiaro: viene conservato un HMAC SHA-256 con chiave server `DSM_INVITE_EMAIL_HMAC_KEY`. La claim richiede token verificato con controllo revoca, email verificata corrispondente e sito ancora attivo.
- L'invito crea membership solo al momento della claim dell'UID verificato; impedisce una seconda membership per lo stesso UID. Proposta, approvazione, claim e rispettivi audit sono transazionali.
- Il provisioning Employee richiede due admin distinti, entrambi con TOTP recente e membership attiva. L'approvazione verifica il proposer ancora admin, il target ancora member e l'assenza di Employee/binding già riservati; Employee, binding reciproci, control, decisione e audit sono atomici.
- Il servizio di nomina admin prevede proposta con scadenza 24 ore, approvazione da admin diverso, rivalidazione del proposer e cancellazione da parte del solo proposer con audit. I test unitari coprono MFA, scadenze, proposer revocato, approvazione distinta e cancellazione.
- I callable handler per inviti e provisioning derivano UID/claims dal bearer token verificato con `checkRevoked=true` e rifiutano campi identità extra del client.

**Gap e rischi**

1. **Nomine amministrative non attive nel composition root:** `nomination-callable-handlers.js` dichiara deliberatamente che non è collegato a `onCall`; `functions/src/index.js` non esporta create/approve/cancel nomination. La permission `dsm:manage:admin-nominations` è quindi presente nel modello ma non corrisponde a un flusso operativo pubblicato. Non esporre senza gate e test Auth + Functions + Firestore Emulator.
2. **Scope della nomina non verificato contro risorse canoniche:** `approveAdminNomination` valida forma/ruolo/scopeIds e la policy membership, ma non legge il sito/reparto indicato per verificare che esista, appartenga all'account e sia attivo. Un manager/member potrebbe essere creato con scope sintatticamente valido ma inesistente o archiviato. L'invito invece controlla il sito in proposta e di nuovo in claim: allineare la nomina a questo requisito.
3. **Possibile sovrascrittura di membership revocata:** la nomina rifiuta solo un target già `active`; se esiste un documento membership `revoked`/`inactive`, `tx.set(targetRef, membership)` lo sostituisce e può cancellare lo stato e i metadati storici precedenti. Richiedere un workflow esplicito di riattivazione con revisione/nuovo evento o una nuova identità documentale, senza sovrascrivere la traccia di revoca.
4. **Cancellazione nomina:** il servizio controlla admin e proposer, ma non valida esplicitamente `createdAt`/`expiresAt` durante cancel; una nomina scaduta può essere cancellata, che è sicuro per l'accesso ma va definito come transizione terminale e audit coerente.
5. **Dipendenza operativa dalla chiave HMAC inviti:** la chiave è letta da environment e il flusso fallisce chiuso se assente/corta, ma non è dimostrato provisioning Secret Manager, rotazione, versione della chiave o migrazione digest durante rotazione. La perdita/rotazione non coordinata rende le invite già approvate non claimabili.
6. **Inviti approvati pendenti:** la proposta e la claim hanno expiry, ma non è descritto un job di pulizia/chiusura né una vista operativa per scaduti e approvati non riscattati. Nessun job deve cancellare automaticamente l'audit o riutilizzare inviteId.
7. **Prove di test non equivalenti a end-to-end:** i test invite/provisioning verificati sono harness in-memory o test callable con servizi stub; non dimostrano un flusso unico Auth Emulator + Functions callable + Firestore Emulator per invito, approvazione, claim, provisioning e revoca. I test nomination sono unitari/handler; nessun callable pubblico esiste.
8. **Ruolo admin non ha percorso di assegnazione attivo:** la membership policy consente admin account-scoped, ma la nomina non è pubblicata. Non aggiungere admin direttamente via client, email hardcoded o modifica Firestore manuale come workaround.

**Gate richiesti**

- Prima di collegare le nomine: validare sito/reparto e account attivi nella stessa transazione dell'approvazione, compreso scope type e policy ruolo; testare risorsa inesistente, archiviata, cross-account e archiviazione concorrente.
- Vietare `tx.set` su membership esistente revocata/inattiva; definire riattivazione esplicita, revisionata e auditata senza cancellare la storia, con test concorrenza claim/nomina/revoca.
- Definire lifecycle invite: expiry, invalidazione per revoca proposer/approver o archiviazione scope, retry claim, cleanup e retention audit; mantenere HMAC key in Secret Manager con versione/rotazione e procedura di migrazione.
- Aggiungere integrazione Auth + Functions + Firestore Emulator per invito→seconda approvazione→claim verificata, provisioning Employee→binding→revoca e nomina/cancellazione; testare token revocato, MFA scaduta, doppio submit e operazioni concorrenti.
- Non esporre `nomination-callable-handlers.js` finché scope referential integrity, riattivazione membership, rate/abuse controls e audit retention non sono definiti e verificati.

**Esito:** inviti e provisioning hanno separazione proponente/approvatore, MFA recente, verifica identità e transazioni solide. La nomina admin è solo servizio/handler interno non esportato; inoltre la sua approvazione non verifica l'esistenza dello scope e può sovrascrivere una membership non attiva. Il modello privilegi non è pronto per attivazione o fusione. Nessun runtime, membership, account o segreto è stato modificato.


### Audit supplementare — configurazioni Firebase, segreti e confini di distribuzione (2026-11-29)

**Perimetro:** `firebase-config.js`, `firebase-config.example.js`, `firebase-client.js`, `firebase-ui-v3-13.js`, `firestore.rules`, `functions/src/index.js`, `functions/src/membership/canonical-membership-invite-service.js`, `functions/package.json`, workflow CI, `functions/firebase.json`, `local-ai-assets.json`, `local-ai-bootstrap.js`, `sw.js` e documento privacy. Analisi statica dei file raggiunti; nessuno scan automatico di segreti o cronologia Git è stato eseguito.

**Configurazioni e protezioni osservate**

- `firebase-config.js` contiene Firebase Web API key, projectId, authDomain, appId e bucket. Sono identificatori/configurazione client destinati a essere pubblici nella Web App Firebase, non una service-account key né una password server. Non vanno trattati come segreti; la sicurezza deve dipendere da Auth, Rules, App Check dove previsto e controlli server-side.
- `firebase-config.js` dichiara `enabled: true`, nonostante il commento dica che l'integrazione è disattivata. `firebase-ui-v3-13.js` avvia il flusso quando il flag è true e importa Firebase SDK da `gstatic`; quindi l'integrazione legacy è attiva nel codice distribuito. Il gate DSM canonical Auth è distinto e resta disabilitato.
- La stessa configurazione e `firestore.rules` contengono l'email amministrativa letterale. È una configurazione d'identità fragile e già documentata: non è un segreto, ma non costituisce un ruolo canonico o una prova indipendente di autorizzazione. Le Rules legacy consentono all'admin così identificato operazioni ampie su `members`, `accessRequests`, `notifications` e `updates`.
- La chiave `DSM_INVITE_EMAIL_HMAC_KEY` è letta da environment e il servizio rifiuta chiavi sotto 32 caratteri. Il workflow backend usa un valore sintetico esplicito solo per CI Emulator. Nei file esaminati non è documentato il provisioning/rotazione della chiave in Secret Manager per un eventuale runtime reale; il backend è descritto come scaffold Emulator-only.
- `functions/package.json` usa Firebase Admin SDK e Firebase Functions, ma il pacchetto è dichiarato privato e dedicato ai test Emulator. `functions/firebase.json` configura solo Auth, Functions e Firestore Emulator. Il workflow usa progetto `demo-*`, chiavi sintetiche e permessi GitHub `contents: read`; le action checkout/setup-node sono referenziate a SHA.
- `local-ai-assets.json` è `enabled: false` con lista vuota; il bootstrap non abilita modelli remoti e il service worker rifiuta asset AI non installati/verificati. Non dichiarare OCR/Qwen offline pronto. Il codice client carica invece Firebase SDK da `gstatic`, per il flusso cloud legacy.

**Gap e rischi**

1. **Flag e commento contraddittori:** `enabled: true` attiva login/registrazione/richieste/approvazioni legacy, mentre commento e messaggio UI suggeriscono un'integrazione disattivata. Questa ambiguità può indurre a credere che dati e identità restino locali. Correggere documentazione/UI o configurazione solo dopo una decisione esplicita sul servizio legacy; non disabilitare unilateralmente il flusso.
2. **Identità admin hardcoded:** l'email compare in config client e Firestore Rules. La modifica dell'indirizzo richiede più file e deploy Rules; non esiste nel percorso legacy un ruolo admin canonico con membership e audit. Non aggiungere indirizzi alternativi o segreti nel bundle.
3. **Regole legacy larghe:** `isAdmin()` abilita create/update/delete di `members` senza schema rigoroso; il client esegue più scritture separate per approvazione/sospensione/notifica. Il sistema canonical a due admin è separato e non protegge automaticamente questo percorso legacy.
4. **Gestione HMAC incompleta:** environment variable e fixture CI sono visibili, ma non è provata la gestione runtime: Secret Manager, IAM minimo, rotazione/versioning, recovery e migrazione digest. Non usare il valore sintetico CI in ambienti diversi dall'Emulator.
5. **Assenza di prova di secret scanning:** la revisione dei file principali non dimostra che nessun token, chiave privata, credenziale OAuth o segreto sia presente in altri file, asset, commit storici, issue o log. Non è stato lanciato GitHub secret scanning né uno scanner locale; nessuna attestazione di repository pulito.
6. **Dipendenze CDN:** il client legacy importa Firebase SDK da `https://www.gstatic.com/firebasejs/10.14.1/`. È un confine di rete esterno atteso per Firebase, non un asset AI offline. Non equivale a zero richieste esterne e va incluso nel threat model/CSP/SRI e nella documentazione privacy.
7. **Ambiente backend non pronto per produzione:** description/package/config attestano scaffold Emulator-only; nessun deploy, IAM, secrets runtime, App Check, region, rate limiting, alerting o policy logging di produzione è dimostrato in questo audit. Non distribuire `functions` sulla base dei soli test Emulator.

**Gate richiesti**

- Decidere e rendere coerente lo stato del Firebase legacy (`enabled`, commenti, UI e documentazione), mantenendo separato il gate canonical DSM; validare con test browser la configurazione scelta.
- Sostituire il privilegio admin basato su email con fonte canonica approvata, claim/membership server-side e audit; migrare Rules/UI in modo coordinato, senza lasciare un bypass legacy.
- Prima di un runtime reale, provisionare HMAC e ogni segreto server in Secret Manager, IAM least privilege, versioning/rotazione/recovery, log senza payload sensibili e test di chiave assente/errata/ruotata. Mantenere fixture CI esclusivamente sintetiche.
- Eseguire secret scanning sull'intera storia Git e sugli artefatti distribuiti; classificare ogni risultato, ruotare/revocare eventuali segreti reali esposti e documentare l'esito. Non assumere che la Web API key Firebase richieda rotazione come password; verificarne restrizioni e policy Firebase.
- Definire CSP e policy dipendenze per CDN Firebase, monitorare richieste esterne e mantenere il requisito local-only separato dal percorso cloud.
- Non distribuire backend, attivare AI offline o cambiare Firebase finché non esistono environment/secret/IAM, test end-to-end, approvazione operativa e threat model di produzione.

**Esito:** nei file esaminati non è stata identificata una service-account private key o una password server; la Firebase Web API key è configurazione pubblica client. Questo non equivale a una scansione completa del repository o della sua storia. Il Firebase legacy risulta attivato dal flag client, mentre il backend canonical è esplicitamente Emulator-only e l'AI locale è disabilitata. Nessun segreto, account, configurazione, Rules o runtime è stato modificato.


### Audit supplementare — PWA, service worker, cache e aggiornamenti (2026-11-29)

**Perimetro:** `sw.js`, `index.html` (registrazione SW, versione app e script entrypoint), `manifest.webmanifest`, `updates.json`, `local-ai-assets.json` e inventario `tests/browser`. Analisi statica sul branch; nessun browser/device reale avviato e nessun test eseguito.

**Controlli presenti**

- Il service worker usa cache versionate `turnigpg-tg-v*`; durante `install` precarica la lista `ASSETS`, valida gli asset AI rispetto a manifest, dimensione e SHA-256 e fallisce l'installazione se un pacchetto AI dichiarato enabled è incompleto o non coerente.
- `activate` elimina le cache precedenti con lo stesso prefisso e chiama `clients.claim`; le navigazioni sono network-first con fallback alla cache e `index.html`; `updates.json` è network-first con fallback cache.
- Le richieste ai percorsi `vendor/` e `models/` sono cache-only e restituiscono 503 se l'asset AI non è stato installato e verificato. Il manifest AI corrente è disabilitato e vuoto.
- Il manifest PWA dichiara scope/start URL relativi, modalità standalone e icone multiple. La registrazione SW avviene solo su HTTP(S), al load, con catch silenzioso.
- `index.html` mostra una notifica 'Nuova versione pronta: riapri l'app' quando il nuovo worker raggiunge `installed` mentre esiste già un controller.

**Gap e rischi**

1. **Attivazione immediata in contrasto con il messaggio UI:** `sw.js` chiama `skipWaiting()` durante `install` e `clients.claim()` in `activate`. Il nuovo worker può quindi prendere il controllo delle schede già aperte e cancellare le cache precedenti, mentre la UI dice all'utente di riaprire l'app. Non c'è un handler `controllerchange` che coordini un reload o una migrazione controllata. Una scheda con JavaScript vecchio può quindi continuare a girare sotto un worker nuovo e senza la vecchia cache: rischio di combinare versioni incompatibili.
2. **Precache incompleto per gli entrypoint effettivi:** `ASSETS` include `index.html`, `local-reader.js` e la pagina migrazione, ma non include `firebase-ui-v3-13.js` che `index.html` carica come modulo, né `firebase-client.js` importato dal flusso Firebase, né tutti i moduli statici locali. La strategia generica li mette in cache solo quando una richiesta passa sotto il controllo del worker. La prima visita che installa il worker è normalmente non controllata; quindi il primo avvio offline successivo può non avere tutti i moduli necessari. L'installazione non verifica la completezza dell'application shell.
3. **Cache-first senza validazione per gli asset applicativi generici:** per GET same-origin non navigazionali, il worker restituisce qualsiasi cache hit senza revalidazione o TTL; un file JS/CSS non presente in `ASSETS` può restare obsoleto finché non cambia la versione cache. La versione app (`APP_VER=2.4.03`), la cache (`3.191`) e il query parameter `sw.js?v=turnigpg-tg-v3.191` sono tre identificatori distinti, senza test o contratto automatico che ne imponga l'allineamento.
4. **Istruzioni pubblicazione non garantiscono invalidazione cache:** la UI invita a caricare `index.html`, `sw.js` e `updates.json`; se cambia solo `index.html` o `updates.json` ma il contenuto/versione del worker resta invariato, il browser non crea una nuova cache versionata. I moduli serviti con cache-first possono quindi restare vecchi anche se la navigazione riceve l'HTML nuovo. Non è dimostrato un processo CI che aggiorni atomicamente versione app, cache name, URL worker e manifest asset.
5. **Fallback `updates.json` può essere indefinitamente obsoleto:** offline restituisce l'ultima copia disponibile senza timestamp/limite di età o indicazione di staleness. La UI non distingue un changelog fresco da una copia vecchia.
6. **Caching same-origin ampio:** il fetch handler salva in cache ogni risposta GET same-origin con `response.ok`, senza allowlist esplicita di asset pubblici né controllo di `Cache-Control`, `private`, `no-store` o `Vary`. Al momento molte operazioni Firebase usano SDK e richieste non-GET, ma una futura GET autenticata same-origin potrebbe essere conservata in cache condivisa. La policy dovrebbe essere deny-by-default per dati account/sessione e cacheare solo asset statici esplicitamente ammessi.
7. **Errori registrazione/update nascosti:** `.catch(()=>{})` ignora errori di registrazione, installazione o aggiornamento; non c'è stato UI di worker failed/waiting/controlling né percorso di recupero per cache corrotta o storage quota esaurita. Non si può diagnosticare perché un utente rimane su una versione vecchia.
8. **Nessuna suite PWA/service-worker individuata nell'inventario browser:** i test esistenti verificano confini offline AI e altri componenti, ma non install/update/skipWaiting/claim/cache cleanup, primo avvio offline, rollback, richieste GET private, quota storage o compatibilità tra versioni. Non è stata verificata la reale installabilità su iOS/Android/desktop.

**Gate richiesti**

- Scegliere una sola strategia update: worker in waiting con conferma esplicita e takeover controllato, oppure takeover immediato con `controllerchange` e reload sicuro. La UI deve descrivere il comportamento reale; non cancellare la cache vecchia prima che le schede siano migrate/ricaricate.
- Definire application shell manifest esplicito con tutti gli entrypoint statici e dipendenze necessarie, oppure degradazione online esplicita; testare installazione pulita, prima visita, refresh e offline prima/dopo un secondo avvio.
- Centralizzare la versione build e derivare da essa cache name, worker URL, asset manifest e versione visualizzata. Pubblicare asset immutabili/hashati o validare ETag/revisioni; rifiutare release con riferimenti non allineati.
- Restringere caching a allowlist di asset statici same-origin; non cacheare richieste con Authorization/cookie/sessione o risposte private/no-store. Aggiungere test che dimostrino assenza di persistenza di dati personali in Cache Storage.
- Esporre errori e stato SW in diagnostica minimizzata; gestire quota, installazione parziale, cache corruption, aggiornamento interrotto e rollback mantenendo la release precedente finché la nuova non è pronta.
- Aggiungere test browser automatizzati con SW reale: primo install offline, update con tab aperta, compatibilità vecchio JS/nuovo worker, asset mancanti, cache invalidation, stale updates, no-store, GET autenticata sintetica e revoca account durante sessione. Testare separatamente i browser target.

**Esito:** sono presenti una base PWA e controlli solidi per asset AI locali, ma il ciclo di aggiornamento non è coerente con il messaggio UI e non garantisce shell offline completa o invalidazione coordinata degli asset. La cache generica è troppo ampia per un'app che potrebbe evolvere verso dati autenticati. Non considero verificata la sicurezza degli aggiornamenti né la continuità offline. Nessun service worker, manifest, asset, cache remota o runtime è stato modificato.


### Audit supplementare — dati locali, PIN, isolamento account e recuperabilità (2026-11-29)

**Perimetro:** `index.html` (storage legacy, PIN e backup), `src/core/database/*`, `src/core/account/*`, `src/core/repositories/base-repository.js`, `local-learning.js`, `local-reader.js` e test browser database/lifecycle. Analisi statica; nessun browser o test è stato eseguito in questa sessione.

**Controlli presenti**

- Il PIN legacy è derivato con PBKDF2-HMAC-SHA256 e salt casuale, 600.000 iterazioni nella creazione corrente; il confronto non conserva il PIN in chiaro. Dopo cinque errori la schermata impone 30 secondi di attesa.
- Il backup v3 usa AES-256-GCM con DEK casuale e due wrapping indipendenti PBKDF2 per password e codice di recupero; il flusso verifica la decifratura prima di scaricare il file. È una protezione del backup esportato, non della base dati sul dispositivo.
- Core usa IndexedDB con envelope `accountId`, ID, revisione e `schemaVersion`; gli indici compositi `accountId_id` e `accountId` isolano le query dei repository per account. Le mutazioni record e gli eventi History sono scritti nella stessa transazione, con controllo revisione.
- Il lifecycle Core invalida il contesto prima del cleanup, abortisce le transazioni registrate e impedisce l'uso dei repository senza account attivo. I test definiscono logout, cambio account, scadenza principal e cleanup retry.
- L'archivio OCR learning usa IndexedDB, valida le regole lette e invalida la cache in caso di errori/versionchange; espone una procedura `destroy()` che tenta la cancellazione del database e segnala quando altre schede la bloccano.

**Gap e rischi**

1. **PIN non cifra né protegge i dati a riposo:** la UI lo dichiara esplicitamente. Il PIN hash, salt e iterazioni sono memorizzati insieme ai dati in `tg_extra_v1`; chi può leggere il profilo browser o il filesystem può copiare i dati senza passare dalla schermata PIN. Un PIN di 4–6 cifre resta soggetto a tentativi offline contro l'hash. Il limite di cinque tentativi/30 secondi è in memoria JavaScript e non è un controllo crittografico o persistente.
2. **Dati legacy in chiaro e chiavi globali:** `tg_online_v1` conserva parametri, profilo e turni; `tg_extra_v1` conserva competenze, riepiloghi, modelli e hash PIN; `tg_change_history_v1` conserva gli eventi con before/after. Sono chiavi `localStorage` globali, non derivate dall'identità Firebase. Se esiste esattamente una vecchia chiave `*_user_*`, l'avvio la copia nelle chiavi globali; non è un isolamento multi-account. Il cambio di utente Firebase sullo stesso browser non partiziona automaticamente questi dati legacy.
3. **Core IndexedDB non è cifrato:** la partizione `accountId` è logica e applicata dai repository, non un confine contro codice same-origin, DevTools o accesso al profilo browser. Il test `HIST-005` dimostra deliberatamente che una scrittura diretta allo store può alterare un evento History; `AUTH-002` dimostra che logout azzera il contesto ma non cancella i record persistenti. La cronologia locale non è prova immutabile.
4. **Il logout non equivale a cancellazione o protezione del dispositivo:** i record rimangono nel database e tornano leggibili quando viene riattivato lo stesso account locale. Non risulta un flusso completo e verificato di cancellazione selettiva per account, di pulizia di tutte le chiavi legacy e degli archivi learning, o di distruzione verificata dei backup esportati.
5. **Recupero PIN non implementato come suggerisce il markup:** il pulsante `lforgot` è inizialmente `hidden`; il suo handler mostra soltanto un messaggio sul backup cifrato. `askAccountPassword()` costruisce una richiesta password ma non è invocata nel percorso osservato. Non è quindi dimostrato un reset PIN autenticato tramite account. Se il PIN viene dimenticato e l'app resta bloccata, il recupero pratico dipende da un backup cifrato già disponibile.
6. **Persistenza con error handling disomogeneo:** `save()` legacy mostra un avviso se `localStorage` fallisce, ma `xsave()` intercetta e ignora l'errore senza avvisare; una modifica a skill, saldo, PIN o impostazioni extra può quindi non essere persistita. Core mappa `QuotaExceededError`, ma non è documentato un piano di recupero/backup automatico, né una verifica che l'utente abbia esportato i dati prima dell'esaurimento quota.
7. **Esportazioni non tutte cifrate:** il pulsante 'Senza password' produce un JSON leggibile con profilo, parametri, turni, saldi, modelli e skill; CSV contiene dati di turno e importi. La cifratura AES-GCM protegge soltanto il backup cifrato scelto dall'utente. Servono avvisi contestuali prima di creare o condividere copie in chiaro.
8. **Storico duplicato e incompleto:** il legacy salva fino a 50 eventi `before/after` in localStorage; Core History registra metadati minimali in IndexedDB. Nessuno dei due è cifrato o firmato. Importazioni OCR e restore non sono integralmente tracciati nello storico legacy; la copia di backup e l'undo non garantiscono copertura completa.
9. **Cross-tab opzionale e non persistente:** il bridge Core richiede un `BroadcastChannel` e un `tabId` forniti dal chiamante; i messaggi sono best-effort, non autenticati e non persistiti. Un messaggio valido può provocare invalidazione/DoS locale, non dimostra l'identità di un'altra scheda. Se il bridge non viene collegato in una composition, il logout in una scheda non invalida automaticamente le altre.
10. **Cancellazione IndexedDB può restare bloccata:** `local-learning.destroy()` fallisce esplicitamente se altre schede mantengono connessioni aperte. Non è dimostrato un coordinamento universale che chiuda tutte le schede e verifichi la rimozione di ogni copia locale prima di dichiarare completata una cancellazione.

**Gate richiesti**

- Decidere se i dati legacy devono restare solo locali o supportare più identità sullo stesso dispositivo. In entrambi i casi separare storage per account e migrare le chiavi globali con preview, backup e conferma; non associare automaticamente un dataset a un nuovo utente autenticato.
- Definire cifratura a riposo con chiave non derivabile dal solo PIN breve, gestione chiavi e recovery; distinguere chiaramente blocco UI, autenticazione e cifratura. Non presentare PIN come protezione dei dati.
- Implementare reset PIN con verifica reale dell'identità, protezione anti-abuso e audit minimizzato; eliminare il markup/handler di recupero non funzionante oppure collegarlo a un flusso testato. Non inviare o conservare password account localmente.
- Rendere ogni errore di persistenza visibile e bloccante per le operazioni che altrimenti sembrerebbero salvate; testare quota esaurita, storage denied, tab concorrenti, interruzione durante write e recupero dopo riapertura.
- Definire una procedura di logout, rimozione account e cancellazione dati per tutte le chiavi localStorage, database Core, OCR learning, Cache Storage e copie/backup, con esito verificabile e limiti espliciti per i file scaricati.
- Limitare le esportazioni in chiaro con avviso esplicito, conferma e indicazione delle categorie contenute; mantenere cifrato il backup predefinito e testare password/codice errati, file alterato e recovery.
- Aggiungere test multi-account legacy sullo stesso browser, cambio identità Firebase, isolamento tra account, cancellazione multi-tab e verifica post-destroy; collegare e testare il bridge cross-tab in ogni composition che dichiari logout sincronizzato.

**Esito:** Core presenta buone protezioni logiche per isolamento account, revisioni e cleanup transazionale, ma non cifratura a riposo. Il legacy memorizza dati personali/economici in chiaro con chiavi globali; il PIN è solo un blocco UI, non un meccanismo di protezione dei dati. Logout non cancella i dati, l'esportazione plaintext è disponibile e il recupero PIN mostrato non è collegato a una verifica account. Non considero dimostrati isolamento multi-identità, cancellazione completa o protezione locale dei dati. Nessun dato, PIN, database, backup o runtime è stato modificato.


### Audit supplementare — catena di fornitura, dipendenze e integrità degli asset (2026-11-29)

**Perimetro:** manifest/package file, import JavaScript statici e dinamici, CSP in `index.html`, workflow GitHub Actions, `sw.js`, `local-ai-assets.json`, `tools/verify-local-ai-assets.mjs` e README. Analisi statica; non sono stati eseguiti npm audit, SBOM, scanner malware, build o test.

**Controlli presenti**

- Le GitHub Actions principali fissano `actions/checkout` e `actions/setup-node` a commit SHA, dichiarano `permissions: contents: read` e usano runner Ubuntu versionati. Il backend usa Node 20; browser/rules test Node 22.
- `functions/package.json` fissa `firebase-tools` a 14.12.1 e dichiara `firebase-admin` e `firebase-functions` con intervalli semver. `tests/firebase-emulator/package.json` fissa `firebase` 11.10.0 e `@firebase/rules-unit-testing` 4.0.1. Il workflow browser fissa Playwright 1.56.1.
- I workflow usano `npm install --ignore-scripts` per i pacchetti Firebase, riducendo l'esecuzione di lifecycle scripts; l'installazione Playwright usa `npm install --no-save` e installa Chromium. I workflow emulator usano progetti `demo-*` e chiavi sintetiche.
- Il client Firebase importa moduli ES ufficiali da `gstatic` alla versione esplicita 10.14.1. Il CSP limita `script-src` a self, inline, wasm e `gstatic`; object e base sono bloccati.
- Il pacchetto AI offline è disabilitato. Il verificatore Node e il service worker controllano ruoli, percorsi same-origin, dimensione e SHA-256 prima di installare gli asset AI dichiarati; il workflow browser esegue smoke test del verificatore.
- Le GitHub Actions principali hanno trigger su push branch/path e `workflow_dispatch`; il workflow storage-harness è limitato a PR verso `main` e push su `dsm-enterprise/core-v1`, non al branch audit corrente.

**Gap e rischi**

1. **Nessun lockfile presente nei package scope esaminati:** non risultano `package-lock.json` in `functions/` o `tests/firebase-emulator/`, né un manifest npm root. Le workflow eseguono `npm install`, non `npm ci`; per `firebase-admin` e `firebase-functions` gli intervalli `^` possono risolvere versioni transitive diverse nel tempo. I test possono quindi non essere riproducibili e una nuova release transitiva può cambiare il grafo senza modifica del repository.
2. **Dipendenze transitive non inventariate:** non è presente SBOM, attestazione di provenienza, hash integrity controllato in repository, Dependabot/Renovate o policy di aggiornamento visibile nella directory `.github`. Non è stata eseguita una verifica CVE e non si può affermare che le dipendenze siano prive di vulnerabilità.
3. **Runtime esterno senza pinning crittografico:** Firebase SDK arriva da `gstatic` via import URL con versione 10.14.1 ma senza SRI/lockfile del bundle; la fiducia dipende dal CDN, TLS e dal path versione. Il CSP consente inoltre `connect-src https: wss:` e `img-src https:`, quindi il perimetro di rete è molto più ampio del solo provider Firebase.
4. **CSP permissiva per script inline:** `script-src` contiene `'unsafe-inline'`, necessario al grande blocco inline in `index.html`; questo riduce la protezione contro injection/XSS. `frame-src https:` è anch'esso ampio. Non c'è una policy CSP inviata come header server-side dimostrata; il meta tag è l'unico controllo trovato nell'HTML. Non è stato verificato il comportamento della policy sui vari browser.
5. **Modulo AI legacy fuori dal percorso attivo ma rischioso se riutilizzato:** `local-deepseek.js` non è incluso dagli script entrypoint di `index.html` e quindi non risulta parte del flusso attuale osservato. Tuttavia, se importato, scarica Transformers da `cdn.jsdelivr.net`, abilita `env.allowRemoteModels=true` e scarica il modello da Hugging Face; ciò contraddice il commento 'locale' e la dichiarazione privacy che il percorso OCR/AI non carica librerie/modelli remoti. Inoltre `cdn.jsdelivr.net` non è autorizzato da `script-src` CSP attuale, quindi il percorso dovrebbe fallire sotto quella policy. Va rimosso o isolato/etichettato esplicitamente come remoto prima di riattivarlo.
6. **Workflow non garantiscono copertura sul branch corrente:** il workflow `employee-storage-harness.yml` non include `codex/employee-shift-date-range-query` nei trigger push; gli altri workflow hanno trigger più ampi, ma l'assenza di workflow runs/status sul commit corrente non dimostra che le suite siano passate. Le modifiche solo docs non attivano necessariamente workflow con filtri `paths`.
7. **Build e release non sono attestati:** non c'è pipeline di build che produca bundle riproducibile, SBOM, provenance/SLSA, firma o checksum pubblicato per l'intera PWA. La versione delle query script, del service worker e degli asset è aggiornata manualmente; non è dimostrato un controllo automatico di coerenza.
8. **AI asset hash non è una firma della release:** SHA-256 nel manifest protegge da mismatch rispetto al manifest servito, ma manifest e asset provengono dallo stesso origin/deploy. Se il repository o la pubblicazione vengono compromessi, un attaccante può modificare entrambi. Non sostituisce firma del manifest o attestazione indipendente.

**Gate richiesti**

- Generare e committare lockfile per ogni package scope, usare `npm ci`, versioni Node/npm dichiarate e cache npm basata sul lockfile; revisionare gli aggiornamenti con PR e test.
- Aggiungere Dependabot/Renovate, `npm audit` con policy severità e remediation, SBOM CycloneDX/SPDX e provenance per gli artefatti rilasciati. Conservare report per commit e non ignorare advisory senza motivazione.
- Ridurre dipendenze runtime esterne: bundle/self-host Firebase SDK e librerie approvate dove possibile; altrimenti fissare versioni, controllare hash/provenienza e allowlist CSP di host/endpoint strettamente necessari.
- Sostituire inline scripts con moduli esterni o CSP nonce/hash per rimuovere `'unsafe-inline'`; restringere `connect-src`, `img-src` e `frame-src`; distribuire CSP anche come header HTTP quando l'hosting lo consente. Aggiungere test CSP/XSS e verifica browser.
- Rimuovere `local-deepseek.js` se non supportato oppure dichiararlo chiaramente remoto, separare il consenso e la privacy, aggiungere l'host alla CSP solo con approvazione e testare quali dati possono essere trasmessi. Non presentarlo come AI locale.
- Fare in modo che tutte le suite rilevanti siano triggerate sul branch di lavoro e su PR; aggiungere controlli di release per versioni/cache, asset manifest e lockfile. Non interpretare workflow assenti come test superati.
- Firmare o attestare manifest/artefatti AI rispetto a una fonte di fiducia separata dal deploy e verificare la firma prima dell'installazione, se il requisito include difesa da compromissione del repository/hosting.

**Esito:** sono presenti buone basi CI (azioni fissate a SHA, permessi minimi, fixture emulator sintetiche, verificatore SHA-256 per AI asset), ma la catena npm non è bloccata da lockfile e la PWA si affida a moduli Firebase CDN e a una CSP permissiva. Un modulo AI non referenziato contiene ancora un percorso di download remoto che contraddice la promessa local-only. Non è stata effettuata scansione CVE o malware, né verificata l'intera storia Git. Nessuna dipendenza, workflow, CSP, CDN o runtime è stato modificato.


### Audit supplementare — confine legacy/Core, composizione UI e migrazione effettiva (2026-11-29)

**Perimetro:** `index.html`, `src/ui/legacy-migration-page.js`, `dsm-canonical-account-bootstrap.js`, `dsm-canonical-account-bridge.js`, `create-dsm-composition.js`, `shift-page.js`, `history-page.js`, `src/core/legacy/legacy-read-adapter.js` e `tests/browser/dsm-canonical-account-bridge.test.js`/composition demo. Analisi statica; nessuna importazione o scrittura dati è stata eseguita.

**Percorsi effettivamente collegati**

- `index.html` resta l'applicazione legacy attiva: gestisce turni, paghe, competenze, PIN, localStorage e accesso legacy. La tab DSM contiene `#dsm-migration-root` e carica `src/ui/legacy-migration-page.js`.
- La pagina migrazione legge un file JSON selezionato, lo analizza in memoria tramite `inspectLegacyExport` e mostra copertura/quarantena. Il codice dichiara e implementa modalità read-only: non legge localStorage, non apre IndexedDB, non scrive Firestore e non importa automaticamente.
- La pagina mostra il collegamento identità canonica e inviti solo se `window.TURNI_DSM_CANONICAL_AUTH_ENABLED === true`. Nel percorso predefinito il flag non è attivo: la UI spiega che Firebase canonical e inviti sono disattivati e non contatta il progetto remoto.
- Se abilitato, `dsm-canonical-account-bootstrap.js` monta il bridge con Firebase Auth e callable canonical: elenco account, risoluzione autorizzazione, turni propri, proposte personali, profilo lavorativo e inviti/provisioning. Il bridge seleziona un account, attiva una sessione Core e visualizza dati server-side. Il commento e i messaggi UI dichiarano esplicitamente che non legge i documenti legacy `/members` e non importa o modifica i dati legacy.
- `shift-page.js`, `history-page.js` e `create-dsm-composition.js` sono componenti Core indipendenti. La composition demo e i test browser li esercitano con account sintetici; non risultano montati dall'entrypoint legacy `index.html` come schermate operative di produzione.
- I test `dsm-canonical-account-bridge` coprono selezione account, attivazione sessione, lettura turni, cambio account, teardown e assenza membership. Non dimostrano una migrazione legacy→Core, né un round-trip di scrittura condiviso.

**Gap e rischi**

1. **Nessun percorso di importazione operativo:** `inspectLegacyExport` produce preview e report; `automaticImportAllowed` resta false. Non esiste un comando PREPARE/COMMIT integrato nella UI né un adapter che scriva in Core dopo approvazione. La presenza di una preview 'importabile' non è autorizzazione a importare.
2. **Doppia fonte di verità:** legacy continua a scrivere `tg_online_v1`, `tg_extra_v1`, `tg_change_history_v1` e `tg_training_local_v1` in localStorage. Core usa IndexedDB account-scoped. Nessun dual-write, outbox, CDC, sync o riconciliazione continua collega le due basi; le modifiche fatte in una non aggiornano l'altra.
3. **Parità UI non raggiunta:** l'entrypoint attivo non monta `shift-page.js` o `history-page.js`; il bridge Firebase fornisce consultazione dei turni Employee canonici, non la sostituzione del calendario mensile, del calcolo economico, delle skill, dei backup/restore e degli strumenti legacy. Le pagine Core sono componenti e demo, non prova di sostituzione dell'app.
4. **Identità e ownership non trasferite:** la migrazione read-only non dimostra che un backup appartenga all'UID Firebase o all'Employee selezionato. Nome, email, ruolo e ID nel file legacy non possono essere usati come prova di ownership o autorizzazione. Un'importazione futura deve legare ogni piano al principal verificato, all'account e al binding canonico attivo.
5. **Schema e semantica divergenti:** identificativi, envelope, revisioni, ore turno, campi economici, assenze/saldi, skill, storico e placement hanno modelli differenti. Non esiste ancora un mapper versionato e approvato che dichiari per ogni campo unità, provenienza, intervallo di validità, trasformazione e trattamento dei valori mancanti.
6. **Copertura backup insufficiente:** export standard legacy omette `leavePayslip`, `tg_change_history_v1` e archivio formazione separato. La preview segnala queste esclusioni, ma non esiste un bundle di migrazione completo e verificato. Il restore legacy runtime ha già un gate P0 separato e non deve essere riutilizzato per importare in Core.
7. **Attivazione Firebase e migrazione sono gate distinti:** abilitare `TURNI_DSM_CANONICAL_AUTH_ENABLED` attiva il collegamento account/inviti, non importa dati né rende Core la fonte operativa. Non modificare il flag come scorciatoia per la fusione.
8. **Nessun cutover o rollback:** non sono definiti freeze delle scritture legacy, snapshot consistente, delta finale, doppia lettura, riconciliazione post-import, periodo di coesistenza, rollback e criterio di dismissione del legacy. Un cutover prematuro può perdere modifiche successive allo snapshot o lasciare dati divergenti.

**Gate richiesti per la vera integrazione**

- Approvare una matrice campo-per-campo legacy→Core con schema/versione, semantica, provenance, ownership, valori mancanti, conflitti, unità e policy di esclusione; payroll resta deny-by-default e i dati sanitari restano esclusi.
- Completare un archivio sorgente che includa esplicitamente snapshot, extra, skill/training, leavePayslip e storico, distinguendo dati assenti da dati nulli; acquisire hash e metadati senza esporre contenuti personali nei report.
- Implementare un PREPARE read-only legato a UID/account/binding, revisione/hash del sorgente e fingerprint del piano; mostrare ogni record aggiunto, aggiornato, conflittuale o in quarantena. Richiedere approvazione esplicita e separare COMMIT.
- Implementare import atomico/idempotente in IndexedDB/Core con staging, journal, rollback/recovery, revisione attesa e test fault-injection. Non riutilizzare il restore legacy attuale.
- Definire una sola fonte di verità per ciascuna fase. Durante coesistenza, usare un protocollo esplicito di freeze o delta/outbox con idempotenza e riconciliazione; evitare dual-write non transazionale.
- Montare le schermate Core nell'entrypoint reale e dimostrare parità di calendario, turni, storico, skills, pay (solo dopo approvazione schema), backup/export e flussi offline. Aggiungere test end-to-end con Auth/Functions/Firestore Emulator e browser IndexedDB, account multipli e revoca durante import.
- Preparare piano cutover/rollback con backup cifrato completo verificato, finestra di sola lettura legacy, conteggi e hash pre/post, report differenze, prova restore e approvazione dell'utente prima di dismettere il legacy.

**Esito:** oggi esistono due superfici distinte: l'app legacy operativa e un Core con servizi/UI/test parzialmente predisposti. Il collegamento canonico è opzionale e read-only rispetto ai dati legacy; la pagina di migrazione è soltanto una preview. Non esistono import, sincronizzazione, dual-write, cutover o parità UI dimostrati. La fusione funzionale e dei dati non è pronta e non deve iniziare. Nessun flag, account, archivio, dato o runtime è stato modificato.


### Audit supplementare — isolamento dei dati legacy rispetto all'identità Firebase (2026-11-29)

**Perimetro:** `index.html` (bootstrap, `KEY`, `XK`, `HISTORY_KEY`, caricamento `S`/`X`, `save`, `xsave`, `lock`, `okAccess`, `show`, evento `turni-firebase-session`), `firebase-ui-v3-13.js` (login/logout e membership listener) e `firebase-client.js`. Analisi statica; nessun account o dato utente è stato aperto.

**Evidenza:**

- Il legacy carica `S` da una sola chiave globale `tg_online_v1` e `X` da `tg_extra_v1`; anche cronologia e archivio formazione sono globali (`tg_change_history_v1`, `tg_training_local_v1`). `save()` e `xsave()` scrivono nuovamente su queste chiavi senza accountId/UID.
- All'avvio, prima che Firebase completi l'autenticazione, i dati locali vengono già caricati in memoria. `okAccess()` controlla membership/admin e `show()` nasconde le pagine operative quando non autorizzato, ma non partiziona, cifra, ricarica o associa i dati locali all'identità autenticata.
- Quando arriva `turni-firebase-session`, il codice aggiorna `ME`, `ADMIN`, `MEM` e la visibilità delle schermate; non cambia `KEY`/`XK`, non seleziona un archivio per UID e non esegue un reset/isolamento dei dati legacy al cambio account.
- Il PIN è un unico attributo opzionale dentro `tg_extra_v1`, condiviso sul dispositivo e non legato all'UID. `lock()` lo richiede soltanto se esiste; se non è impostato, l'accesso a una sessione Firebase autorizzata non richiede un secondo segreto locale. Il testo UI lo descrive come blocco dispositivo, non cifratura.
- Il modulo Firebase dichiara che turni e buste paga restano sul dispositivo. La membership autorizza l'accesso all'interfaccia, ma non prova che i dati locali appartengano a quello specifico UID.
- All'avvio esiste anche una copia automatica da `tg_online_v1_user_*`/`tg_extra_v1_user_*` alle chiavi globali quando viene trovata una sola chiave per famiglia; non è una verifica di ownership e non elimina la necessità di un mapping account verificato.

**Impatto:** su un browser condiviso, due account Firebase distinti che risultano entrambi autorizzati possono arrivare alla stessa base locale. In assenza di PIN, il secondo account può vedere i dati presenti; con PIN impostato, il PIN resta comune al dispositivo e non costituisce isolamento per account. Il controllo membership governa la visibilità dell'app, non l'ownership dei record locali. Questo è un rischio di riservatezza e commistione tra dipendenti, non una dimostrazione di accesso remoto ai dati: il perimetro osservato è il browser/dispositivo condiviso.

**Gate P0 prima di attivare multi-account o fusione:**

1. Introdurre namespace per UID verificato e account canonico, con mapping esplicito e non derivato da email/nome/chiavi legacy; rifiutare fail-closed ogni ambiguità o collisione.
2. Separare dati personali, PIN, skill, saldi, cedolini e storico per account. Il PIN deve essere account-bound o sostituito da un meccanismo appropriato; non trattarlo come cifratura.
3. Implementare cambio account/logout con invalidazione delle viste, annullamento operazioni pendenti, chiusura del DB e verifica che nessun dato del precedente account resti visibile; non cancellare o migrare dati senza backup e consenso.
4. Migrare le chiavi globali solo tramite PREPARE/COMMIT: inventario, ownership verificata, fingerprint, report conflitti, backup completo, approvazione esplicita, staging atomico e rollback. Se l'ownership non è dimostrabile, mettere in quarantena e non assegnare automaticamente.
5. Aggiungere test browser con due UID approvati sullo stesso browser, account senza PIN, PIN impostato, logout/cambio account durante richieste e reload; verificare che account B non legga, esporti o modifichi record di A e viceversa. Includere localStorage legacy, IndexedDB Core e cache/service worker.

**Esito:** l'autenticazione Firebase legacy non isola i dati locali per identità. Il modello attuale è un archivio condiviso per browser con gate di visibilità e PIN locale facoltativo. Prima di qualsiasi attivazione multi-account, importazione o fusione è necessario risolvere questo P0. Nessuna chiave, dato, regola, account o runtime è stato modificato; non sono stati eseguiti test in questa sessione.


### Audit supplementare — coerenza informativa privacy e copertura test isolamento legacy (2026-11-29)

**Perimetro:** `index.html` bootstrap e sezione `INFO`, funzioni `save`/`xsave`/`storeHistory`, caricamento `S`/`X`, `lock`, listener `turni-firebase-session`; `firebase-ui-v3-13.js`, `firebase-client.js`; test `firebase-auth-adapter`, `firebase-auth-renewal`, `dsm-canonical-account-bridge` e protocollo `dsm-employee-storage-test-protocol.md`. Analisi statica; nessun dato reale e nessun test eseguito.

**Conferme aggiuntive:**

- `S` viene inizializzato da `tg_online_v1` e caricato in memoria durante il bootstrap inline di `index.html`; `X` viene caricato da `tg_extra_v1` e lo storico da `tg_change_history_v1`. Ciò avviene prima che `firebase-ui-v3-13.js` completi il listener Auth e prima dell'evento `turni-firebase-session`.
- `save`, `xsave` e `storeHistory` riscrivono rispettivamente le chiavi globali legacy; non consultano `ME`, UID Firebase, membership o account canonico. L'evento Auth aggiorna `ME`, `ADMIN`, `MEM`, `MYREQ` e la navigazione, ma non ricarica, partiziona o azzera `S`, `X` o `changeHistory`.
- Il logout emette una sessione nulla e il gate nasconde le schermate protette, ma il percorso osservato non cancella le strutture in memoria né rimuove le chiavi locali. Un successivo account autorizzato sullo stesso browser riutilizza lo stesso stato globale.
- La sezione `INFO` di `index.html`, nel ramo non-standalone, dichiara che turni e parametri sono salvati in un documento privato Firebase e accessibili solo all'account. Il codice effettivo osservato salva invece su `localStorage`; `firebase-ui-v3-13.js` usa Firestore per membership/richieste/notifiche e non effettua sync dei turni o dei parametri. Questa descrizione privacy è quindi incoerente con il comportamento runtime e può indurre l'utente a credere che i dati siano cloud-backed e isolati quando non lo sono.
- La UI del PIN lo descrive correttamente come blocco dispositivo e non cifratura; `lock()` lo applica solo se `X.pin` esiste. Il PIN e il profilo locale stanno nella stessa chiave globale `tg_extra_v1`, non sono UID-bound.
- I test `firebase-auth-adapter` e `firebase-auth-renewal` verificano correttamente cambio UID, risposte stale e pulizia del principal canonico. Il test `dsm-canonical-account-bridge` verifica cambio account e invalidazione della sessione Core IndexedDB. Non verifica però le chiavi legacy `localStorage`, gli oggetti `S`/`X` in memoria, il PIN, export CSV/JSON o il cambio account sulla pagina legacy.
- Il protocollo `dsm-employee-storage-test-protocol.md` definisce test sintetici UID↔Employee e account boundary per il backend/storage Employee; non costituisce una prova di isolamento del legacy nel browser. Non è stato individuato nel perimetro test esaminato un test che usi due UID Firebase sul medesimo browser e dimostri l'isolamento delle chiavi legacy.

**Rischio e gate aggiuntivi:**

1. Correggere la dichiarazione privacy in base al comportamento reale prima di ogni rilascio/attivazione; dichiarare esplicitamente storage locale e assenza di sincronizzazione privata finché non esiste una sync verificata. Non descrivere il login Firebase come backup cloud o isolamento dati.
2. Aggiungere una barriera runtime di sessione: al cambio UID/logout, invalidare viste e operazioni, azzerare lo stato legacy in memoria e non riaprire i dati fino a un mapping account↔archivio verificato. Il solo `show('gate')` non è sufficiente.
3. Implementare partizionamento persistente e migrazione esplicita, senza copiare automaticamente le chiavi `*_user_*` globalmente. Se ownership non dimostrata, mantenere quarantena e richiedere decisione dell'utente.
4. Test browser end-to-end con due UID approvati nello stesso profilo browser: dati preesistenti di A, login/logout, login B, reload, PIN assente/presente, esportazioni, cambio account durante operazioni, chiavi localStorage, IndexedDB e cache. Asserire che B non possa leggere o esportare i dati di A e viceversa.
5. Testare separatamente il requisito di backup/sincronizzazione: nessuna UI deve promettere cloud persistence finché non esiste un percorso server-side autenticato, cifrato, autorizzato e verificato con recupero e revoca.

**Esito:** il rischio di archivio legacy condiviso è confermato dal flusso di bootstrap e dai writer; i test Core/Auth non coprono questo perimetro. È inoltre presente una dichiarazione privacy nel ramo Firebase che non corrisponde allo storage effettivo locale. Entrambi sono blocchi P0 per un uso multi-account e per la fusione; correggere prima la disclosure e poi progettare isolamento/backup, senza attivare sync o migrazione come workaround. Nessun runtime, dato, chiave o account è stato modificato.


### Audit supplementare — accesso UI, esportazione e recupero locale (2026-11-29)

**Perimetro:** index.html bootstrap e gate show, funzioni di export/import/print, save/xsave, PIN e recupero; analisi statica del codice. Nessun dato reale, account o file utente è stato aperto; nessun test eseguito.

**Evidenze:**

- Il gate okAccess() e show() nascondono le schermate turni/paga/skill/DSM quando la membership non è attiva o fuori periodo. I gestori export, stampa e ripristino sono però registrati globalmente e non ripetono un controllo di membership al momento dell'azione. Nel normale uso la schermata nascosta impedisce l'interazione ordinaria; il gate è UI, non un'autorizzazione server-side, e non protegge i dati già presenti nel browser o invocazioni del codice client.
- Il CSV esporta soltanto il mese selezionato, ma include turni, postazioni, orari, ore e indicatori, oltre a ore totali, lordo stimato, trattenute stimate e netto stimato. È quindi un export di dati operativi e di stime economiche, non un semplice riepilogo neutro. È locale e non passa da una permission/export callable o da audit server-side.
- Il JSON in chiaro include parametri, profilo, tutti i turni e extra.quota/real/tpl/skills. Non include leavePayslip, tg_change_history_v1 o l'archivio separato tg_training_local_v1. Il pulsante è esplicitamente denominato «Senza password»; il file contiene dati personali e lavorativi leggibili.
- Il backup cifrato v3 usa AES-256-GCM e genera sia una password sia un codice di recupero; il codice viene mostrato dopo il download e dichiarato non più visibile. Anche il payload cifrato include parametri, profilo, turni, quota, valori reali, modelli e skills, ma omette leavePayslip, lo storico e l'archivio training separato. La verifica di decifratura prima del download dimostra la leggibilità del contenitore appena creato, non la completezza dei domini esportati né il recupero dei dati esclusi.
- Il ripristino accetta JSON con array shifts, decritta il contenitore se cifrato, ricostruisce parametri/profilo/turni ed esegue deduplicazione. Se extra è presente, cleanX ricostruisce leavePayslip a null quando il campo manca. Lo snapshot di annullamento omette già skills e leavePayslip e il rollback non è atomico: resta il gate P0 restore già registrato sopra.
- Il controllo «Ripristina accesso senza PIN» è nascosto nell'HTML. Il relativo handler, se invocato, mostra soltanto un messaggio che rimanda al backup cifrato. La funzione askAccountPassword() costruisce un prompt password, ma nel file esaminato è definita e non richiamata; non verifica credenziali e non rimuove il PIN. Non è quindi disponibile un recupero PIN tramite account.
- save() segnala l'errore di quota localStorage, mentre xsave() intercetta e ignora silenziosamente l'errore. Aggiornamenti a skills, PIN, quote, modelli e valori mensili possono quindi non essere persistiti senza feedback all'utente.
- Nel perimetro di index.html non è presente una funzione di cancellazione completa dei dati legacy: il solo localStorage.removeItem individuato riguarda la configurazione dell'URL PWA. Non risulta una cancellazione coordinata delle chiavi dati, dello stato in memoria o di IndexedDB Core. «Esci» chiude la vista/finestra e non equivale a logout, revoca o cancellazione.

**Gate aggiuntivi:**

1. Rendere esplicito, prima di ogni export, contenuto, periodo, campi economici inclusi, formato in chiaro/cifrato e domini esclusi; chiedere conferma per export in chiaro e mostrare un avviso sulla custodia del file.
2. Definire un manifest di copertura versionato per ciascun backup e un report di ripristino che distingua campo assente, vuoto e non supportato; non azzerare dati locali per omissione. Non usare il restore attuale per migrazioni o dati da preservare.
3. Separare le azioni locali da eventuali export protetti: per questi ultimi servono permission backend, scope, DTO allowlist, limiti, audit e consegna controllata. Non considerare il gate UI un confine di sicurezza.
4. Implementare recupero PIN reale solo con una prova d'identità verificata e una procedura che non richieda né esponga la password; in alternativa rimuovere la promessa di recupero tramite account e documentare il limite del backup.
5. Mostrare errori persistenti per tutte le scritture locali e aggiungere test sintetici di quota/storage failure, export per dominio, cifratura/decifratura, omissioni, restore e rollback.
6. Definire una cancellazione locale verificabile, distinta dal logout, che copra localStorage, IndexedDB, memoria, cache e archivi separati, con anteprima, consenso e verifica post-operazione.

**Esito:** gli export legacy sono locali e parziali; il CSV include anche stime economiche, il backup cifrato non rappresenta l'intero archivio e il recupero PIN tramite account non è implementato. La gestione silenziosa degli errori xsave e l'assenza di cancellazione completa verificabile impediscono di considerare conclusi i requisiti di continuità, recupero e privacy. Il gate resta bloccato; nessun runtime, dato, account o configurazione è stato modificato.


### Audit supplementare — concorrenza cambio sessione e listener Firebase legacy (2026-11-29)

**Perimetro:** flusso `watchAuth` in `firebase-ui-v3-13.js`, implementazione `watchAuth`/logout in `firebase-client.js`, evento `turni-firebase-session` e stato legacy in `index.html`. Analisi statica; nessun account reale o dato utente usato, nessun test eseguito.

**Evidenze:**

- Il callback passato a `watchAuth` è asincrono: dopo ogni evento Auth imposta `current`, ma poi attende `u.reload()`, lettura membership con `getAccess()`, lettura richiesta e attivazione listener prima di emettere la nuova sessione alla pagina legacy. Non è presente un contatore/generation token o un controllo finale che verifichi che l'UID elaborato sia ancora quello corrente.
- Se gli eventi Auth A e poi B si sovrappongono, la verifica più lenta di A può terminare dopo quella di B e chiamare `activate/emit` con il vecchio utente. L'evento aggiorna `ME`, `ADMIN`, `MEM` e la navigazione, mentre `S`, `X` e lo storico legacy sono globali e non partizionati. Il codice non dimostra che un completamento tardivo venga sempre scartato.
- All'inizio dell'elaborazione di un nuovo utente viene impostato `window.__TURNI_CLOUD_READY=false`, ma non viene emesso immediatamente uno stato neutro che chiuda e invalidi la sessione precedente. Se `reload()`, `getAccess()` o la lettura della richiesta falliscono, il catch mostra un messaggio ma non emette `turni-firebase-session` con UID nullo né forza il gate legacy. La sessione visibile precedente può quindi rimanere attiva fino a un successivo evento o aggiornamento.
- `unsubNotes`, `unsubReq` e `unsubMember` sono gestiti per la sessione, ma il listener globale su `members` avviato per l'amministratore non conserva la funzione unsubscribe: usa solo `window.__TURNI_MEMBERS_WATCH=true`. Dopo logout/cambio account non viene disattivato esplicitamente; il flag impedisce anche una nuova sottoscrizione quando un amministratore rientra. Il callback può conservare `memberCache` e aggiornare `fb-admin` fuori dalla sessione per cui era stato creato. Le Firestore Rules possono interrompere il listener quando l'utente perde i permessi, ma questo non sostituisce la gestione esplicita del ciclo di vita né azzera la cache in memoria.
- Il listener globale degli aggiornamenti è anch'esso persistente per scelta applicativa; va distinto dai listener contenenti dati amministrativi o personali e documentato con una policy esplicita. Il suo callback non è associato a una specifica sessione.
- `watchAuth` restituisce l'unsubscribe di `onAuthStateChanged`, ma il chiamante non conserva il riferimento. Per una pagina che vive quanto il documento può essere intenzionale; resta però assente un teardown coordinato per test, remount o disattivazione del modulo.
- Non è stato individuato un test d'integrazione browser che ritardi deliberatamente `reload/getAccess` per A, completi prima B e poi A, e verifichi che A non possa riaprire la UI; né un test che controlli la cessazione dei listener admin e l'azzeramento delle relative cache dopo logout/revoca.

**Gate aggiuntivi:**

1. Rendere sincrono il blocco della sessione precedente appena cambia l'UID o arriva null: chiudere le viste protette, invalidare operazioni in corso e azzerare lo stato di autorizzazione prima di qualsiasi `await`.
2. Associare ogni callback Auth a un generation token/UID e ricontrollarlo dopo ogni `await`; scartare risultati tardivi e impedire che un vecchio `activate/emit` sovrascriva la sessione più recente.
3. In ogni ramo di errore/revoca, emettere uno stato fail-closed e pulire principal, cache e viste; non lasciare attiva la precedente sessione in attesa di un nuovo evento.
4. Conservare e invocare tutti gli unsubscribe; separare listener pubblici da listener amministrativi/personali. Azzerare `memberCache`, `itemsCache` e DOM amministrativo al cambio sessione e ricreare i listener solo dopo nuova autorizzazione.
5. Aggiungere test sintetici con Auth Emulator e Firestore Emulator più test browser di eventi fuori ordine, errori di rete durante cambio account, logout/revoca mentre un listener è attivo, re-login admin e verifica che non restino dati/cache della sessione precedente.

**Esito:** il flusso Auth legacy non dimostra una barriera fail-closed contro callback asincroni fuori ordine o errori durante il cambio account; inoltre il listener amministrativo globale non ha teardown esplicito e conserva cache. In combinazione con lo storage legacy globale già documentato, questi aspetti sono un blocco P0 per uso multi-account e fusione. Sono richiesti test concorrenti prima di dichiarare risolto il problema. Nessun runtime, regola, account o dato è stato modificato.


### Audit supplementare — concorrenza tra schede, storage e blocco PIN (2026-11-29)

**Perimetro:** bootstrap e writer legacy in `index.html`, gestione PIN e sessione Firebase in `firebase-ui-v3-13.js`/ `firebase-client.js`. Ricerca statica nel repository; nessuna sessione reale, nessun dato utente, nessun test eseguito.

**Evidenze:**

- Il bootstrap legge `tg_online_v1` e `tg_extra_v1` in ogni documento e mantiene copie in memoria (`S` e `X`). Le schede dello stesso profilo browser condividono le chiavi localStorage, ma non le copie in memoria.
- I writer legacy aggiornano localStorage senza un listener `storage` o un protocollo `BroadcastChannel` che riconcili lo stato delle altre schede. Due schede aperte possono quindi lavorare su snapshot differenti e sovrascriversi: l'ultima scrittura dell'intero oggetto può eliminare modifiche fatte dall'altra scheda. Non è documentata una strategia di conflitto o revisione per questo archivio legacy.
- Non è stato trovato un coordinamento cross-tab che propaghi logout, cambio UID, revoca membership o blocco PIN a tutte le schede. Il gate e l'evento `turni-firebase-session` operano nella singola finestra; una scheda già aperta può mantenere DOM e oggetti in memoria indipendenti. La verifica backend delle Rules resta applicabile alle operazioni Firestore, ma non protegge i dati locali già caricati né i relativi export.
- Il PIN legacy è verificato da un handler nella pagina e i contatori `tries/until` sono variabili in memoria. Non sono condivisi tra schede e si azzerano quando la pagina viene ricreata: il limite di cinque tentativi/30 secondi non è un rate limit persistente o cross-tab. Il PIN resta comunque un blocco UI, non cifratura; non va presentato come protezione dei dati locali.
- Il cambio account Firebase non ripartiziona l'archivio legacy. La combinazione tra localStorage condiviso, stato per-tab e assenza di invalidazione cross-tab lascia aperto il rischio di dati obsoleti, sovrascrittura e visibilità residua in altre schede.
- La ricerca nel repository non ha trovato uso di `BroadcastChannel` o listener `storage` per coordinare la sessione legacy. Non è stato individuato un test browser multi-tab che apra due pagine sul medesimo profilo, modifichi dati concorrenti e verifichi logout/revoca/PIN su entrambe.

**Gate aggiuntivi:**

1. Definire un unico coordinatore cross-tab per sessione e account, con messaggi minimali e verificabili; ogni scheda deve chiudere viste e invalidare operazioni quando cambia UID o la sessione diventa nulla. Non trasmettere dati personali nei messaggi.
2. Non affidare a notifiche cross-tab la prova di autorizzazione: ogni azione remota deve continuare a verificare token, membership e binding lato server; i dati locali devono restare segregati per account e ownership.
3. Introdurre revisioni/locking o transazioni per scritture legacy concorrenti; evitare la riscrittura cieca di interi snapshot obsoleti. In caso di conflitto, bloccare e richiedere riconciliazione, senza perdita silenziosa.
4. Definire esplicitamente il comportamento PIN multi-tab e il rate limit. Se il PIN resta solo UI, documentare che non protegge copie localStorage o export e non equivale a cifratura.
5. Aggiungere test Playwright multi-page sullo stesso browser context: scritture concorrenti S/X, cambio account, logout, revoca, PIN, reload, export da scheda secondaria e chiusura/riapertura; asserire isolamento, invalidazione e assenza di lost update.

**Esito:** l'archivio legacy non dimostra consistenza tra schede né propagazione di logout/revoca/blocco. I contatori PIN sono locali alla pagina e non costituiscono un limite condiviso. Questi gap rafforzano il blocco P0 di isolamento multi-account, integrità e privacy; nessun runtime, dato, regola o account è stato modificato.


### Audit supplementare — cache PWA e copie locali persistenti (2026-11-29)

**Perimetro:** `sw.js`, registrazione service worker in `index.html`, bootstrap legacy e migrazione delle chiavi locali. Analisi statica; nessuna cache di un browser reale ispezionata e nessun dato utente letto.

**Evidenze:**

- Il service worker intercetta tutte le richieste GET same-origin. Per le risposte riuscite usa `cache.put(request, response.clone())` senza esaminare `Cache-Control`, `private`, `no-store`, `Vary` o un'allowlist di percorsi pubblici. Navigazioni e `updates.json` hanno rami dedicati, ma le altre GET non hanno una distinzione tra asset statici e possibili risposte applicative private.
- Nel codice esaminato non è stata dimostrata una sincronizzazione same-origin dei turni o dei parametri: l'entrypoint Firebase effettivo gestisce account, membership, richieste e notifiche, mentre i dati legacy restano in localStorage. Quindi non affermo che oggi la cache contenga turni o cedolini; il problema è che il service worker non impedirebbe preventivamente di memorizzare una futura risposta privata same-origin.
- Le cache con prefisso `turnigpg-tg-` delle versioni precedenti vengono eliminate in `activate`; la pulizia è limitata a quel prefisso e non cancella localStorage, IndexedDB, download, backup o altre cache del browser. `clients.claim()` prende il controllo delle pagine aperte e l'installazione chiama `skipWaiting()`: resta valido il gap già registrato sulla transizione tra versioni e schede che possono eseguire codice di release differenti.
- Il bootstrap legacy copia le chiavi `tg_online_v1_user_*` e `tg_extra_v1_user_*` nelle chiavi globali quando trova esattamente un profilo. Le chiavi sorgente non vengono eliminate e le precedenti chiavi globali possono essere conservate in `*_pre_local_backup`. È una copia, non una migrazione con ownership, cutover e cancellazione verificati; il materiale può quindi rimanere in più posizioni locali.
- Il service worker non fornisce un comando di cancellazione completa dei dati dell'app. L'eliminazione delle vecchie cache di versione non equivale a logout o wipe dei dati locali; i gap di cancellazione localStorage/IndexedDB e degli archivi separati restano aperti.
- La registrazione del service worker è best-effort e il catch non mostra un errore all'utente. Non sono stati individuati test PWA che verifichino risposte private no-store, cache di GET autenticati, pulizia completa, aggiornamento con più schede o recupero dopo interruzione.

**Gate aggiuntivi:**

1. Applicare una allowlist stretta di asset pubblici per la cache PWA; escludere esplicitamente API, richieste con credenziali, risposte private e qualsiasi risposta `no-store/private`. Non basarsi solo sull'origine della URL.
2. Aggiungere test del service worker con risposte sintetiche pubbliche e private, header Cache-Control differenti, richieste con credenziali e verifica che i payload privati non vengano scritti in Cache Storage.
3. Definire un'operazione di cancellazione distinta dal logout che inventari e verifichi Cache Storage, localStorage, IndexedDB, chiavi di backup, archivi separati e stato in memoria; mostrare esito e residui non cancellabili.
4. Sostituire la copia automatica delle chiavi legacy con una migrazione esplicita, account-bound e verificabile; mantenere quarantena quando l'ownership è ambigua e prevedere verifica delle copie residue prima di dichiarare conclusa la migrazione.
5. Testare update/skipWaiting/clients.claim con più schede, richieste in corso e cambio account; assicurare che nessuna scheda mantenga dati o codice di sessione precedente.

**Esito:** il service worker ha una politica cache troppo ampia per essere sicura come default in presenza di futuri endpoint privati, ma non è stata trovata evidenza che attualmente memorizzi turni o cedolini remoti. La copia legacy conserva più copie locali e non costituisce migrazione o cancellazione. Il gate privacy/isolamento e la fusione restano bloccati. Nessun runtime, cache reale, dato o account è stato modificato.


### Audit supplementare — logout, cancellazione e recupero delle copie locali (2026-11-29)

**Perimetro:** `index.html`, `src/core/database/database.js`, `src/core/database/create-dsm-session.js`, `src/core/account/account-lifecycle-coordinator.js`, schema IndexedDB, `local-reader.js` e pagina di sola lettura migrazione. Analisi statica; nessun browser, profilo utente, file scaricato o archivio reale è stato aperto.

**Evidenze:**

- Nel legacy, `save()`, `xsave()` e `storeHistory()` persistono rispettivamente `tg_online_v1`, `tg_extra_v1` e `tg_change_history_v1` in localStorage. La gestione di uscita `closeApp()` arresta la lettura vocale, svuota i campi password/PIN temporanei e tenta di chiudere la finestra; non cancella le chiavi persistenti, le copie `*_user_*`, i backup precedenti o la cache.
- Il logout Firebase legacy gestisce la sessione Firebase ma non è collegato a un wipe dell'archivio locale. La scadenza/revoca dell'accesso può quindi nascondere la UI protetta senza cancellare i dati già presenti sul dispositivo.
- Il bootstrap mantiene la copia automatica delle chiavi `tg_online_v1_user_*` e `tg_extra_v1_user_*` verso le chiavi globali quando ne trova una sola; conserva le chiavi sorgente e può conservare il valore globale precedente in `*_pre_local_backup`.
- `local-reader.js` importa record da `tg_training_local_v1` nell'archivio `X.skills` con ID derivati dal vecchio ID, quindi salva `X`; la chiave sorgente separata non viene rimossa. È una seconda copia locale, non una migrazione con verifica e rimozione della sorgente.
- Il Core usa il database IndexedDB persistente `DSM_ENTERPRISE_DB`. `createDSMCoreSession.logout()` avvia la transizione lifecycle, invalida il contesto account e interrompe le risorse registrate; `dispose()` dismette la sessione e i listener. Nessuno dei due esegue `indexedDB.deleteDatabase` o cancella gli object store. `closeDSMDatabase()` chiude la connessione e invalida aperture pendenti, ma non elimina i record.
- Gli object store Core sono partizionati logicamente per `accountId`; la chiusura del contesto impedisce l'accesso tramite i repository, ma i record restano sul dispositivo per una successiva riattivazione dello stesso account. La partizione logica non è cancellazione né cifratura.
- L'export legacy genera file JSON plaintext o cifrati tramite download del browser/host. Il nome include la data ma non un ID univoco; l'app non tiene un inventario dei file creati, non ne verifica le copie successive e non può cancellare i file dalla cartella Download, da backup del sistema operativo, cloud drive o copie condivise. Il browser può rinominare i duplicati secondo le proprie regole; questo non è controllato dall'app.
- Il payload di backup resta incompleto rispetto all'archivio locale: include params/profile/shifts e alcune sezioni extra, ma non copre `leavePayslip`, `tg_change_history_v1` e l'archivio formazione separato come fonti autonome. Il ripristino non è una strategia generale di recupero delle copie residue e può sovrascrivere valori presenti.
- La pagina di migrazione analizza il file selezionato in memoria e non lo carica né lo importa; non esegue scansione del dispositivo, inventario dei download, deduplicazione delle copie, cancellazione o verifica di ownership. Non può certificare che non esistano altre copie.
- Nessun percorso esaminato dimostra una cancellazione completa e verificabile di localStorage, IndexedDB, Cache Storage, memoria delle schede, archivi legacy separati e file esterni. Non è possibile promettere cancellazione dei download o delle copie gestite dal sistema operativo/browser.

**Gate aggiuntivi:**

1. Distinguere esplicitamente logout, revoca accesso, chiusura database, cancellazione locale e cancellazione dei backup esterni; non presentare una di queste operazioni come equivalente alle altre.
2. Progettare un wipe locale esplicito, con conferma e inventario per origine e account: chiavi legacy e varianti, IndexedDB/object store, Cache Storage, memoria e schede, archivi formazione/storico e residui. La procedura deve essere idempotente, gestire database bloccati da altre schede e riportare esito parziale/fallimenti senza dichiarare successo.
3. Separare cancellazione locale da file già scaricati: offrire istruzioni per la loro gestione, ma dichiarare che l'app non può attestare né imporre l'eliminazione di download, copie cloud o backup del dispositivo.
4. Definire un manifest di copertura versionato per backup e restore, con provenienza, account sorgente, data, schema, hash e inventario dei domini inclusi/esclusi; nessun hash o timestamp da solo prova ownership o freschezza.
5. Aggiungere test sintetici end-to-end: logout senza wipe, wipe completo, database bloccato, più schede, copie legacy e archivio formazione, download duplicati simulati, restore parziale e verifica post-operazione che nessuna sorgente venga rimossa prima di un commit verificato.
6. Mantenere il restore bloccato fino a staging/rollback atomico e copertura completa dei domini che si intende preservare.

**Esito:** logout e revoca non sono cancellazione; la persistenza locale è intenzionale e il codice esaminato non offre un wipe completo verificabile. Le copie legacy e l'archivio formazione separato possono coesistere; i file scaricati restano fuori dal controllo dell'app. Il recupero tramite backup è parziale e il restore resta P0. Fusione bloccata. Nessun dato, file, account, database o runtime è stato modificato.


### Audit supplementare — identità, collisioni e completezza dei backup (2026-11-29)

**Perimetro:** serializzazione JSON, cifratura v2/v3, nomi file, importazione backup e copia dell'archivio formazione legacy in `index.html`. Analisi statica; nessun backup reale creato o aperto.

**Evidenze:**

- Export plaintext e cifrato serializzano params/profile/shifts e `extra.quota/real/tpl/skills`. Non includono `leavePayslip`, `tg_change_history_v1` né `tg_training_local_v1` come archivio separato. La cifratura AES-GCM protegge integrità e riservatezza del contenitore, non dimostra chi lo ha creato, a quale account appartiene, se sia il backup più recente o se il contenuto sia completo.
- Il formato v3 aggiunge `created` al payload, ma non un identificatore canonico account/UID, un manifest di copertura, un numero di sequenza monotono o una prova di ownership. Il v2 non ha neppure il campo `created`. Data e hash del file non sostituiscono una prova di identità o freschezza.
- I nomi dei file plaintext e cifrati usano soltanto il giorno (`backup-turni-gpg-YYYY-MM-DD.json` e `backup-cifrato-turni-gpg-YYYY-MM-DD.json`). Più backup creati nello stesso giorno possono quindi avere lo stesso nome richiesto; eventuali suffissi/duplicati dipendono dal browser o dal provider download, non da un identificatore gestito dall'app.
- Il codice di importazione accetta un JSON con `shifts` array senza verificare un account proprietario o una corrispondenza con l'utente autenticato. È un import locale: non è una prova che i dati appartengano all'account attivo. Un backup valido cifrato può essere riutilizzato su un altro profilo/dispositivo se chi importa possiede password o codice.
- La copia automatica di `tg_training_local_v1` crea ID `legacy-<id>`; quando il record non ha ID, la chiave risultante è sempre `legacy-`. Il controllo di esistenza per ID fa sì che, in presenza di più record senza ID, soltanto il primo venga copiato. Se un record esistente cambia contenuto mantenendo lo stesso ID, l'importazione non aggiorna la copia già presente. La sorgente separata resta conservata: non c'è riconciliazione verificata né segnalazione delle collisioni.
- La funzione di importazione backup salva uno snapshot temporaneo per l'undo che omette `skills` e `leavePayslip`; il percorso di errore dopo mutazioni non ha rollback atomico. Il pulsante di annullamento dopo successo ripristina solo i campi nello snapshot incompleto. Questi limiti sono già gate P0 e sono confermati dal codice attivo.
- La decifratura v3 tenta wrapper password e recovery code e verifica il tag GCM prima di restituire il payload. Questa prova riguarda il contenitore, non la provenienza del documento né la correttezza semantica dei record importati.

**Gate aggiuntivi:**

1. Aggiungere manifest/versione con domini inclusi/esclusi, schema e conteggi; identificatore backup casuale univoco e timestamp, senza usarli come prova di ownership.
2. Associare il backup a un contesto account verificato solo se esiste un mapping autorevole; altrimenti dichiararlo esplicitamente portabile e richiedere revisione/conferma prima dell'importazione in qualsiasi archivio account-bound.
3. Definire una politica anti-rollback e di conflitto: un backup cifrato autentico ma vecchio non deve sovrascrivere silenziosamente dati più recenti. Richiedere anteprima e confronto, senza considerare l'orologio locale come autorità.
4. Per `tg_training_local_v1`, rifiutare o mettere in quarantena record senza ID stabile, rilevare ID duplicati con contenuti differenti e mostrare conteggi di mancata importazione; preservare la sorgente fino a commit e verifica.
5. Test sintetici per più backup nello stesso giorno, stesso file ripetuto, backup vecchio, cambio account, password/codice corretti ma account differente, record formazione senza ID, ID duplicato e stesso ID con contenuto mutato.
6. Mantenere PREPARE/COMMIT e rollback completo come prerequisiti; non utilizzare il ripristino attuale per migrazione o recupero di dati da preservare.

**Esito:** il contenitore cifrato è autenticato crittograficamente ma non è legato a un proprietario o a una revisione canonica; l'importazione è portabile e può essere applicata localmente senza verifica account. L'importazione dell'archivio formazione può perdere record privi di ID e ignorare aggiornamenti con ID già presente. Backup/restore e migrazione restano bloccati. Nessun runtime o dato è stato modificato.


### Audit supplementare — validazione del file di backup in ingresso (2026-11-29)

**Perimetro:** handler effettivo `#file.onchange` in `index.html`, decifratura v2/v3 e percorso di restore. Analisi statica; nessun file utente è stato caricato.

**Evidenze:**

- Il file viene letto integralmente con `FileReader.readAsText` e passato a `JSON.parse`; non è presente in questo handler un limite preventivo alla dimensione del file o al numero di record. Un JSON molto grande può consumare memoria e bloccare la scheda prima della validazione.
- La validazione strutturale iniziale verifica essenzialmente che esista `shifts` e che sia un array. Non richiede una versione/schema del payload per il ramo JSON plaintext e non applica una validazione completa campo-per-campo di params, profile, extra e di ogni turno prima di iniziare il ripristino.
- `params` e `profile` vengono combinati con spread dell'oggetto in ingresso; i turni che hanno `date` e `type` vengono mantenuti e combinati con default, senza un allowlist completo di proprietà e tipi per il restore. Campi aggiuntivi o valori semanticamente non validi possono quindi entrare nello stato locale e raggiungere le funzioni di rendering/calcolo.
- Il ripristino filtra i turni incompleti e assegna un ID a quelli mancanti, poi chiama deduplicazione e scritture sequenziali. Queste trasformazioni non sono mostrate come piano PREPARE, non richiedono approvazione per record e possono modificare silenziosamente il contenuto importato.
- Per v3 il tag AES-GCM autentica il payload cifrato rispetto alla chiave; non rende affidabile lo schema applicativo né impedisce a chi conosce la password di creare un payload cifrato malformato. Anche il ramo plaintext è direttamente importabile.
- Il catch mostra un messaggio generico di file non valido/danneggiato; non fornisce un report per record e non dimostra rollback dopo una scrittura parziale. Il limite di dimensione e la validazione completa devono precedere qualsiasi mutazione.
- Il backup v2/v3 non è un formato di scambio account-bound e il restore non applica un vincolo di identità canonica; si somma ai rischi di ownership e anti-rollback già documentati.

**Gate aggiuntivi:**

1. Definire uno schema JSON versionato e validatore rigoroso per ogni dominio e proprietà; rifiutare proprietà sconosciute o quarantinarle esplicitamente, senza propagare oggetti arbitrari allo stato runtime.
2. Imporre limiti prima della lettura/decifratura e dopo la decodifica: byte massimi, conteggio record, profondità, lunghezze stringhe e dimensioni dei campi; gestire errori di memoria in modo esplicito.
3. Separare parsing/validazione pura da mutazioni. Generare un piano PREPARE con conteggi di importati, scartati, trasformati, duplicati e conflitti, con riferimenti non sensibili; richiedere conferma prima del COMMIT.
4. Validare date, orari, ore, enum, ID, riferimenti e intervalli secondo il contratto canonico, senza generare ID o deduplicare silenziosamente.
5. Eseguire COMMIT atomico con snapshot completo e rollback verificato; fault-injection dopo ogni fase e test di uguaglianza profonda dello stato dopo errori.
6. Test sintetici per JSON enormi, array enormi, proprietà sconosciute, tipi errati, date impossibili, turni parziali, ID duplicati, payload v2/v3 malformati e payload GCM valido ma schema non valido.

**Esito:** il controllo d'ingresso del restore è troppo permissivo rispetto a un archivio che contiene dati personali e valori usati da calcoli/rendering. Il fatto che un backup v3 sia autenticato crittograficamente non sostituisce la validazione dello schema. Non usare il restore attuale per dati da preservare o migrazione. Nessun runtime o dato è stato modificato.


### Audit supplementare — semantica dei turni tra Legacy, Core e backend (2026-11-29)

**Perimetro:** `index.html` (`cleanShift`), `src/core/services/shift-service.js`, `functions/src/membership/employee-shift-service.js` e adapter legacy read-only. Ispezione statica; nessun turno personale consultato.

**Incompatibilità dimostrata sulle ore:**

- Legacy `cleanShift` conserva `hours` dopo conversione numerica e clamp 0–48. Non deriva automaticamente le ore dagli orari.
- Core `ShiftService.normalizeShift` valida e conserva il valore `hours` fornito. Se gli orari sono presenti, non verifica che la durata coincida con quel valore.
- Il backend DSM valida il campo `hours`, ma poi persiste `deriveEmployeeShiftServiceHours(start_time, end_time)`: con entrambi gli orari presenti il valore inviato viene sostituito dalla differenza oraria. Se gli orari mancano, la funzione restituisce zero.
- Esempio riproducibile dal codice: turno 08:00–16:00 con `hours: 7.5`. Legacy e Core mantengono 7,5; il backend calcola 8. Il dato può quindi cambiare passando da archivio locale a Core e poi al backend, con conseguenze su riepiloghi e calcoli economici.
- La derivazione backend non modella pause, intervalli retribuiti/non retribuiti, arrotondamenti o ore manuali validate. Non è possibile considerarla una regola economica canonica senza una decisione di dominio.

**Altre differenze di validazione:**

- Legacy `cleanShift` accetta separatamente un orario iniziale o finale se il formato è `HH:MM`; Core e backend richiedono entrambi gli orari oppure nessuno, e rifiutano anche orari uguali. Record legacy che prima venivano conservati possono quindi essere respinti nel percorso Core/backend.
- Legacy normalizza gli orari con un controllo di formato a due cifre, mentre Core/backend applicano il controllo più stretto su ore 00–23 e minuti 00–59. Valori come `29:75` possono essere mantenuti dal normalizzatore legacy ma non superano i validator successivi.
- L'adapter di anteprima separa `legacyId` dai campi normalizzati Core; il modello Core non accetta il campo legacy `id` nel payload del servizio. Un futuro mapper deve conservare il collegamento alla fonte in metadati di migrazione separati, non perdere l'ID né trattarlo come identità account/Employee.
- I validator data in più livelli usano implementazioni diverse. L'adapter legacy verifica il calendario reale ma non impone da solo il limite minimo di anno richiesto dal progetto; le date 0000–0099 devono essere bloccate da un'unica policy condivisa prima del cutover.

**Gate aggiuntivi:**

1. Decidere una sola semantica ufficiale per ore: durata lorda, durata netta, pause, turni notturni oltre mezzanotte, ore manuali, arrotondamenti e turni senza orari.
2. Rendere identici i risultati dei validator Legacy/Core/backend o dichiarare trasformazioni esplicite nel piano di migrazione; non correggere né ricalcolare senza anteprima.
3. Definire il comportamento per orari parziali, uguali e fuori intervallo; quarantena dei record non conformi, senza cancellazione silenziosa.
4. Separare ID legacy, ID Core e ID server con riferimenti di provenienza persistenti e collision-safe.
5. Aggiungere fixture sintetiche golden che attraversino adapter → Core → callable/backend e confrontino ore, date, flag, ID e valori dopo ogni passaggio.
6. Includere casi con pause, 08:00–16:00/7,5 ore, intervalli notturni, orari mancanti/parziali, 29:75, ID duplicati e date 0099/0100; testare la parità e le trasformazioni, non soltanto l'accettazione del singolo livello.

**Esito:** oggi non esiste equivalenza semantica dimostrata tra i tre percorsi. La discrepanza sulle ore è concreta e può alterare dati usati nei riepiloghi; il mapping Legacy→Core→backend non deve essere attivato finché le regole non sono deliberate e verificate end-to-end. Nessun runtime o dato è stato modificato.


### Audit supplementare — identità e rinnovi dell'archivio formazione (2026-11-29)

**Perimetro:** `inspectLegacyExtras`, `inspectLegacyArchive` in `src/core/legacy/legacy-read-adapter.js`, schema Core e test plan di migrazione. Analisi statica su codice e contratti; nessun archivio personale aperto.

**Evidenze:**

- L'archivio `tg_training_local_v1` viene analizzato separatamente da `tg_extra_v1.skills`. Le due collezioni hanno campi sorgente differenti: l'archivio usa `provider`, mentre la sezione skills usa `issuer`. Il mapper traduce provider→issuer, ma non esiste ancora un contratto di equivalenza verificato per tutti i campi e le versioni storiche.
- Per l'archivio formazione, l'ID Core temporaneo è costruito come `legacy-training-<indice>`; l'ID sorgente è conservato separatamente come `sourceId`. L'indice cambia se vengono inserite, rimosse o riordinate voci nella fonte: non è quindi un'identità stabile tra snapshot.
- Il validatore dell'archivio non rileva ID sorgente duplicati. Due record con lo stesso `sourceId` possono essere entrambi dichiarati `ready`, pur non essendo distinguibili con certezza. Anche `inspectLegacyExtras` non applica un controllo di unicità agli ID delle skills.
- Il limite di 200 elementi mette in quarantena le voci oltre soglia, ma non esiste nel risultato un identificatore stabile che consenta di riallinearle dopo riordino o modifica della fonte. Un piano di migrazione non può usare il solo indice come chiave di riconciliazione.
- Le date di corso e scadenza sono validate come date di calendario, ma non viene imposta una relazione temporale tra loro: scadenza precedente al conseguimento, date future o rinnovi sovrapposti restano possibili senza un esito semantico dedicato. L'assenza di una data resta distinta da una data non valida, ma non viene stabilita la regola di validità per qualifiche senza data.
- La riconciliazione già presente confronta firme composte da titolo, ente, date e ore e segnala gruppi ambigui; non prova che due record con firma uguale siano lo stesso attestato né che due rinnovi con titolo uguale siano duplicati. Non deve deduplicare automaticamente.
- Il report read-only può inventariare l'archivio separato, ma la UI di migrazione non gli passa `archiveEntries`: la preview ordinaria non dimostra quindi la copertura effettiva di `tg_training_local_v1`. Il conteggio nell'inventario non equivale a importazione o riconciliazione.

**Gate aggiuntivi:**

1. Definire un ID di provenienza stabile per ogni record, basato su identificatore sorgente verificato oppure su fingerprint versionato della fonte; conservare indice solo come posizione diagnostica.
2. Rilevare ID duplicati e collisioni dopo normalizzazione; metterli in quarantena senza scegliere un record vincitore.
3. Definire esplicitamente il mapping `provider`/`issuer`, campi assenti, ente sconosciuto, date mancanti e versioni dell'archivio.
4. Deliberare regole per data conseguimento, scadenza, rinnovo, validità futura e attestati senza scadenza; non inferire equivalenza da titolo o firma.
5. Collegare la preview all'archivio separato e dimostrare la copertura di tutte le fonti con conteggi riconciliati; una fonte non letta deve apparire come `incomplete`, non come vuota o valida.
6. Aggiungere fixture sintetiche con ID duplicati/mancanti, riordino e inserimento di record, due rinnovi con titolo uguale, date invertite, provider diversi, campi sconosciuti e 199/200/201 record. Ripetere l'analisi dopo riordino e verificare che la provenienza resti stabile.

**Esito:** il codice di anteprima evita alcune perdite silenziose, ma l'identità delle voci formazione non è ancora stabile e la copertura dell'archivio separato non è dimostrata nella UI ordinaria. Nessun import automatico o deduplicazione è autorizzato. Nessun runtime o dato è stato modificato.


### Audit supplementare — ambiguità nella riconciliazione formazione multi-sorgente (2026-11-29)

**Perimetro:** `inspectLegacyReconciliation(candidates, archiveEntries)` e il suo utilizzo nella UI di migrazione. Analisi statica; nessun dato personale elaborato.

**Evidenze aggiuntive:**

- La riconciliazione segnala correttamente gruppi con firme identiche ripetute e gruppi con lo stesso titolo ma dati diversi come ambigui. Tuttavia, dopo averli marcati, costruisce comunque coppie `trainingMatches` e `sameTitleDifferentData` abbinando gli elementi per posizione nell'array fino al minimo dei conteggi.
- Di conseguenza, i riferimenti di coppia prodotti anche per gruppi ambigui non dimostrano corrispondenza tra attestati: l'ordine degli elementi può determinare quale record viene accoppiato. Un consumatore futuro non deve trattare tali coppie come associazioni certe né usarle per deduplicare o sovrascrivere.
- Il risultato espone conteggi e riferimenti limitati, ma non una classificazione individuale con motivazione e livello di confidenza per ciascun record. Oltre i primi riferimenti, il confronto è troncato e il solo conteggio non basta a una revisione puntuale.
- La UI `legacy-migration-page.js` usa `inspectLegacyExport`, non `inspectLegacyReconciliation`; non offre selezione di più snapshot o `archiveEntries`. Quindi la riconciliazione multi-sorgente esiste come funzione tecnica, ma non è una procedura accessibile e verificabile nel flusso ordinario.

**Gate aggiuntivi:**

1. Separare esplicitamente le coppie certe dalle candidate ambigue; non produrre coppie individuali definitive per gruppi con duplicati o solo titolo coincidente.
2. Se serve proporre candidati, restituire insiemi di possibili corrispondenze senza assegnazione posizionale e senza azioni distruttive.
3. Ogni associazione deve essere verificabile con provenienza stabile, campi confrontati e motivazione; una revisione umana deve poter mantenere entrambi i record come attestati distinti.
4. Rendere visibile nel flusso di revisione il numero di fonti, archivi assenti, record non confrontabili e record esclusi per troncamento; impedire stato `ready` se la copertura è parziale.
5. Aggiungere fixture sintetiche permutando l'ordine degli stessi record: l'insieme dei candidati e l'esito di ambiguità devono restare invariati. Verificare che nessuna coppia ambigua venga promossa a identità certa.

**Esito:** la riconciliazione è solo diagnostica e non deve essere interpretata come abbinamento affidabile quando segnala ambiguità. La UI ordinaria non la espone. Il gate formazione resta aperto; nessuna modifica runtime o importazione è stata effettuata.

## Audit supplementare — continuità economica, decorrenza contrattuale e storico modifiche

Verifica statica di `ProfileService`, `ProfileRepository`, `BaseRepository`, `HistoryRepository`, `HistoryService`, UI storico e adapter legacy. Nessun dato personale o cedolino reale utilizzato.

### Profilo economico e contrattuale Core

- Il profilo Core conserva un solo oggetto corrente `params` (17 parametri economici) e un solo oggetto `profile` (CCNL, sezione, livello, ruolo, `effective_date`). `effective_date` è una stringa data validata, ma non è un registro di periodi di validità.
- Gli aggiornamenti applicano una patch al valore corrente e incrementano la revisione del record. Non emerge un modello di versioni contrattuali con intervalli `validFrom/validTo`, né una risoluzione dei parametri applicabili a un mese storico.
- Di conseguenza una variazione di paga base, livello, aliquota o indennità può sostituire il valore corrente senza che il Core possa ricostruire in modo autonomo quale insieme di parametri fosse applicabile a un periodo passato. La data di decorrenza singola non risolve cambi multipli, retroattività o periodi sovrapposti.
- Il repository profilo non aggiunge una semantica payroll: non sono presenti in questo vertical slice un motore di calcolo Core o un legame versionato tra cedolino/mese e parametri usati.

### Storico Core: audit delle operazioni, non storico dei valori

- `BaseRepository` scrive nella stessa transazione IndexedDB l'operazione sul record e un evento in `history`; gli eventi riportano entità, ID, azione e revisioni precedente/nuova.
- `HistoryRepository` rende gli eventi non modificabili/non cancellabili tramite i suoi metodi pubblici. Tuttavia il payload storico non conserva i valori precedenti e successivi del profilo o dei parametri economici.
- `HistoryService` e la pagina storico mostrano descrizioni sanificate e revisioni, non un diff ripristinabile. La pagina carica al massimo 200 eventi recenti; il CSV esporta gli eventi ricevuti, non costituisce un archivio completo e autonomo delle versioni.
- Quindi la cronologia Core dimostra che una modifica è stata registrata, ma non permette di ricostruire l'importo precedente, confrontare i parametri economici nel tempo o ripristinare il profilo a una revisione storica. L'immutabilità dei metodi repository non equivale da sola a garanzia antimanomissione o conservazione esterna.

### Storico e dati economici legacy

- Il legacy registra in `tg_change_history_v1` fino a 50 eventi, con `before` e `after` per modifiche parametri e turni. L'undo opera sull'ultima modifica registrata; la UI avverte che importazioni documenti e ripristini backup non vengono registrati.
- L'inventario read-only riconosce e valida la struttura di questa chiave separata, ma il backup standard JSON/cifrato non la include. Non è quindi corretto assumere che il normale export trasporti la cronologia economica.
- `tg_extra_v1.real` contiene valori mensili separati; `leavePayslip` è riconosciuto dall'adapter ma non è incluso nell'export standard. I valori mensili non sono automaticamente collegati a una versione dei parametri, a un documento sorgente o a un identificativo di cedolino.
- La preview di riconciliazione confronta i campi di profilo/parametri tra snapshot e segnala conflitti, ma non definisce quale versione sia valida per ciascun mese né crea una sequenza contrattuale verificata. Un valore diverso tra due backup non basta a stabilire data, causa o correttezza della variazione.

### Gate prima della fusione o di qualsiasi import economico

1. Definire un modello versionato del profilo/parametri con decorrenza esplicita, chiusura del periodo precedente, gestione retroattività e divieto di intervalli ambigui.
2. Associare ogni calcolo mensile/valore importato alla versione parametri effettivamente usata, alla fonte e alla data di acquisizione; distinguere stime, importi dichiarati e valori verificati.
3. Progettare uno storico economico con diff minimali e sanificati, accesso per account, conservazione/retention e comportamento di export/restore espliciti. Non inserire dati di cedolino o dettagli retributivi negli eventi ordinari se non indispensabile.
4. Ampliare il backup/migration inventory per includere e contare separatamente storico, valori mensili e snapshot cedolino; mostrare omissioni, record non riconciliati e intervalli mancanti prima di qualunque scrittura.
5. Definire come trattare le importazioni OCR, gli aggiornamenti manuali e i restore: ogni mutazione deve essere tracciabile, non sovrascrivere in silenzio dati storici e consentire una verifica prima del commit.
6. Preparare fixture sintetiche con variazioni di paga e livello a metà anno, decorrenze retroattive, mesi con cedolino ma senza profilo storico, parametri discordanti tra snapshot, storico troncato a 50 eventi, restore senza storico e aggiornamenti concorrenti.

**Esito:** gate BLOCCATO. Il Core conserva il profilo corrente e una cronologia delle operazioni, ma non offre ancora la continuità storica necessaria per ricostruire parametri economici/contrattuali applicabili a ciascun periodo. Nessuna modifica runtime, migrazione o importazione è stata eseguita.


## Audit supplementare — semantica effettiva del ripristino legacy e perdita da backup parziale

Verifica statica dell'handler di export/import in `index.html`, del normalizzatore `cleanX`, dell'adapter read-only e delle fixture `legacy-restore-adapter.test.mjs`. Nessun file personale aperto e nessun ripristino eseguito.

### Riscontri sul percorso attivo

- L'export JSON senza password serializza `params`, `profile`, `shifts` e `extra.quota/real/tpl/skills`. Non include `extra.leavePayslip`, la chiave separata `tg_change_history_v1` né l'archivio formazione separato `tg_training_local_v1`.
- Il restore accetta il file se `shifts` è un array, sostituisce profilo/parametri e ricostruisce i turni filtrando quelli privi di `date` o `type`; assegna ID ai record senza ID e invoca la deduplicazione. Queste trasformazioni non sono precedute da un piano di commit che mostri al chiamante conteggi e record esclusi.
- Se `extra` è presente come oggetto, il restore applica `cleanX(o.extra)`. Per le chiavi omesse il normalizzatore produce valori di default: quota a zero, valori mensili vuoti, modelli vuoti, qualifiche vuote e `leavePayslip: null`. Un export parziale può quindi cancellare dati locali che il file non conteneva.
- Lo snapshot usato dalla snackbar per annullare il ripristino salva solo quota, valori mensili e modelli. Non include `skills` né `leavePayslip`: l'annullamento non può ripristinare integralmente questi due domini dopo un restore.
- Il blocco `catch` mostra un messaggio di backup non valido ma non ripristina esplicitamente lo stato precedente. Se un'eccezione avviene dopo una o più assegnazioni in memoria o scritture, non è dimostrato un rollback atomico.
- Le fixture esistenti dell'adapter provano la sola lettura e l'esclusione di alcuni domini dal report, ma non dimostrano ancora che il restore UI preservi lo stato completo dopo input parziale o errore in ogni fase.

### Gate P0

1. Distinguere nel manifest ogni campo come presente, presente-vuoto, assente, escluso o non valido. Per impostazione predefinita un campo assente deve preservare il dato locale; la sostituzione richiede scelta esplicita.
2. Separare PREPARE senza scritture da COMMIT: mostrare inclusioni, esclusioni, filtri, deduplicazioni e ID generati; associare conferma e fingerprint al piano immutabile.
3. Acquisire uno snapshot integrale di tutti gli store interessati, inclusi qualifiche e snapshot ferie/permessi, e dimostrare rollback completo in caso di errore in ogni fase.
4. Rendere esplicita la copertura di storico modifiche e formazione separata; un export che li omette non deve essere presentato come backup completo.
5. Aggiungere fixture sintetiche per `extra` assente/vuoto/parziale, `leavePayslip` assente, skills preesistenti, turni filtrati, ID mancanti/duplicati, errore dopo ogni mutazione e undo con confronto profondo di tutti gli store.

**Esito:** gate P0 BLOCCATO. Il restore legacy attivo non offre ancora semantica sicura per backup parziali, rollback integrale e ripristino senza perdita. Nessuna modifica runtime, importazione o migrazione è stata eseguita.


## Audit supplementare — namespace account locale/Firebase e isolamento IndexedDB

Verifica statica di `account-context.js`, `account-guard.js`, `database-schema.js`, `BaseRepository`, lifecycle coordinator e bootstrap account. Nessuna sessione reale attivata e nessun dato locale consultato.

### Riscontro

- Il contesto account distingue `identitySource` (`local` o `firebase`), ma i repository usano come chiave di partizione esclusivamente `accountId`.
- Tutti gli object store applicativi hanno indice `accountId` e indice univoco composto `accountId_id`; i record persistiti non includono `identitySource` come parte della chiave.
- La validazione degli identificativi locali e quella degli account Firebase ammettono lo stesso alfabeto e intervallo di lunghezza. Il codice non impone prefissi o namespace disgiunti tra le due sorgenti.
- Il database IndexedDB ha un nome comune (`DSM_ENTERPRISE_DB)); il lifecycle cambia il contesto attivo e invalida operazioni, ma non crea partizioni distinte per tipo di identità.
- Pertanto l'isolamento tra account è garantito solo se l'emittente degli ID assicura globalmente che un ID locale non possa coincidere con un accountId Firebase. Tale unicità cross-namespace non è dimostrata dal modello locale. In caso di collisione, i repository potrebbero leggere record appartenenti all'altra sorgente perché il filtro è il solo `accountId`. È un rischio strutturale condizionato, non evidenza che una collisione sia già avvenuta.
- Il bridge cross-tab invalida le sessioni in altre schede, ma il messaggio BroadcastChannel è best-effort e non è una prova di identità; non sostituisce la partizione persistente.

### Gate P0

1. Rendere la chiave di partizione composta dalla sorgente d'identità e dall'identificativo stabile, oppure imporre e validare namespace non sovrapponibili lato trusted boundary.
2. Includere il namespace nei record, negli indici, nei vincoli univoci e in tutte le query repository; migrare in modo versionato i record già presenti senza attribuzione automatica ambigua.
3. Definire una policy per la transizione local→Firebase: collegamento esplicito, inventario dei due namespace, conflitti messi in quarantena e nessuna fusione automatica basata sul solo ID.
4. Aggiungere fixture sintetiche con ID locale uguale all'accountId Firebase, stesso ID record nei due namespace, cambio account durante transazioni e due schede con identità diverse; verificare assenza di letture incrociate.
5. Trattare il segnale cross-tab come invalidazione e coordinamento, non come controllo di autorizzazione; mantenere ogni verifica server-side per le operazioni remote.

**Esito:** gate isolamento account P0 BLOCCATO finché la separazione tra sorgenti identità non è dimostrata dalle chiavi persistenti e dalle fixture di collisione. Nessuna modifica runtime o migrazione è stata eseguita.


## Audit supplementare — invalidazione effettiva delle sessioni tra schede

Verifica statica del wiring UI in `dsm-canonical-account-bootstrap.js`, `dsm-canonical-account-bridge.js`, factory `createDSMCoreSession` e implementazione `account-lifecycle-cross-tab.js`.

### Riscontro

- Il bridge cross-tab esiste e può invalidare il lifecycle quando riceve un messaggio da un'altra scheda.
- La factory di sessione lo crea soltanto se riceve insieme `crossTabChannel` e `tabId`.
- Il wiring UI effettivo invoca `createSession({ db, firebaseAuthAdapter })`: non passa né canale né identificativo scheda.
- Di conseguenza il percorso UI canonico non istanzia `crossTabBridge`; il coordinamento cross-tab descritto dal modulo non è attivo in questo flusso.
- La gestione Auth locale alla scheda e i generation guard delle query non sostituiscono l'invalidazione delle altre schede. Una scheda secondaria può mantenere un contesto UI/lifecycle attivo dopo cambio account o logout effettuato in un'altra scheda, fino al proprio evento Auth o a una successiva verifica.
- Il messaggio BroadcastChannel resta comunque un segnale best-effort e non un'autorizzazione; la correzione deve mantenere i controlli server-side e non trattare il messaggio come prova di identità.

### Gate P0

1. Integrare esplicitamente il bridge cross-tab nel wiring reale, con lifecycle di apertura/chiusura del canale e ID scheda non riutilizzato impropriamente.
2. Invalidare e pulire query, listener e sessione in ogni scheda al cambio identità, logout e cambio account; gestire anche messaggi persi, canale non disponibile e cleanup fallito.
3. Prima di ogni operazione sensibile verificare comunque la sessione corrente e l'autorizzazione server-side; non fare affidamento esclusivo su BroadcastChannel.
4. Aggiungere test multi-tab sintetici sul wiring effettivo, non soltanto unit test isolati del bridge: logout in A, cambio account in A, chiusura canale, messaggio duplicato/perduto, cleanup fallito e operazione in volo in B.

**Esito:** gate lifecycle cross-tab P0 BLOCCATO: il modulo è presente ma non collegato al percorso UI canonico osservato. Nessuna modifica runtime o sessione reale è stata eseguita.


## Audit supplementare — confine tra dati cloud canonici e archivio locale Core

Verifica statica del bootstrap canonico, del bridge UI, della factory sessione e dei repository IndexedDB.

### Riscontro

- Il bridge canonico apre `DSM_ENTERPRISE_DB` e crea una sessione Core locale quando l'utente sceglie di collegare un account Firebase.
- Il profilo lavorativo, i turni personali e le proposte vengono invece letti tramite callable Firebase dedicate (`readOwnEmployeeEmploymentProfile`, `listOwnEmployeeShifts`, `listOwnEmployeeShiftProposals`). Le risposte sono renderizzate direttamente nella UI.
- Nel percorso verificato non viene chiamato alcun metodo dei repository Core per salvare tali risposte; non emerge un adapter di sincronizzazione cloud→IndexedDB né una coda di sincronizzazione per questi dati.
- Il bridge dichiara esplicitamente che la consultazione non importa né modifica dati locali. Pertanto la presenza di una sessione Firebase e l'apertura del database locale non equivalgono a una sincronizzazione.
- La consultazione cloud dipende dalle callable e dalla connettività; i dati locali Core restano un archivio distinto. Non è dimostrata continuità offline o disponibilità cross-device dei dati locali.
- `closeDSMDatabase()` chiude la connessione IndexedDB, non cancella l'archivio persistente del browser. Il logout/session dispose non deve essere interpretato come cancellazione dei dati locali.

### Impatto sulla fusione

Questo è un gap di architettura e parità funzionale, non la prova di perdita o divulgazione di dati: senza una strategia esplicita, l'utente può vedere i turni cloud nella schermata canonica ma non ritrovarli nei repository, nelle viste offline o negli export Core. Viceversa, i dati locali non vengono automaticamente caricati nel cloud.

### Gate P1

1. Definire per ogni dominio il sistema autorevole (locale o cloud), la direzione di sincronizzazione e le regole di conflitto/versione.
2. Specificare se i dati cloud devono essere disponibili offline; se sì, implementare cache locale con ownership, scadenza, invalidazione e protezione al cambio account.
3. Definire export, backup e cancellazione distinguendo dati cloud da dati IndexedDB persistenti.
4. Aggiungere test emulator sintetici per account su due dispositivi, offline/online, revoca membership e conflitti, verificando che nessun dato di un account sia riutilizzato da un altro.

**Esito:** gate di sincronizzazione/parità cross-device P1 BLOCCATO finché non è definito e verificato il contratto di sincronizzazione. Nessuna modifica runtime o importazione è stata eseguita.


## Audit supplementare — persistenza della vista dopo revoca membership e ripristino sessione

Verifica statica di `dsm-canonical-account-bridge.js`, `create-dsm-session.js`, `account-lifecycle-coordinator.js`, `firebase-auth-adapter.js`, bootstrap canonico e `firebase-client.js`. Nessun account reale attivato e nessun dato personale consultato.

### Riscontri

- Al cambio dell'utente Firebase, il bridge incrementa la generazione delle query, azzera la selezione degli account e nasconde/azzera le viste di profilo, turni e proposte. Il lifecycle della sessione Core riceve inoltre gli eventi Auth osservati dall'adapter e avvia la transizione di invalidazione.
- Al cambio della selezione account, la UI nasconde le viste e, se il contesto Firebase precedente è attivo e diverso, richiede il logout del lifecycle prima di consentire una nuova attivazione. Le risposte asincrone di profilo/turni/proposte sono protette da revisioni/generation e dal confronto con account attivo e selezionato.
- Il ripristino di una transizione Firebase incompleta non si fida del principal memorizzato: richiama `getPrincipal()` e rivalida selezione e autorizzazione prima di riattivare il contesto.
- L'adapter risolve l'autorizzazione server-side all'attivazione, forza il refresh dell'ID token e controlla la scadenza del principal. Il lifecycle nega l'uso del contesto Firebase scaduto.
- **Limite di freschezza della UI:** la revoca membership lato server non è di per sé un evento Auth di Firebase. Se l'utente resta autenticato e non esegue altre richieste, non emerge un listener/polling dedicato che rilevi la revoca e svuoti immediatamente le viste già renderizzate. Le callable successive possono essere negate dal backend, ma i dati già presenti nel DOM restano visibili finché un evento Auth, un cambio selezione o un'altra azione UI non li rimuove.
- Questo rilievo riguarda la permanenza temporanea di dati già mostrati nella sessione dell'utente; non dimostra accesso cross-account né aggiramento dell'autorizzazione server-side. Il bootstrap usa `onAuthStateChanged`; non emerge in questo flusso un meccanismo esplicito di rivalidazione periodica della membership.
- L'archivio IndexedDB resta persistente dopo logout/dispose: la sessione chiude/invalida il contesto e le risorse registrate, mentre la chiusura del database non equivale a cancellazione. La retention locale va trattata separatamente dalla revoca dell'accesso cloud.

### Gate P1

1. Definire un limite massimo di freschezza per i dati cloud mostrati e una strategia di rivalidazione membership compatibile con il backend; non basarsi soltanto sugli eventi di autenticazione.
2. Quando una callable segnala autorizzazione revocata/scaduta, invalidare la sessione UI e svuotare immediatamente profilo, turni, proposte e controlli che dipendono da quell'autorizzazione; evitare messaggi che lascino intendere che i dati siano ancora aggiornati.
3. Proteggere anche le callback di approvazione/rifiuto/proposta con un controllo post-await della generazione e dell'account attivo, così una risposta tardiva non aggiorni la UI dopo cambio sessione.
4. Definire separatamente la retention e la cancellazione esplicita dei dati IndexedDB locali; logout cloud, revoca membership e cancellazione locale sono operazioni diverse.
5. Aggiungere test emulator sintetici per revoca mentre la pagina è inattiva, revoca durante query e mutazione, cambio account mentre una callable è in volo, ripristino dopo cleanup fallito, scadenza principal e riapertura browser con IndexedDB persistente.

**Esito:** invalidazione su logout/cambio account e ripristino transizione sono presenti nel codice esaminato; resta aperto il gate di freschezza UI dopo revoca membership remota e la definizione esplicita della retention locale. Nessuna modifica runtime, sessione reale o test eseguito.


## Audit supplementare — callback di proposta non vincolate alla generazione UI

Verifica statica degli handler submit della proposta personale e delle callback Approva/Rifiuta in `dsm-canonical-account-bridge.js`. Nessuna callable reale invocata.

### Riscontri

- Le query di turni e il caricamento iniziale delle proposte catturano una generazione e, dopo l'await, confrontano generazione, account Firebase attivo e account selezionato prima di renderizzare i risultati.
- Gli handler di approvazione e rifiuto non catturano la revisione della selezione o la generazione della schermata. Dopo l'await scrivono direttamente in `proposalStatus` e avviano un nuovo caricamento delle proposte usando l'`accountId` catturato all'inizio dell'handler.
- Anche l'invio di una proposta manuale, dopo l'await, resetta il form, aggiorna il messaggio e ricarica le proposte senza verificare che sessione, account selezionato e generazione siano ancora quelli iniziali. Il blocco `finally` riabilita il pulsante anche se la vista è stata nel frattempo azzerata.
- Il caricamento successivo delle proposte applica un controllo di generazione/account prima di renderizzare i record, e `hideShiftView()` incrementa la generazione delle query. Questo riduce il rischio che una risposta di lettura tardiva ripopoli la lista dopo il cambio account, ma non protegge le scritture sullo stato condiviso della UI eseguite direttamente dagli handler.
- Una mutazione già inviata può essere completata dal server per l'account indicato, se la callable la autorizza al momento dell'elaborazione. Il cambio selezione nel browser non annulla una richiesta già accettata; il server resta il confine di autorizzazione. Il difetto osservato è quindi di coerenza/freschezza UI, non prova di bypass delle callable o di modifica cross-account.
- Possibili effetti visibili: un messaggio di esito riferito alla vecchia proposta può sovrascrivere lo stato della nuova vista; un form appena azzerato può essere nuovamente resettato da una risposta tardiva; un pulsante appartenente a un pannello ormai nascosto può essere riabilitato senza che la sessione originaria sia ancora attiva.

### Gate P1

1. Catturare all'avvio di ogni handler `accountId`, `selectionRevision` e una generazione UI dedicata; dopo ogni `await`, verificare che controller, sessione, account attivo/selezionato e generazione coincidano prima di aggiornare messaggi, form, pulsanti o avviare altre query.
2. Separare l'esito server della mutazione dall'aggiornamento della vista: se l'operazione termina dopo il cambio account, non aggiornare la UI corrente; mostrare l'esito solo dopo una nuova verifica dell'account originario.
3. Invalidare le callback in volo quando `resetAccounts`, `hideShiftView` o `destroy` vengono eseguiti; mantenere comunque l'autorizzazione server-side e l'idempotenza/concorrenza della callable.
4. Aggiungere test sintetici con promise controllabili: approvazione/rifiuto/invio completati dopo cambio account, logout, revoca membership e destroy; verificare che nessuna callback tardiva tocchi la vista successiva e che una mutazione autorizzata già accettata abbia un esito tracciabile senza contaminare la UI.

**Esito:** le query di lettura hanno guard di generazione/account, ma gli handler di mutazione della UI non applicano un controllo post-await equivalente. Gate P1 BLOCCATO fino a guard uniformi e test di concorrenza. Nessuna modifica runtime o test eseguito.


## Audit supplementare — concorrenza approvazione/rifiuto proposte e revisioni turno

Verifica statica di `employee-shift-callable-handlers.js`, `employee-shift-service.js`, adapter Firestore delle proposte e test presenti. Non sono state invocate callable né eseguite transazioni su un emulatore in questa sessione.

### Garanzie osservate nel codice

- L'approvazione e il rifiuto rileggono proposta e documento decisione nella stessa transazione Firestore. Entrambe richiedono stato `pending`, identità del dipendente/proponente coerente e assenza della decisione già registrata; la transazione crea un record decisione univoco e aggiorna lo stato della proposta.
- L'approvazione controlla nuovamente per ogni turno target lo stato attivo, la proprietà, la revisione attesa e il placement storico canonico. Una revisione superata o un turno non più attivo interrompono l'intera transazione.
- L'approvazione registra snapshot di revisione e audit nella stessa transazione delle modifiche; create/update/delete della proposta non vengono applicati come scritture separate.
- Per le date interessate, l'approvazione legge e incrementa documenti lock per dipendente/data nella stessa transazione delle modifiche. Prima di scrivere confronta gli intervalli finali con i turni attivi non coinvolti, rifiutando collisioni e risultati duplicati.
- Gli ID dei turni creati sono generati prima dell'esecuzione transazionale e restano stabili durante i retry interni di Firestore. La proposta è protetta da un documento decisione univoco; una seconda decisione non dovrebbe essere applicata dopo il commit della prima.
- Il percorso callable diretto create/update/delete dei turni è esplicitamente disabilitato; il flusso previsto per il dipendente è proposta e approvazione.

### Limite della prova disponibile

- I test unitari presenti coprono validazione delle proposte, revisioni attese, duplicati e collisioni tramite helper isolati. Il test Emulator `employee-shift.emulator.test.js` copre create/update/delete del servizio e rifiuto di una revisione obsoleta, ma non esercita il flusso transazionale completo di approvazione/rifiuto delle proposte.
- Non ho trovato nel sottoinsieme di test esaminato una prova concorrente che lanci approvazione contro approvazione, approvazione contro rifiuto, oppure due approvazioni distinte sullo stesso dipendente/data. La correttezza descritta sopra deriva quindi dall'ispezione del codice transazionale, non da una dimostrazione dinamica in questa sessione.
- Non è emerso un bypass evidente della revisione o della decisione univoca nel percorso esaminato. L'assenza di un test concorrente non è prova di un bug runtime, ma lascia una lacuna di verifica su un'operazione che modifica il calendario.

### Gate P1 — prova concorrente richiesta

1. Aggiungere test con Firebase Emulator e richieste concorrenti reali al callable: approve/approve sulla stessa proposta, approve/reject sulla stessa proposta e due proposte diverse che toccano lo stesso turno.
2. Aggiungere due approvazioni concorrenti per lo stesso dipendente/data: intervalli identici devono lasciare una sola modifica attiva; intervalli distinti devono essere serializzati senza perdere aggiornamenti o audit.
3. Simulare una modifica/revoca del placement tra creazione e approvazione e una revisione del turno già incrementata: l'intera proposta deve fallire senza scritture parziali.
4. Verificare dopo ogni gara lo stato della proposta, decisione univoca, revisioni turno, snapshot storico, lock e audit; ripetere i test per intercettare flakiness.
5. Mantenere il controllo deny-by-default e non esporre operazioni dirette di scrittura turno per aggirare il workflow.

**Esito:** le transazioni implementano controlli coerenti di stato, revisione, decisione e lock per data; nessun difetto di concorrenza è dimostrato dalla lettura statica. Gate P1 di verifica dinamica concorrenziale BLOCCATO finché i test Emulator end-to-end non coprono i casi sopra. Nessun test eseguito in questa sessione.


### Rettifica copertura concorrenza — test di integrazione già presente

Una verifica più ampia di `functions/test/employee-shift.auth-emulator.integration.test.js` mostra che la suite include già un test Auth + Functions + Firestore Emulator per due proposte distinte di creazione dello stesso intervallo sulla stessa data, approvate in parallelo. Le asserzioni richiedono esattamente un'approvazione riuscita, una risposta `FAILED_PRECONDITION`, un solo turno attivo e lock con revisione 1. Lo stesso test verifica che cancellazione e successiva ricreazione mantengano il lock e portino la revisione rispettivamente a 2 e 3.

La suite `employee-shift-list-range.emulator.test.js` esercita inoltre una proposta composta con revisione obsoleta e controlla che la creazione inclusa nella stessa proposta non venga applicata parzialmente.

Questa evidenza corregge il limite descritto sopra: **la concorrenza tra approvazioni di proposte distinte sulla stessa data è già coperta da un test di integrazione scritto**. Non ho eseguito il test in questa sessione e non ne dichiaro il superamento.

Restano da aggiungere o confermare esplicitamente:
- approvazione e rifiuto simultanei della stessa proposta;
- due proposte concorrenti che aggiornano/eliminano lo stesso turno con la medesima revisione attesa;
- verifica completa di decisione, snapshot storico e audit per ciascun esito concorrente, inclusi i casi di fallimento.

**Esito aggiornato:** copertura testuale presente per la gara su stessa data e per il lock persistente; copertura non dimostrata per le gare decisionali e sullo stesso turno. Gate P1 ridotto a questi casi residui e all'esecuzione CI/Emulator verificabile.


## Audit supplementare — consultabilità dello storico revisioni turni Core

Verifica statica di `employee-shift-callable-handlers.js`, `functions/src/index.js`, `firestore.rules`, `dsm-canonical-account-bootstrap.js` e `dsm-canonical-account-bridge.js`.

### Evidenze

- L'approvazione di una proposta di aggiornamento o cancellazione crea uno snapshot in `employeeShiftRevisions/{shiftId}_{revision}`, con i campi del DTO turno, stato, revisione, timestamp e riferimento alla proposta che lo ha superato.
- La callable `listOwnEmployeeShifts` restituisce soltanto i turni attivi correnti; `listOwnEmployeeShiftProposals` restituisce le proposte e il loro snapshot `before`, non la sequenza completa delle revisioni già applicate.
- Nell'entrypoint `functions/src/index.js` non risulta esportata una callable di lettura dello storico revisioni. Il bootstrap UI collega solo le callable per turni correnti, proposte e profilo; il bridge UI non riceve un adapter per leggere `employeeShiftRevisions`.
- Le Firestore Rules terminano con una regola catch-all che nega lettura e scrittura. Il client non può quindi consultare direttamente la collection delle revisioni; le scritture Admin SDK del backend non implicano un accesso client.

### Impatto e limite

Le revisioni precedenti sono conservate lato server e sono utilizzate come prova storica interna, ma il flusso Core del dipendente non offre una vista o un endpoint per ricostruire il calendario storico completo. Non è una perdita di dati né un bypass autorizzativo: è una lacuna di consultabilità e parità funzionale rispetto a un eventuale storico turni atteso.

### Gate P1 — accesso controllato allo storico

1. Definire se il dipendente deve poter consultare le proprie revisioni e per quale intervallo/retention.
2. Se confermato, aggiungere una callable read-only che derivi UID ed Employee dal principal canonico, limiti query e DTO, e verifichi ownership per ogni revisione.
3. Esporre la callable nella UI Core con gestione di account/generation e senza letture dirette Firestore.
4. Testare con Emulator: dipendente proprietario, altro dipendente, membership revocata, revisioni malformate, limiti pagina e assenza di campi payroll/privati.

**Esito:** snapshot storici scritti atomicamente ma non consultabili dal percorso UI Core esaminato. Gate P1 di parità/consultabilità BLOCCATO in attesa di decisione di prodotto e, se richiesto, endpoint/UI e test. Nessun runtime modificato; nessun test eseguito in questa sessione.


## Audit supplementare — identità, atomicità e collisioni delle revisioni turno

Verifica statica di `employee-shift-callable-handlers.js`, `employee-shift-service.js`, `functions/src/index.js` e test Emulator collegati.

### Evidenze positive nel flusso callable attualmente esportato

- Per update/delete, l'identità dello snapshot è deterministica: `{shiftId}_{current.revision}`. Lo snapshot viene creato con `tx.create`, non sovrascritto; se il documento esiste già, la transazione fallisce.
- Prima della scrittura, la transazione rilegge il turno e richiede stato `active`, Employee/account coerenti e `current.revision === expectedRevision`. Due proposte concorrenti sullo stesso turno/revisione non possono entrambe applicare quella revisione: la transazione perdente deve rileggere lo stato aggiornato e fallire il controllo di revisione.
- Snapshot, incremento revisione del turno, audit evento, stato della proposta e decision document sono scritti nella stessa transazione Firestore. Un errore di conflitto o una collisione su uno dei documenti impedisce il commit parziale.
- L'identificatore audit è deterministico per proposta e indice della modifica; viene controllato prima delle scritture e creato con `tx.create`. Anche il decision document è unico per proposta.
- Il test Emulator `employee-shift-list-range.emulator.test.js` verifica il contenuto allowlist dello snapshot, il passaggio da revisione 2 a 3, l'evento audit e il decision document per un'approvazione composta; il test Auth + Functions + Firestore copre due approvazioni concorrenti su turni nuovi nella stessa data e la persistenza del lock.

### Limiti e copertura mancante

- Non è stato individuato un test d'integrazione che esegua due approvazioni concorrenti di proposte diverse sullo stesso shift con la stessa `expectedRevision`, né un test parallelo update-vs-delete sul medesimo shift.
- Non è stato individuato un test che controlli esplicitamente l'assenza di snapshot, audit e decision parziali dopo un conflitto concorrente. L'atomicità discende dal perimetro della transazione e dai controlli statici, ma va confermata con test Emulator fault/concurrency.
- Lo snapshot iniziale della revisione 1 non viene creato alla creazione del turno: viene materializzato quando la prima modifica o cancellazione supera la revisione 1. È sufficiente a ricostruire il valore precedente dopo la prima modifica, ma non costituisce un archivio append-only di ogni evento di creazione.
- Il modulo separato `employee-shift-service.js` e il suo test Emulator mostrano un vecchio percorso di mutazione revisionato con audit ma senza snapshot `employeeShiftRevisions`; nell'entrypoint corrente le callable create/update/delete delegano invece a handler che rifiutano esplicitamente le mutazioni dirette. Non considerare il test isolato del service prova del percorso callable attivo; va chiarito se il modulo è legacy/dead code o mantenuto per un uso futuro.
- Non è stata verificata una policy operativa di retention, esportazione o cancellazione degli snapshot storici.

### Gate P1

Aggiungere test Auth/Functions/Firestore Emulator per due proposte concorrenti sullo stesso turno/revisione (update/update e update/delete), e asserire che esista un solo esito applicato, una sola revisione successiva, un solo snapshot della revisione precedente, un audit coerente e una decisione per la proposta vincente, senza scritture parziali per la perdente. Chiarire inoltre il destino del service legacy e definire retention/accesso allo storico.

**Esito:** il disegno transazionale del percorso callable appare coerente e fail-closed per collisioni di revisione; la copertura di concorrenza sullo stesso turno e l'atomicità negativa non sono dimostrate da test Emulator dedicati. Nessun runtime modificato; test non eseguiti in questa sessione.


## Audit supplementare — completezza dell'elenco proposte personali

Verifica statica di `employee-shift-callable-handlers.js`, `dsm-canonical-account-bridge.js` e bootstrap callable.

### Evidenze

- La callable `listOwnProposals` filtra per Employee e applica `.limit(50)` senza `orderBy`, senza cursore e senza parametro di paginazione. Solo dopo aver ricevuto il sottoinsieme, ordina in memoria per `createdAt` decrescente.
- Di conseguenza, l'ordinamento non garantisce di selezionare le 50 proposte più recenti; oltre 50 documenti, una parte dello storico non è raggiungibile da questa API e il sottoinsieme restituito dipende dall'ordinamento Firestore della query non esplicitato.
- Il client Core chiama la callable una sola volta, rifiuta risposte con più di 50 elementi e visualizza esclusivamente gli elementi ricevuti. Non sono presenti controlli “carica altro” o richieste con cursore.
- La query comprende stati pending, rejected, approved e superseded; quindi il limite può nascondere sia proposte in attesa sia decisioni passate, non soltanto elementi archivistici.
- Non è stato individuato un test che crei più di 50 proposte e verifichi ordine, copertura e paginazione.

### Gate P1 — completezza e ordinamento

Definire l'ordine stabile server-side (ad esempio `createdAt` decrescente con tie-breaker document ID), introdurre cursore e limite esplicito, integrare il caricamento progressivo nel client e testare dataset oltre 50 elementi con timestamp uguali, stati misti e confini pagina. Se il prodotto intende mostrare soltanto le proposte recenti, rendere esplicita la finestra temporale e offrire un accesso separato allo storico completo.

**Esito:** l'elenco personale è autorizzato per Employee ma non garantisce completezza né ordinamento globale oltre 50 record. Lacuna funzionale P1; nessun runtime modificato; test non eseguiti in questa sessione.


### Precisazione audit — rischio di occultamento delle proposte pendenti

L'ispezione del client conferma che `loadOwnProposals` carica una sola pagina (attualmente l'unica risposta della callable), quindi non può recuperare record oltre il limite server. La UI presenta le proposte ricevute e offre Approva/Rifiuta soltanto quando `status === pending` e `canDecide === true`; non esiste un percorso alternativo per individuare una proposta pending esclusa dalla query limitata.

La query server non ordina né filtra per stato prima del limite. Pertanto, oltre 50 proposte complessive, non è garantito che tutte le pending siano incluse: una proposta in attesa può restare non visibile e non decidibile dall'interfaccia, pur restando protetta lato server e persistita. La UI non separa inoltre le sezioni “in attesa” e “storico”: visualizza un elenco misto degli stati restituiti.

**Priorità P1 confermata:** oltre a cursore e ordinamento stabile, valutare endpoint/pagine distinti per pending e storico, con pending prioritarie e test Emulator con più di 50 proposte miste. Non sono stati eseguiti test in questa sessione.


## Audit supplementare — ciclo di vita dello stato superseded delle proposte

Verifica statica estesa dei moduli callable turni, adapter Firestore delle proposte email, orchestrazione ingestion email e relativi test presenti nel branch.

### Evidenze

- Il flusso personale crea proposte in stato `pending`; le callable decisionali portano lo stato a `approved` oppure `rejected` dopo aver verificato che sia ancora `pending`.
- L'adapter di ingestione email crea proposte in stato `pending` e, in caso di idempotenza, restituisce lo stato già persistito senza modificarlo.
- Il valore `superseded` è ammesso nelle whitelist di lettura/validazione (lista proposte e risposta dell'adapter idempotente), ma nei moduli attivi esaminati non è stata individuata una transizione che lo assegni. Non sono emersi test che esercitino una transizione a tale stato.
- Di conseguenza, non è dimostrato che una nuova email o una nuova proposta sostituisca/chiuda automaticamente una proposta precedente riferita allo stesso turno. Le proposte concorrenti restano soggette alla decisione e ai controlli di revisione al momento dell'approvazione; una proposta obsoleta può essere rifiutata in approvazione per conflitto, ma non risulta automaticamente marcata come `superseded`.

### Gate P1 — semantica sostituzione

Definire se `superseded` sia uno stato realmente previsto o soltanto compatibilità per dati preesistenti. Se previsto, implementare una transizione atomica e deterministica che colleghi proposta sostitutiva e sostituita, preservi decisione/audit e impedisca di chiudere una proposta già decisa; aggiungere test Emulator su email duplicate, nuove revisioni, proposte concorrenti e approvazione/rifiuto simultanei. Se non previsto, rimuovere o documentare le whitelist e chiarire in UI la gestione delle proposte obsolete che falliscono la revisione.

**Esito:** il ciclo pending/approved/rejected è esplicito; la semantica operativa di `superseded` non è implementata/dimostrata nei moduli attivi esaminati. Rilievo P1 di coerenza funzionale; nessun runtime modificato; test non eseguiti in questa sessione.


## Audit supplementare — deduplicazione tra proposte manuali ed email

### Evidenze

- L'ingestione email applica idempotenza durevole per coppia job/employee: il medesimo job ripetuto restituisce la proposta già creata. La chiave deriva da `ingestionJobId + employeeId`.
- Un job email distinto usa una chiave diversa. Il calcolo del diff confronta il PDF con i turni esistenti caricati, non con le proposte `pending` già aperte. Se una prima proposta è ancora in attesa, il turno live non è stato modificato: un secondo messaggio/job con lo stesso contenuto può quindi generare una seconda proposta pendente equivalente.
- La callable di proposta manuale crea un nuovo documento con ID casuale e verifica i turni/revisioni interessati, ma non controlla l'esistenza di proposte pendenti equivalenti. Lo stesso contenuto può pertanto essere proposto anche manualmente mentre esiste già una proposta email o manuale in attesa.
- Le protezioni in approvazione limitano l'effetto sui turni: una seconda creazione sovrapposta incontra il controllo di collisione; una seconda modifica sullo stesso turno incontra il controllo della revisione attesa. Non emerge quindi un'applicazione silenziosa doppia, ma possono accumularsi richieste duplicate che poi falliscono o richiedono decisioni manuali.

### Rilievo P2 — duplicati pendenti cross-source

Manca una riconciliazione atomica tra proposte pendenti per dipendente e intervallo/turno, indipendente dalla sorgente. Valutare una fingerprint canonica dei cambiamenti e una transazione che riutilizzi/colleghi una proposta equivalente oppure segnali il conflitto senza creare un'altra richiesta. La deduplicazione deve distinguere aggiornamenti realmente diversi e preservare provenienza, audit e decisioni già prese. Aggiungere test Emulator: stessa email con job distinto, email più inserimento manuale, due modifiche concorrenti sullo stesso shift e richieste parzialmente sovrapposte.

**Esito:** l'idempotenza del singolo job è presente; la deduplicazione tra job e tra sorgenti non è dimostrata. Impatto principalmente di usabilità e carico decisionale; i controlli transazionali in approvazione restano la barriera contro l'applicazione incoerente. Nessun runtime modificato; test non eseguiti in questa sessione.


## Audit supplementare — atomicità delle proposte multi-operazione

### Esito implementativo

La callable di approvazione prepara tutte le operazioni della proposta (create/update/delete), verifica revisioni, ownership, placement, collisioni, lock per data, snapshot e audit prima delle scritture. Le mutazioni turno, snapshot di revisione, eventi audit, aggiornamento della proposta e documento decisione vengono poi scritti nella stessa transazione Firestore. Un errore di validazione o conflitto interrompe la transazione; non è emerso un percorso di commit parziale nel codice esaminato.

Il test Emulator `employee-shift-list-range.emulator.test.js` copre una singola proposta mista con create + update + delete approvata e verifica turni, revisione, snapshot, audit e decisione. L'integrazione Auth/Functions copre inoltre collisioni tra approvazioni concorrenti sulla stessa data.

### Gap di copertura P2

Non è stato individuato un test Emulator che invii una proposta multi-operazione nella quale una singola operazione diventi non valida dopo la creazione della proposta (ad esempio revisione superata o shift eliminato), quindi verifichi esplicitamente che nessuna delle altre operazioni venga applicata e che non siano creati snapshot, audit o decisione. Aggiungere casi separati per conflitto su update/delete e collisione su create, controllando lo stato completo di tutti i documenti coinvolti.

**Esito:** nessun difetto di atomicità dimostrato; struttura transazionale coerente. Resta un gap di test negativo P2. Nessun runtime modificato; test non eseguiti in questa sessione.


## Audit supplementare — sovrapposizione temporale dei turni

### Rilievo P1 da verificare con test Emulator

Nel controllo server `assertNoActiveShiftCollisions`, l'identità usata per confrontare i turni è composta da data, postazione, ora di inizio e ora di fine. Il controllo rileva quindi duplicati con gli stessi valori, ma non calcola l'intersezione temporale tra intervalli distinti. Ad esempio, due turni dello stesso dipendente nella stessa data, 08:00–16:00 e 12:00–20:00, su postazioni diverse, producono identità differenti e non risultano in conflitto in questo controllo.

La medesima verifica viene usata nell'approvazione delle proposte; il lock per data serializza le approvazioni concorrenti, ma non sostituisce un controllo di sovrapposizione degli intervalli. I test esaminati coprono duplicati esatti/concorrenza sulla stessa fascia, non il caso di intervalli parzialmente sovrapposti.

**Impatto potenziale:** calendario con turni simultanei assegnati allo stesso dipendente. La gravità dipende dalla regola operativa: se non è ammesso lavorare su due turni contemporaneamente, è un difetto funzionale P1 da correggere lato server, non soltanto nell'interfaccia.

**Verifica richiesta:** aggiungere test Emulator per intervalli parziali, contenimento, identici orari su postazioni diverse e turni notturni che attraversano la mezzanotte; controllare sia proposte singole sia proposte composte e approvazioni concorrenti. Definire esplicitamente se il confine adiacente (es. 08:00–12:00 e 12:00–16:00) è consentito. Il controllo dovrà considerare soltanto turni attivi finali, escludendo gli shift aggiornati/eliminati dalla loro vecchia posizione.

**Esito:** lacuna nel controllo di intervallo osservata nel codice; test di conferma non eseguiti. Nessun runtime modificato in questo audit.


### Rettifica audit atomicità multi-operazione

Una verifica più approfondita del test `employee-shift-list-range.emulator.test.js` ha individuato già un caso negativo multi-operazione: la proposta contiene una create e un update; dopo l'invio, la revisione del turno da aggiornare viene resa obsoleta. L'approvazione deve fallire e il test verifica che la create non sia stata applicata. Pertanto il gap precedentemente descritto come assenza di test per revisione superata era sovrastimato e va considerato coperto per questo scenario.

Resta utile estendere la matrice negativa a delete obsoleta/mancante, collisione su una sola create in una proposta mista e verifica esplicita dell'assenza di snapshot, audit, decisione e incremento dei lock dopo il rollback. La conclusione sull'atomicità transazionale resta invariata; il rilievo P2 riguarda soltanto l'estensione della copertura, non l'assenza totale del test negativo.
