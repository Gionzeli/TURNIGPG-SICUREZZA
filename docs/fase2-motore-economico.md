# Fase 2 — catalogo versionato delle regole economiche

## Stato
Fondazione tecnica isolata preparata sul branch `phase2/payroll-rule-catalog`.
Non collegata alla PWA, non modifica lettori PDF/OCR, Service Worker, cache, calendario o persistenza legacy.

## Regola concreta registrata
- Buono pasto GPG: € 5,29 per data di effettivo servizio su postazione.
- Include servizio effettivo svolto in giorno di riposo settimanale o compensativo.
- Massimo un buono per data, anche con più segmenti/postazioni.
- Escluso per Servizi di sicurezza e Portierato.
- Evidenza: istruzione esplicita dell'utente e cedolino Securpol settembre 2026 (13 x € 5,29 = € 68,77).
- Stato epistemico: `user_confirmed`; non equivale a verifica legale di un accordo collettivo o aziendale.

## Regole non ancora attivabili
Le maggiorazioni di straordinario sono marcate `pending_verification`, senza importo applicabile. La stessa impostazione va mantenuta per domenicale, festivo, notturno, riposi lavorati, banca ore, contributi e imposte finché non sono registrati:
1. fonte contrattuale/legale identificabile;
2. articolo/clausola;
3. data di decorrenza e fine;
4. settore/sezione e livello applicabile;
5. territorio, se pertinente;
6. eventuale accordo aziendale;
7. test con un cedolino reale anonimizzato.

## Architettura
`src/core/payroll/rule-catalog.mjs` contiene funzioni pure per validazione e selezione delle regole per sezione e data. Le regole pending non vengono restituite come applicabili. Il modulo non legge né scrive dati personali e non ha dipendenze esterne.

## Test
`tests/payroll-rule-catalog.test.mjs` usa il test runner nativo Node. Copre:
- deduplicazione delle date del buono pasto;
- esclusione sicurezza e portierato;
- mancata applicazione di maggiorazioni non verificate;
- validazione del catalogo;
- rifiuto di date impossibili.

## Passi successivi
1. Aggiungere i dati di retribuzione base/scatti/indennità con decorrenze e livello.
2. Modellare le voci del cedolino come importi distinti (competenza, imponibile, trattenuta, netto) senza duplicazioni.
3. Creare un motore di confronto turni/cedolino che produca differenze spiegate, non correzioni automatiche.
4. Integrare solo dopo test e approvazione, mantenendo intatti i lettori protetti.


## Componenti retributive versionate
Il modulo `src/core/payroll/salary-reference.mjs` gestisce componenti mensili (paga base, scatti, altre indennità fisse e personali) con CCNL, sezione, livello, decorrenza, fonte e stato di verifica.
- Gli importi sono memorizzati in centesimi interi per evitare errori di arrotondamento.
- Le versioni vengono selezionate per data di competenza; tra versioni sovrapposte prevale la decorrenza più recente.
- Una voce `pending_verification` non entra nel totale.
- Una voce letta da un cedolino può sostenere una stima personale, ma non viene presentata come minimo contrattuale.
- Solo una paga base con fonte contrattuale verificata può essere indicata come minimo contrattuale.
- Non sono stati inseriti nel repository gli importi personali del cedolino di esempio.

Il modello resta separato dai parametri legacy: non modifica i calcoli economici già presenti nell'app e non cambia i parametri già salvati dagli utenti.


## Registro voci e riconciliazione del cedolino
Il modulo `src/core/payroll/payroll-ledger.mjs` normalizza le colonne già riconosciute dal lettore (competenze, trattenute, imponibili, detrazioni, arrotondamenti e benefici) e confronta i totali ufficiali del cedolino.
- Il controllo del netto usa: competenze lorde − trattenute + arrotondamento.
- Le basi imponibili e le detrazioni fiscali restano informative: non vengono aggiunte ai totali.
- I buoni pasto restano separati dal lordo, per evitare duplicazioni.
- Le righe di dettaglio vengono sommate solo quando è esplicitamente dichiarato che non contengono righe di totale.
- Le righe potenzialmente duplicate vengono segnalate, mai cancellate o sommate alla cieca.
- Le differenze sono mostrate come anomalie da verificare; il motore non modifica il netto o le voci importate.

Collegamento all'anteprima già presente in `index.html`: durante `aiImport()` viene richiamato `payroll-ledger-adapter.mjs` e mostrato un rapporto di controllo con competenze, trattenute, netto, coerenza aritmetica, totali mancanti, possibili duplicati e avvisi. Il rapporto è in sola lettura e non modifica i dati originali. L'importazione conserva separatamente le voci economiche riconosciute e lo statino presenze. La persistenza strutturata del registro resta intenzionalmente non attivata.


## Regole fiscali 2026 verificate
Il modulo `src/core/payroll/tax-rules-2026.mjs` contiene funzioni annuali pure e regole con condizioni esplicite:
- IRPEF lorda: 23% fino a € 28.000, 33% da € 28.000 a € 50.000, 43% oltre € 50.000.
- Addizionale regionale Puglia 2026: 1,33% / 2,13% / 3,23% / 3,33% per scaglioni progressivi fino a € 15.000 / € 28.000 / € 50.000 / oltre.
- Imposta sostitutiva 15% 2026: soltanto per emolumenti qualificati di lavoro notturno, festivo, riposo settimanale e lavoro a turni, entro € 1.500 annui, dipendente del settore privato, reddito da lavoro dipendente 2025 non oltre € 40.000, salvo rinuncia scritta; esclusi gli importi che sostituiscono retribuzione ordinaria. La contribuzione previdenziale ordinaria resta distinta.
- Imposta sostitutiva 5% 2026 sugli incrementi retributivi derivanti da rinnovi sottoscritti dal 01/01/2024 al 31/12/2026, solo settore privato, reddito da lavoro dipendente 2025 non oltre € 33.000, salvo rinuncia scritta.

**Limiti:** le funzioni calcolano l'IRPEF annuale lorda e le addizionali annuali; non simulano da sole le ritenute mensili, le detrazioni individuali, il conguaglio o i contributi INPS. Le condizioni dei due regimi sostitutivi devono essere fornite e provate: non si applicano automaticamente a ogni voce chiamata “notturno” o “straordinario”.

Fonti normative: Legge 30 dicembre 2025, n. 199, art. 1, commi 3, 7, 10 e 11 (Normattiva); dossier Camera dei deputati sulle aliquote IRPEF; pagina ufficiale Tributi Regione Puglia per le aliquote 2026.

## Addizionale comunale 2026 — non attivata
Al controllo del 14/12/2026, il portale MEF non espone ancora una delibera 2026 per Sannicandro di Bari. La regola resta `pending_verification`: non si riutilizza automaticamente l'aliquota 2025 prima della scadenza del 20 dicembre e della verifica del dato ufficiale.

## Separazione 2026 / 2027
Il dossier della Camera segnala che il nuovo Testo unico delle imposte sui redditi (D.Lgs. 117/2026) si applica dal 1° gennaio 2027. Questo modulo è limitato al 2026: le regole 2027 richiederanno un nuovo ruleset e nuova verifica, non un semplice cambio dell'anno.


## Buono pasto: prestazione effettiva
Aggiunte funzioni pure per derivare le date dal registro turni. Richiedono sezione GPG, data valida, tipologia effettiva (turno o turno_riposo), ore positive e postazione valorizzata; deduplicano per data. permesso_lavorato, ferie, riposi non lavorati e compensativi senza prestazione non danno diritto automatico. Un riposo settimanale/compensativo lavorato va registrato come prestazione effettiva: resta eleggibile e conta una sola volta nella giornata.


## Classificazione riposi nel ciclo GPG 6+1+1
Il modulo `gpg-rest-cycle.mjs` aggiunge una classificazione prudente dei soli riposi esplicitamente presenti nei turni:
- `riposo_compensativo` esplicito nel PDF → `compensatory_rest`;
- `riposo` dopo un turno del giorno precedente che attraversa la mezzanotte → `smonto`;
- `riposo` esplicito dopo un turno diurno o senza evidenza di notte → `weekly_rest`.
Non crea giornate mancanti e non deduce il compensativo dalla sola posizione nel calendario: per riconoscere tutto il ciclo 6+1+1 servono sequenza completa e causali attendibili. La classificazione è collegata al percorso effettivo `shift-document-reader.js`: dopo `parseShiftCandidates` i record vengono decorati con `rest_role` e `cycle_basis`, senza cambiare data, orari, postazione o causale originale. I metadati vengono mantenuti nei turni importati e corretti. Non crea giornate mancanti e non deduce il compensativo dalla sola posizione nel calendario.


## Segmentazione delle fasce orarie e motore maggiorazioni (struttura tecnica)
Il modulo `shift-premium-engine.mjs`:
- divide i turni che attraversano la mezzanotte in segmenti per data di calendario, mantenendo la data iniziale come data di servizio;
- classifica le fasce notturne con finestra configurabile (default tecnico 22:00–06:00);
- identifica domeniche e festività sulla data di calendario di ciascun segmento;
- consente di calcolare una maggiorazione soltanto quando la percentuale arriva da una regola `source_verified` con importo e unità percentuale;
- lascia le categorie senza regola verificata in stato `pending_verification`, senza stimare importi.
Le categorie (notturno, domenicale, festivo, straordinario) possono sovrapporsi: il motore conserva i minuti separati e non decide da solo se le maggiorazioni siano cumulabili. I minuti di straordinario devono essere forniti da un calcolo separato basato sul monte ore e sulle soglie contrattuali applicabili: non vengono dedotti da un singolo turno.

**Limite importante:** 22:00–06:00 è una finestra tecnica predefinita, configurabile, non una dichiarazione che quella sia sempre la fascia contrattuale applicabile. Percentuali e condizioni restano da verificare su CCNL HV17 vigente e accordo aziendale.


## Catalogo delle maggiorazioni HV17: categorie e condizioni prima del calcolo
Il catalogo ora espone separatamente, per GPG, Servizi di sicurezza e Portierato, le categorie straordinario, notturno, domenicale, festivo, sesto giorno e riposo lavorato. Sono tutte `pending_verification`: nessuna percentuale entra nei conteggi finché non è verificata la condizione concreta.

### Precisazioni emerse dal controllo del testo HV17
- Art. 75: nel ciclo continuo ordinario, domeniche e fascia notturna non generano automaticamente una maggiorazione generica; il testo richiama una disciplina specifica (art. 108). Non si può quindi applicare in automatico una percentuale standard a ogni turno notturno o domenicale.
- Art. 77: descrive un sistema con sei giornate di lavoro seguite da riposo settimanale e giorno di permesso, con orario giornaliero contrattuale di 7 ore e 15 minuti. Il testo prevede anche una specifica eccezione organizzativa per lo spostamento del riposo all'ottavo giorno, con condizioni.
- Art. 79: lo straordinario dipende dal superamento dei limiti degli artt. 76/77, secondo il sistema applicato, e richiede autorizzazione aziendale. Non basta che un turno sia lungo o cada di domenica.
- Il motore conserva la classificazione cronologica dei minuti (notte/domenica/festivo), ma la classificazione temporale non equivale da sola a diritto a una maggiorazione. Il divisore orario, le percentuali e le regole di cumulo devono essere agganciati alla corretta versione del testo e all'accordo aziendale.

Riferimenti di consultazione:
- [Scheda CCNL HV17 e dati CNEL](https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza)
- [Art. 75 – Ciclo continuo](https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-75)
- [Art. 77 – Sistema 6+1+1](https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-77-2)
- [Art. 79 – Straordinario](https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-79)
- [Art. 10 – Orario e divisore](https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-10-2)

Queste pagine dichiarano di riprendere il testo e l'archivio CNEL, ma non sostituiscono il testo coordinato ufficiale né l'accordo aziendale applicato al singolo rapporto. Le regole economiche restano disattivate finché tale verifica non è conclusa.


## Analisi preliminare straordinario per sistema HV17 6+1+1
Il modulo `hv17-6-1-1-overtime.mjs` calcola, solo se il sistema `6+1+1` è esplicitamente selezionato, i minuti giornalieri che superano il limite ordinario giornaliero indicato dall'art. 77 (7 ore e 15 minuti). Aggrega più segmenti sulla stessa data di servizio e mantiene i turni notturni sulla data di inizio servizio.
Il risultato è denominato **candidato di straordinario**, non importo dovuto: l'art. 79 richiede di verificare i limiti del sistema applicato e l'autorizzazione aziendale. Il modulo non decide il trattamento banca ore, recuperi, flessibilità, accordi aziendali o il conteggio annuale medio.
La funzione non viene attivata automaticamente per altri sistemi (5+1, ciclo continuo, orario multiperiodale o part-time). Prima del calcolo economico va confermato il sistema effettivamente applicato al rapporto e verificata la versione coordinata del contratto.
Fonti consultate: art. 71 (40 ore normali e limite massimo medio), art. 77 (6+1+1 e limite giornaliero 7h15), art. 79 (straordinario oltre i limiti del sistema e autorizzazione).


## Stato aggiornato verificato al 14/12/2026

- Il registro cedolino è richiamato nell'anteprima di `index.html` tramite l'adapter: controllo in sola lettura, senza persistenza autonoma.
- Il classificatore GPG 6+1+1 è collegato a `local-document-reader.js`; la documentazione precedente che lo descriveva come isolato è superata.
- `shift-premium-engine.mjs` e `hv17-6-1-1-overtime.mjs` sono moduli tecnici già implementati e testati. Non sono ancora richiamati da `index.html`: la loro integrazione nell'anteprima e nel confronto turni/cedolino resta da fare, senza riscrivere i calcoli.
- Il workflow GitHub Actions sul commit `3bd7c851018961f9f881f41de42da3408668defb` è riuscito: 50 test superati, 0 falliti; il commit successivo aggiorna solo questa documentazione.
- Non risultano merge su `main` né deploy della PWA pubblica.

## Lavoro ancora da completare (senza ripetere i moduli esistenti)

1. Collegare i risultati già calcolati da segmentazione fasce e candidato straordinario all'anteprima, mantenendo distinti minuti classificati e importi effettivamente dovuti.
2. Verificare parser e classificazioni su PDF reali Securpol e G4, compresi riposi lavorati, smonto e compensativi.
3. Completare il confronto turni/cedolino con evidenze e differenze spiegate, senza correzioni automatiche.
4. Verificare le fonti e le condizioni mancanti per INPS, maggiorazioni e accordi aziendali; le regole non verificate restano disattivate.
5. Completare la protezione privacy locale e il flusso Gemini con PDF redatto che conserva il layout, consenso e blocco se l'oscuramento non è verificato.
6. Solo dopo test di regressione e autorizzazione esplicita, pianificare integrazione nella PWA pubblica. Nessun merge o deploy automatico.


## Collegamento dei motori all'importazione turni — aggiornamento

Nel percorso effettivo `shift-document-reader.js` la classificazione `gpg-rest-cycle.mjs` viene ora applicata dopo l'estrazione PDF. Il lettore cedolini `local-document-reader.js` resta separato. La fase di importazione in `index.html` conserva anche `rest_role` e `cycle_basis` nei record importati e corretti, senza cambiare causale, orari o postazione originali.

L'anteprima turni richiama i moduli già esistenti `shift-premium-engine.mjs` e `hv17-6-1-1-overtime.mjs`: mostra minuti notturni, minuti domenicali e candidati giornalieri di straordinario per il sistema 6+1+1. Non calcola importi di maggiorazione e avverte che autorizzazioni, pause, recuperi e accordi vanno verificati. La segmentazione temporale non viene duplicata nell'interfaccia.

Verifica automatica GitHub Actions sul commit `4ee993101cd38ddd23c8747e9f357b9e79f29bfa`: 82 test superati, 0 falliti. Il controllo include il test del percorso lettore turni effettivo e la verifica sintattica dell'applicazione. Restano necessari i test manuali su PDF reali Securpol/G4 e la verifica che i dati importati siano coerenti con il cedolino. Nessun merge su `main` e nessun deploy pubblico.


## Integrazione anteprima turni — completata sul branch
`index.html` richiama i moduli esistenti `shift-premium-engine.mjs` e `hv17-6-1-1-overtime.mjs` durante l'anteprima turni. Mostra minuti notturni, minuti domenicali e candidati allo straordinario giornaliero; conserva inoltre `rest_role` e `cycle_basis` nei record importati/corretti. Non attribuisce importi economici alle maggiorazioni non verificate e avvisa che pause, autorizzazioni, recuperi e accordi aziendali devono essere controllati.

## Stato reale della fase 2 dopo integrazione
Completati sul branch:
- catalogo regole e componenti paga versionate;
- registro cedolino e adapter dal parser;
- controllo del registro nell'anteprima cedolino;
- regola buono pasto GPG confermata dall'utente, con esclusioni e test;
- classificazione prudente riposo/smonto/compensativo nel lettore turni effettivo;
- analisi notturno/domenicale e candidati straordinario nell'anteprima turni;
- test automatici CI: 82 superati, 0 falliti (commit funzionale `4ee993101cd38ddd23c8747e9f357b9e79f29bfa`).

## Lavoro ancora da fare — senza ripetere i collaudi già eseguiti
1. Completare il catalogo con regole retributive effettivamente verificabili per settore, livello, sistema di orario e accordi aziendali; le voci non dimostrate restano non applicabili.
2. Integrare nel motore il confronto strutturato tra statino presenze, turni e voci cedolino, riutilizzando i dati già importati/trascritti e producendo solo differenze nuove o non risolte.
3. Definire una persistenza versionata e reversibile del registro e delle evidenze, senza sovrascrivere i dati originali.
4. Eseguire un collaudo end-to-end con documenti Securpol/G4 già acquisiti, senza ricalcolare manualmente settembre né chiedere nuovamente trascrizioni.
5. Solo dopo approvazione esplicita, pianificare integrazione nella versione pubblica; nessun merge o deploy è autorizzato da questo aggiornamento.


## Confronto turni–statino presenze: primo motore prudente
Aggiunto `src/core/payroll/shift-attendance-reconciliation.mjs` con test dedicati. Il motore confronta le ore dei turni importati con la somma di ore ordinarie e straordinarie dello statino, ma soltanto per date presenti in entrambe le fonti. Ferie, permessi e riposi non lavorati non vengono conteggiati come servizio. Le date non comuni sono elencate come non confrontabili, non come errori. I turni che attraversano la mezzanotte vengono messi in revisione e non generano una falsa anomalia giornaliera, perché lo statino può attribuire le ore al giorno di calendario successivo. Il motore è puro, non modifica dati e non è ancora collegato all'interfaccia.

Test CI del confronto: workflow `49394606968` completato con successo sul commit `3388ff418ec933652751c8dcaf31acffdd5a1b7d`.


## Motore centrale consulente del lavoro — collegamento UI sul branch

Aggiunto `src/core/payroll/labour-consultant-engine.mjs`: coordina in un unico rapporto i moduli già presenti per:
- riferimento retributivo HV17 per sezione/livello/data;
- segmentazione di ore lavorate, notturne, domenicali e festive;
- straordinario candidato nel sistema 6+1+1;
- confronto turni/statino presenze;
- quadratura aritmetica del cedolino;
- buoni pasto GPG per giornate di servizio effettivo.

Il motore non crea importi contrattuali mancanti, non calcola trattenute fiscali mensili, non corregge dati e non salva autonomamente il rapporto. Le regole economiche non verificate restano escluse.

In `index.html`, nella sezione archivio cedolino, è stato aggiunto il pannello **Consulente del lavoro · analisi integrata** con comando di esecuzione. Legge i dati già presenti nell'app (turni del mese, statino, voci cedolino, mansione e livello rilevato) e mostra un rapporto unificato. Se il livello non è disponibile, spiega che serve importare un cedolino con il livello: non lo indovina.

Test dedicati in `tests/labour-consultant-engine.test.mjs`. GitHub Actions workflow `49400785518` completato con successo sul commit `76a00d03b76b89184e5365dcbb04f8428a071ae5`. Questo esito verifica la suite automatica del branch; non sostituisce il test manuale nell'app su documenti reali.

**Stato:** motore e primo collegamento all'interfaccia presenti sul branch `phase2/payroll-rule-catalog`. Nessun merge su `main`, nessun deploy pubblico. Prossimo sviluppo: dettaglio delle differenze economiche e integrazione delle regole fiscali/contributive versionate, senza applicare aliquote o maggiorazioni non verificate.


## Aggiornamento operativo — 14 dicembre 2026

### Minimi HV17 caricati nel motore
Il modulo `src/core/payroll/hv17-salary-tables.mjs` contiene le tabelle versionate per data di competenza:
- GPG: livelli Q, 1, 2, 3, 4, 5 e 6, con decorrenze 01/12/2025, 01/04/2026 e 01/12/2026.
- Servizi di sicurezza e Portierato: livelli A-E, con decorrenze 01/07/2025, 01/04/2026 e 01/12/2026.
- Scatti GPG: valore del singolo scatto triennale per livello; il conteggio effettivo (massimo sei) viene usato solo se presente esplicitamente nel profilo. Non si deduce dal solo importo già pagato.

Esempio GPG livello 4: € 1.468,88 dal 01/04/2026; € 1.528,88 dal 01/12/2026. Il valore di dicembre recepisce la tranche di aumento di € 60. I valori sono lordi mensili a tempo pieno. Le componenti sono marcate `source_verified`, con fonte e decorrenza.

Fonti:
- [FISASCAT CISL — CCNL Vigilanza Privata, livelli, scatti e istituti](https://fisascatcislromaelazio.it/contratti/vigilanza-privata)
- [Ministero del Lavoro — D.D. 50/2024 e tabelle costo del lavoro](https://www.lavoro.gov.it/temi-e-priorita-rapporti-di-lavoro-e-relazioni-industriali/focus/decreto-direttoriale-n.-50-dell8)

### Regole economiche GPG HV17 registrate con fonte
Il modulo `src/core/payroll/hv17-gpg-economic-rules.mjs` espone, con validità fino al 31/12/2026 e condizioni obbligatorie:
- straordinario feriale +30%;
- straordinario nel riposo settimanale +35%;
- straordinario festivo +40%;
- lavoro festivo +35%;
- indennità domenicale € 0,71 per ora effettiva;
- indennità notturna € 4,18 per giornata per piantonamento fisso/sala conta/centrale, oppure € 5,61 per zona stradale/trasporto e scorta valori;
- indennità rischio diurna € 0,65 per giornata per piantonamento fisso/sala conta/centrale, non cumulabile con l'indennità notturna;
- riposo settimanale lavorato: 30% se recuperato entro il settimo giorno, 40% se recuperato oltre il settimo.

Queste regole vengono mostrate nel pannello, ma il motore non attribuisce automaticamente il tipo di servizio dalla sola descrizione della postazione e non calcola una maggiorazione se mancano autorizzazione, qualificazione della giornata o data di recupero. Non si estendono automaticamente ai Servizi di sicurezza o al Portierato. Fonte di consultazione contrattuale: [FISASCAT CISL — CCNL Vigilanza Privata](https://fisascatcislromaelazio.it/contratti/vigilanza-privata).

### Confronto dovuto / pagato
Il modulo `src/core/payroll/expected-vs-paid.mjs` confronta importi contrattuali verificati con le competenze lette dal cedolino. Produce esito per voce: corrispondente, differenza, assente, importo illeggibile o righe ambigue. Le voci osservate nel cedolino non vengono riciclate come importi dovuti. Le righe pagate senza una regola verificata restano elencate separatamente.

### Collegamento al report
`labour-consultant-engine.mjs` ora carica automaticamente i minimi HV17 in base a sezione, livello e data; il pannello mostra il confronto dovuto/pagato e le regole GPG applicabili. La lettura resta in sola consultazione: nessun dato originale viene modificato e nessuna correzione viene salvata.

### Limiti ancora aperti
- Per gli scatti serve il conteggio effettivo presente nel profilo; se manca, il valore resta non confrontato.
- Le indennità notturne e di rischio dipendono dalla tipologia di servizio e dalla postazione effettiva.
- Le maggiorazioni dello straordinario richiedono ore qualificate e autorizzazioni; il candidato giornaliero non è automaticamente un importo dovuto.
- Le trattenute INPS, IRPEF e addizionali vengono confrontate con le voci lette e con i rispettivi imponibili; il motore non simula ancora una busta paga mensile completa individuale.
- Le regole economiche GPG qui registrate hanno validità fino al 31/12/2026; per il 2027 serve il rinnovo o il testo contrattuale successivo.


### Indennità GPG calcolate dai turni e confronto con cedolino
Il modulo `hv17-gpg-fixed-allowances.mjs` calcola ora:
- domenicale: € 0,71 per ogni ora segmentata nella domenica di calendario, compresa la parte domenicale dei turni notturni a cavallo della mezzanotte;
- notturno a piantonamento fisso: € 4,18 per giornata di servizio, soltanto con flag esplicito `is_piantonato`;
- rischio diurno a piantonamento fisso: € 0,65 per giornata, soltanto con flag esplicito e in assenza di fascia notturna nella stessa giornata di servizio.

I turni notturni senza conferma del piantonamento restano nell'elenco delle verifiche: non vengono classificati automaticamente in una tipologia di servizio in base al nome della postazione. Il conteggio è limitato a HV17 GPG e alle date di validità delle regole.

Il report aggrega le indennità calcolate per codice e le confronta con le competenze lette nel cedolino. Esempio coperto da test: turno 22:00–06:00 del sabato, con 6 ore nella domenica; il dovuto domenicale è € 4,26 e viene confrontato con la riga del cedolino. Le voci con corrispondenza ambigua o importo illeggibile restano da verificare.

Le maggiorazioni percentuali (straordinario, festivo e riposo lavorato) non vengono ancora trasformate in euro: occorre prima qualificare senza ambiguità le ore straordinarie, il tipo di riposo e la base oraria contrattuale applicabile. Non si applica una percentuale all'intero turno per supposizione.
