# Verifica complessiva — Consulente del lavoro (fase 2)

Data verifica: 13 dicembre 2026  
Branch: `consultant-phase2-rebased`  
Commit verificato: `fb93f10e2f8e708d86e81a8702454740dc7ab1e7`

## Esito sintetico

La fase 2 contiene un insieme consistente di moduli indipendenti e testati, ma **non è ancora un consulente del lavoro integrato e pronto all'uso**. La pagina `consulente.html` è esplicitamente separata dai lettori turni/cedolini; non esiste ancora un flusso completo che acquisisca i risultati dei lettori, verifichi il profilo contrattuale, componga tutte le voci e produca un esito unico.

## Inventario funzionale

| Area | Stato verificato nel codice | Limite da risolvere |
|---|---|---|
| Regole HV17 | Tabelle distinte per vigilanza privata e servizi di sicurezza/fiduciari; decorrenza esplicita | Snapshot disponibile solo dal 01/12/2026 al 31/12/2026; servono versioni storiche e successive, con fonti documentate |
| Profilo e paga fissa | Minimo, scatti, EDR condizionato e confronto con valori letti | Non comprende superminimi, assorbimenti, arretrati e tutte le condizioni individuali |
| Maggiorazioni | Candidati separati e motore di prezzo per quantità/base esplicite | Cumuli non automatizzati; varie fattispecie richiedono classificazione o revisione manuale |
| Turni e cedolino | Confronto quantitativo per ore, con categorie sovrapposte non sommate | Mappatura delle voci cedolino non completamente automatica; confronto monetario non eseguito dal modulo |
| Assenze | Modulo dedicato di riconciliazione | Va completato il collegamento con tutte le causali e le regole applicabili al profilo |
| Fisco e contributi | Funzioni per IRPEF, addizionali, contributi e alcuni trattamenti 2026 | Non costituisce ancora un cedolino fiscale completo: aliquote e condizioni individuali richiedono fonti e dati verificati |
| Gemini | Q&A testuale con Google Search grounding e limiti dichiarati | Chiave API inserita nel browser; non è un backend protetto. Nessun PDF, OCR o dato del lettore viene integrato |
| Privacy documenti | La pagina vieta di inviare PDF, immagini e dati identificativi | Oscuramento locale verificato e flusso documentale protetto non implementati |
| Integrazione PWA | Pagina autonoma `consulente.html` | Nessun collegamento operativo ai lettori o salvataggio dei risultati; scelta intenzionale per non alterare la PWA |

## Correzione tecnica verificata

La funzione `splitHv17ShiftByCivilDateAndNight` respingeva date valide per una regex di validazione errata. La regex è stata corretta nel commit indicato. I test automatici successivi sullo stesso commit risultano entrambi **success**:
- HV17 payroll engine tests
- Gemini labor consultant tests

La suite HV17 riporta 255 test totali, 255 superati, 0 falliti nel log del run successivo alla correzione.

## Prossimo lavoro necessario (ordine vincolante)

1. **Consolidare il motore**: un solo orchestratore che riceva dati già letti, applichi regole versionate, colleghi quantità/importi e restituisca voci verificate, discrepanze e dati mancanti. Nessuna modifica ai lettori esistenti.
2. **Chiudere le regole contrattuali**: archivio per periodo, sezione, livello, orario, regime part-time e accordi applicabili; ogni regola deve avere fonte e decorrenza. Nessun cumulo presunto.
3. **Completare il confronto economico**: paga fissa, scatti, indennità, straordinari, notturni, domeniche/festivi, riposi, assenze e trattenute, evitando doppi conteggi.
4. **Rendere sicuro Gemini**: spostare la chiamata API dietro un backend con segreto non esposto al browser; mantenere il divieto di invio documenti finché oscuramento locale e consenso verificabile non sono implementati.
5. **Solo dopo** progettare un'integrazione PWA separata, con test di regressione e autorizzazione esplicita prima di qualsiasi pubblicazione.

## Protezione della PWA

Questa verifica e i relativi moduli restano nel branch di lavoro. Non modificare lettori PDF/OCR, Service Worker, calendario, archiviazione o versione pubblicata. Non unire la PR e non distribuire senza autorizzazione esplicita.

## Aggiornamento: orchestratore unico di periodo

È stato aggiunto `src/payroll/hv17-period-review.js` con test in `tests/payroll/hv17-period-review.test.mjs`. L'orchestratore riunisce in un unico risultato:
- adattamento conservativo dei risultati già prodotti dai lettori;
- registro contabile e voci non classificate;
- confronto ore turni/cedolino con categorie sovrapposte non additive;
- confronto delle causali di assenza e dei saldi leggibili;
- validazione opzionale del profilo HV17;
- avvisi e indicatori espliciti di ciò che non è stato calcolato.

Non modifica i lettori, non scrive dati persistenti, non calcola il netto e non certifica diritti o maggiorazioni. I dati non validi bloccano la verifica con un avviso invece di essere ignorati.

La prima esecuzione della nuova suite ha rilevato che il validatore del calendario interrompeva l'adattamento prima del confronto; è stato aggiunto un blocco sicuro a livello orchestratore e aggiornato il test. Il run CI sul commit `c69a70087069c342439aa5d88187ce12e29e1a90` è in corso al momento dell'aggiornamento: l'esito finale va verificato prima di dichiarare completato il passaggio.

## Aggiornamento: revisione monetaria per categorie separate

È stata aggiunta `reviewPayrollLedgerAmounts` in `src/payroll/payroll-ledger.js` e collegata all'orchestratore `reviewHv17PayrollPeriod`.

Il risultato espone separatamente:
- subtotale delle competenze leggibili;
- benefit;
- trattenute dipendente;
- contributi previdenziali a carico dipendente;
- contributi aziendali e contributi da verificare;
- imponibili fiscali come righe distinte;
- imposte, detrazioni, arrotondamenti e voci informative;
- voci non classificate e possibili duplicati.

Non somma queste categorie in un lordo o netto: un imponibile non è un importo da aggiungere, contributi e imposte hanno basi e funzioni diverse, e un importo duplicato resta escluso dal subtotale. Il subtotale competenze non viene presentato come lordo fiscale certificato. Il calcolo del netto e il confronto monetario con un totale stampato sul cedolino restano disattivati finché non è disponibile una mappatura completa e verificata.

Test HV17 sul commit `3b860a5c71b9a2430ba4bbee2d989b686a38e8b4`: 260 superati, 0 falliti. Nessuna modifica ai lettori, OCR, service worker, calendario o PWA operativa.

## Aggiornamento: confronto paga fissa nel controllo di periodo

L'orchestratore può ora eseguire `calculateHv17FixedMonthlyPay` quando riceve sia un profilo HV17 valido sia una data finale del periodo esplicita (`payrollPeriodEndDate`). Il confronto di paga base, scatti ed E.D.R. usa soltanto valori cedolino forniti esplicitamente in `contractProfile.readerValues`; se mancano, il risultato li segnala come non presenti. Le differenze sono avvisi di verifica e non vengono trasformate automaticamente in crediti o sottopagamenti.

Questo confronto non è ancora estratto automaticamente dalle righe del cedolino: la mappatura dei campi paga base/scatti deve essere verificata per ciascun layout aziendale prima di automatizzarla. I valori contrattuali restano limitati alla decorrenza delle tabelle presenti nel motore.

## Aggiornamento: estrazione paga base/scatti dal riquadro Securpol

È stato aggiunto `src/payroll/securpol-fixed-pay-extractor.js`. Per il layout Zucchetti Securpol campionato, il riquadro fisso "Paga base / Scatti" è distinto dalle voci variabili: l'estrattore legge il blocco con le due etichette, richiede esattamente due importi e si ferma prima delle sezioni successive. Se trova zero, più di due importi o più pagine candidate, non sceglie un valore: restituisce revisione manuale.

L'orchestratore accetta facoltativamente `payrollPageTexts` (testo già estratto per pagina) e usa questi valori solo se il datore di lavoro dichiarato è SECURPOL SPA. Se sono presenti valori espliciti del profilo, li confronta con quelli estratti e segnala eventuali divergenze. G4 non viene interpretata da questo estrattore. Questo non cambia il lettore PDF e non legge direttamente il file binario: il chiamante deve passare il testo pagina già disponibile.

Il test di integrazione verifica il riquadro campione, la distinzione tra paga base e scatti e il blocco in caso di ambiguità. Non si trasformano le differenze rispetto alla tabella HV17 in un credito automatico.

Test HV17 aggiornati sul commit `71f08a53c7b89fbb629ac06aec3ae2d7893f7b7a`: 268 superati, 0 falliti. Anche la suite Gemini sullo stesso commit è terminata con esito positivo. La documentazione è stata poi aggiornata separatamente; non è stata eseguita una nuova suite sul solo commit documentale.

## Aggiornamento: mappatura contabile G4 dal cedolino campione anonimizzato

È stata aggiunta in `hv17-reader-adapter.js` una mappatura contabile G4 basata sul campione anonimizzato G4 Vigilanza / Servizi Fiduciari, CNEL HV17 (settembre 2026). La mappatura richiede insieme azienda, codice e descrizione esatta: codici o descrizioni difformi restano non classificati.

Voci coperte dal campione:
- competenze: lavoro ordinario (giorni), straordinario domenicale/festivo 50% (tenuto come voce cumulativa non separabile), maggiorazione domenicale 15%, straordinario notturno 35%, indennità sesto giorno, straordinario 25%, rateo quattordicesima;
- voci distinte: quota TFR informativa, somma ex art. 1 c. 4 L. 207/24 come benefit da verificare, addizionali regionale/comunale pregresse, basi imponibili e imposta sostitutiva 5%, contributo aziendale FASIV.

Le quantità espresse in giorni non vengono convertite in ore. La voce cumulativa domenicale/festiva 50% resta fuori dal confronto automatico delle ore perché non consente di separare le due causali. Questa mappatura non stabilisce la spettanza legale delle maggiorazioni e non presume cumuli.

Fonte tecnica: documento campione anonimizzato già presente nella Library; nessun dato identificativo viene copiato nel codice. Il test CI per la nuova mappatura è stato avviato sul commit `e146f62715d0e1f02f5a816bff5068f77de7da55`; l'esito va verificato prima di dichiarare concluso il passaggio.

## Aggiornamento: estrazione prudente dei valori fissi G4

È stato aggiunto `src/payroll/g4-fixed-pay-extractor.js` per il riquadro G4 del cedolino campione. Riconosce esclusivamente le etichette stampate `RETRIBUZIONE DI FATTO`, `P.B.T.C.` e `SCATTI ANZ`, conservando i tre importi separati e la pagina sorgente.

Importante: il campo `P.B.T.C.` resta nominato come nel documento. Non viene rinominato automaticamente "paga base" né confrontato con il minimo tabellare HV17: prima serve confermare il significato contrattuale della sigla e l'inquadramento applicabile al profilo G4. Il valore viene esposto separatamente nell'orchestratore come `g4FixedPayExtraction`. Nessun dato personale del campione è incluso nel codice.

## Aggiornamento: controllo aritmetico delle singole voci

È stato aggiunto `reviewPayrollLineArithmetic` e collegato all'orchestratore. Il controllo opera solo se la singola riga porta un oggetto `calculation` esplicito con:
- modalità `full-rate` (base × quantità × (1 + percentuale/100)) oppure `premium-only` (base × quantità × percentuale/100);
- unità della quantità dichiarata (ore, giorni o unità);
- base, quantità e percentuale numeriche;
- importo letto e validato.

Le righe senza tutti i dati restano nell'elenco "non confrontabili". Non vengono ricostruite formule dal testo OCR, dal codice voce o dalla sola descrizione. Una differenza aritmetica è una richiesta di verifica, non dimostra che la voce sia dovuta o non dovuta.

**Limite attuale importante:** i lettori congelati non forniscono ancora un contratto `calculation` verificato per le voci variabili Securpol/G4. Quindi questa funzione è pronta e testata con input espliciti, ma non produce ancora automaticamente differenze economiche per i cedolini campione. Il confronto ore/turni rimane distinto dal controllo aritmetico delle singole righe. Lordo e netto non vengono calcolati.

## Aggiornamento: quantità e tariffe unitarie stampate nel cedolino G4

Per sei righe G4 del layout campione è stato aggiunto un parser prudente della terna stampata quantità × tariffa unitaria × importo:
- 8002 lavoro ordinario (giorni);
- 8016 straordinario domenicale/festivo 50% (ore, ma resta non classificabile per categoria oraria perché cumulativo);
- 8034 maggiorazione domenicale 15% (ore);
- 8019 straordinario notturno 35% (ore);
- 866 indennità sesto giorno (giorni);
- 8025 straordinario 25% (ore).

L'estrazione richiede azienda G4, codice e descrizione esatti, riga di evidenza con i tre valori finali e coincidenza dell'importo con quello già letto dal campo competenze. Le tariffe unitarie a cinque decimali sono mantenute senza arrotondamento anticipato. La formula `unit-rate` verifica solo quantità × tariffa unitaria stampata, arrotondata ai centesimi; non ricostruisce la tariffa dal CCNL e non decide la spettanza.

Il confronto ore può quindi usare le quantità orarie verificate delle righe 8034 e 8019. Le quantità in giorni (8002 e 866) non vengono convertite in ore. La riga cumulativa 8016 non viene forzata in domenicale o festiva. Il test integrato usa un turno notturno che attraversa la domenica per verificare 8 ore notturne e 2 ore domenicali come dimensioni sovrapposte, non sommabili.

**Limite che resta:** il controllo verifica la coerenza aritmetica della riga del cedolino e la corrispondenza quantitativa con le ore del turno, ma non calcola ancora l'importo che sarebbe dovuto secondo la tariffa contrattuale applicabile. Per quello servono livello, regime, base oraria, decorrenza e regole di cumulo certificate per ciascuna voce. Nessuna spettanza viene dedotta.


## Correzione del confronto ore per retribuzione ordinaria a giorni

Quando il cedolino riporta esplicitamente la retribuzione ordinaria a giorni (mappatura verificata Securpol/G4) e non una distinta voce di ore ordinarie, il confronto non segnala più falsamente una voce oraria mancante. La categoria viene marcata `not-separately-reported`, con ore attese visibili ma senza differenza calcolata. Notte e domenica restano confrontabili separatamente quando il cedolino riporta quantità orarie esplicite. Questo evita di confondere i giorni retribuiti con ore non presenti nel cedolino.


## Aggiornamento: controllo tra prima pagina presenze e cedolino Securpol

È stato aggiunto `securpol-attendance-summary.js`. Sul layout Zucchetti campione legge dal riepilogo della prima pagina le quantità `Ore ordinarie`, `Ferie` e `Straordinario` nel formato ore/minuti (`hm`), convertendole correttamente in ore decimali: ad esempio `40,30hm` significa 40 ore e 30 minuti, cioè 40,50 ore, non 40,30 ore decimali.

Il controllo incrocia il totale straordinari del riepilogo con la quantità della voce Securpol `Z40030 Straordinario 30%` nel cedolino, solo se è presente una sola riga riconosciuta e l'unità è ore. Nel campione settembre 2026 il riepilogo riporta 40h30m e il cedolino 40,50000 ORE: il confronto risulta corrispondente. Se il riepilogo è incompleto, duplicato o la voce cedolino è ambigua, il risultato è `manual-review`; non viene mai interpretato come zero.

Sono inoltre state validate aritmeticamente le righe Securpol con quantità e tariffa unitaria stampate, per otto codici del layout campione (retribuzione, ferie godute, straordinario 30%, domenicale, buoni pasto, riposi non goduti, piantone fisso diurno e indennità lavoro notturno a giorni). La verifica controlla quantità × tariffa unitaria contro l'importo stampato; non stabilisce la spettanza contrattuale. Se importo e riga di evidenza non coincidono, la formula viene bloccata ma quantità/unità esplicitamente stampate restano visibili.


## Distinzione tra tariffa unitaria e percentuale di maggiorazione

Le righe Zucchetti Securpol e G4 che riportano una tariffa per unità (ad esempio euro/ora o euro/giorno) espongono ora il dato in `unitRate`, con la relativa provenienza `unitRateSource`. Il campo `rate` resta riservato a una percentuale esplicita fornita dal lettore o a una percentuale IVS verificata. In questo modo una tariffa di 11,67295 €/ora non viene confusa con una maggiorazione del 11,67295%. La tariffa stampata resta utilizzabile nel controllo aritmetico della riga, mentre la percentuale contrattuale non viene dedotta.


## Aggiornamento: verifica del recupero del riposo settimanale

Il risolutore delle maggiorazioni non considera più automaticamente il recupero del riposo come avvenuto entro sette giorni quando la data/il numero di giorni non è fornito. Il dato deve essere esplicito, intero e non negativo; in caso contrario la voce resta in revisione manuale e non riceve una percentuale presunta. La regola è applicata a entrambe le sezioni HV17. Sono stati aggiunti test per dato assente, nullo, vuoto, negativo e frazionario.

Questo controllo evita di attribuire in automatico il 30%/40% (Vigilanza privata) o il 10%/15% (Servizi di sicurezza) senza conoscere il momento del recupero. Non modifica il lettore né certifica il diritto alla compensazione.


## Riscontro delle fonti — tabelle economiche

Il prospetto dei minimi mensili con decorrenza 1 dicembre 2026 per i livelli Q–6 della Vigilanza privata e A–E dei Servizi di sicurezza è stato confrontato con la tabella pubblicata da FILCAMS CGIL nella pagina dell'accordo del 16 febbraio 2024: https://www.filcams.cgil.it/article/vigilanza_privata/vigilanza_privata_e_servizi_di_sicurezza_-_16_febbraio_2024

Il riscontro conferma i valori dei minimi presenti in questo snapshot. Non equivale però a una verifica completa di tutte le percentuali e dei cumuli delle maggiorazioni: questi ultimi restano separati e richiedono il controllo puntuale degli articoli contrattuali e degli accordi applicabili prima di abilitarne il calcolo automatico.


## Aggiornamento: validazione rigorosa dei dati per le maggiorazioni

Ulteriore protezione del risolutore HV17:
- il recupero del riposo settimanale seleziona la fascia prevista dopo sette giorni consecutivi di lavoro effettivo quando il conteggio esplicito raggiunge 7; 6 giorni restano nella fascia entro il settimo giorno; valori frazionari, mancanti o non validi restano in revisione manuale;
- per lo straordinario diurno dei Servizi di sicurezza è obbligatorio il monte ore settimanale precedente, numerico, finito e non negativo; se manca o è invalido non viene scelta automaticamente la fascia 25%/30%;
- lo straordinario notturno continua a usare la regola specifica del 35%, senza richiedere la fascia diurna.

I controlli non arrotondano né inventano dati. Le percentuali rimangono candidate contrattuali e i cumuli tra qualificazioni restano non automatici.


## Riscontro testuale degli articoli sul riposo settimanale

Il testo HV17 consultato riporta:
- Vigilanza privata, art. 73: recupero del riposo e compenso del 30% se il recupero avviene entro il settimo giorno; 40% se avviene dopo sette giorni consecutivi di effettivo lavoro.
- Servizi di sicurezza, art. 14 della relativa sezione: recupero del riposo e compenso del 10%; 15% se il recupero avviene dopo sette giorni consecutivi di effettivo lavoro.

Fonti di consultazione:
- https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-73
- https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-14-2

Per evitare ambiguità, il parametro del motore è stato rinominato `consecutiveWorkDaysBeforeRecovery`: rappresenta i giorni consecutivi di lavoro effettivo prima del recupero, non una semplice differenza tra date. Se il dato non è ricostruibile dai turni con certezza, la fascia resta da verificare manualmente. Il testo consultato è una trascrizione collegata all'archivio CNEL; per decisioni individuali va confrontato con il documento contrattuale applicabile e con eventuali accordi aziendali.


## Fascia oraria notturna: riferimento contrattuale

L'art. 15 della sezione Servizi di sicurezza definisce lavoro notturno la prestazione effettuata tra le 22:00 e le 06:00. Questo riferimento serve a classificare le ore; non autorizza da solo ad applicare una percentuale economica a tutte le ore notturne. Le maggiorazioni dipendono dalla fattispecie (ordinario, straordinario, domenicale, festivo o riposo) e dalla regola applicabile.

Fonte di consultazione: https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-15


## Correzione del confine del riposo settimanale

Il parametro `consecutiveWorkDaysBeforeRecovery` misura i giorni consecutivi di lavoro effettivo prima del recupero. Il passaggio alla fascia superiore avviene a 7 giorni consecutivi (non soltanto a 8): il motore applica quindi la fascia ordinaria a 6 e quella prevista dopo sette giorni effettivi a 7. Sono stati aggiunti test di confine per entrambe le sezioni HV17. Il conteggio deve provenire da turni verificati; assenze, riposi effettivi e interruzioni devono impedire una ricostruzione automatica incerta.

Fonte testuale: art. 73 Vigilanza privata e art. 14 Servizi di sicurezza, trascrizioni collegate all'archivio CNEL:
- https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-73
- https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-14-2


## Verifica delle indennità GPG — scheda FISASCAT aggiornata

La scheda FISASCAT CISL dedicata alla Vigilanza Privata (Armata), aggiornata per la vigenza 01/06/2023–31/12/2026, riporta espressamente:
- indennità notturna giornaliera: €5,61 per servizi di zona stradale e trasporto/scorta valori; €4,18 per piantonamento fisso, sala conta e centrale operativa;
- indennità di rischio diurna: €3,12 per zona stradale, trasporto/scorta valori e piantonamento bancario antirapina; €0,65 per piantonamento fisso, sala conta e centrale operativa;
- indennità di rischio non cumulabile con quella notturna e computabile soltanto ai fini della tredicesima;
- indennità domenicale di €0,71 per ogni ora effettivamente lavorata tra le 00:00 e le 24:00 della domenica.

Il motore mantiene l'obbligo di indicare il tipo di servizio; se il tipo non è noto, il candidato resta in revisione manuale. La scheda è una sintesi sindacale del CCNL: per casi individuali, accordi aziendali o contestazioni va confrontata con il testo contrattuale e con la documentazione applicabile.

Fonte: https://fisascatcislromaelazio.it/contratti/vigilanza-privata


## Aggiornamento — ferie, permessi, riposi e malattia HV17

GPG / Vigilanza privata:
- Ferie annue: 25 giorni nel sistema 5+1; 23 nel 6+1+1; 22 nel 5+2 amministrativo.
- Permessi: nel 5+1, 6 giorni per ex festività e Santo Patrono, 7 giorni di conguaglio e 1 giorno per il 4 novembre (14 complessivi); nel 6+1+1, i permessi di conguaglio/ROL ed ex festività sono assorbiti dallo schema orario; amministrativi: 6 giorni ex festività/Santo Patrono, 3 ROL e 1 giorno per il 4 novembre (10 complessivi).
- Malattia: comporto indicato dalla scheda FISASCAT fino a 240 giorni per più episodi nell'anno solare e fino a 300 giorni per un unico episodio; trattamento al 100% nei primi 3 giorni e integrazione al 100% dal 4° al 180°.

Servizi Fiduciari:
- Ferie annue: 22 giorni su settimana di 5 giorni; 26 giorni su settimana di 6 giorni.
- Permessi ex festività: 5 giorni annui.
- Malattia: comporto fino a 240 giorni per più episodi nell'anno solare o 300 per unico episodio; trattamento al 100% nei primi 3 giorni e integrazione al 100% dal 4° al 180°.

Riconciliazione assenze:
- Le causali esplicite riposo e riposo compensativo possono ora essere riconciliate anche se presenti nel campo type/absence_type del calendario presenze cedolino.
- Le righe duplicate nella stessa data non vengono più interpretate come una diversa quantità di giorni di assenza: il confronto verifica la presenza della causale e segnala i duplicati, bloccando la quadratura automatica.
- I saldi maturato/goduto/residuo continuano a essere riportati come letti; l'unità resta non verificata e la formula del saldo non viene ricalcolata.

Fonti:
- GPG: https://fisascatcislromaelazio.it/contratti/vigilanza-privata (validità 01/06/2023–31/12/2026; sezioni Orario, Ferie, Permessi ed ex festività, Malattia).
- Servizi Fiduciari: https://fisascatcislromaelazio.it/contratti/servizi-fiduciari (sezioni Ferie, Permessi ex festività, Malattia).
- Permessi annuali GPG: https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-94.

Avvertenza: le regole sono una base contrattuale informativa. Regimi part-time, accordi aziendali/territoriali, assenze non retribuite, eventi di malattia in continuazione e situazioni individuali richiedono dati e verifiche ulteriori. Nessun saldo viene certificato automaticamente.


## Aggiornamento — lettura saldi G4 dal riquadro Cedolino TS

Aggiunto un estrattore isolato per la griglia finale del cedolino G4: FERIE, PERMESSI, ROL, FEST., FLESS. e B.ORE. L'estrattore usa le posizioni delle intestazioni e dei valori nella riga stampata, mantiene separati maturato/goduto/residuo/apertura e conserva le celle vuote come null. Se trova più griglie o non riesce ad associare una quantità a una colonna in modo univoco, non sceglie un valore e segnala revisione manuale.

L'orchestratore di periodo collega il risultato ai saldi assenze solo quando:
- l'azienda è esplicitamente identificata come G4 Vigilanza;
- il chiamante fornisce il testo delle pagine;
- il lettore non ha già fornito un oggetto saldi più autorevole.

I saldi G4 restano con unità non verificata (ore/giorni non dedotti), formula di quadratura non verificata e nessuna conversione automatica. Il parser non modifica il lettore PDF né accede direttamente al file binario. Il campione di prova è anonimizzato e non vengono copiati dati identificativi nel codice.

Test CI sul commit codice `7f12a8e230eb420883950d466dad37c065c93857`: motore HV17 **316/316 superati**, 0 falliti, sintassi OK; consulente **5/5 superati**. Totale 321/321. Nessuna modifica ai lettori operativi, OCR, Service Worker, calendario, storage o dati della PWA.


## Aggiornamento — saldi ferie Securpol/Zucchetti

Individuato nel campione Securpol il riepilogo di pagina 3 con le colonne Residuo AP, Maturato, Goduto e Saldo e l'unità stampata GG. Aggiunto un estrattore separato che:
- associa i quattro importi solo se l'intestazione è presente;
- interpreta GG come giorni e ORE come ore, senza conversioni;
- conserva i quattro importi stampati;
- controlla l'identità aritmetica saldo iniziale + maturato - goduto = saldo, segnalando match/mismatch senza correggere il documento;
- blocca righe incomplete, doppie o ambigue.

L'orchestratore usa l'estrazione Securpol solo con azienda dichiarata SECURPOL SPA e testo pagina fornito; saldi espliciti del lettore hanno precedenza. La formula verificata è un controllo aritmetico, non una certificazione del diritto alle ferie o della correttezza del periodo di maturazione.

CI sul commit codice `8983c4d82066991e85f08659ae8126707dfedf29`: motore HV17 **320/320 superati**, 0 falliti, sintassi OK; consulente **5/5 superati**. Totale 325/325. Nessuna modifica ai lettori operativi, OCR, Service Worker, calendario, storage o dati della PWA.


## Ripresa fase 2 — quadratura dei saldi G4 e stato mensile delle assenze

- L'estrattore G4 Cedolino TS ora controlla la formula apertura + maturato - goduto = residuo esclusivamente quando tutti e quattro i valori sono espliciti e numerici.
- Celle vuote restano null: non vengono interpretate come zero e non si inventano movimenti.
- Ogni categoria (ferie, permessi, ROL, festività, flessibilità, banca ore) conserva il proprio esito: match, mismatch o non verificabile per valori incompleti.
- La riconciliazione assenze espone gli esiti della formula e segnala le categorie con mismatch o dati insufficienti.
- La verifica aritmetica non attribuisce spettanze, non converte ore/giorni e non modifica il saldo stampato.
- I saldi Securpol/Zucchetti continuano a usare la verifica già presente con unità GG/ORE stampata.
- Test GitHub Actions sul commit `ad5bbf24abb998c2d319f2ecccd14ec478a91cc7`: motore HV17 **323/323 superati**, 0 falliti; consulente **5/5 superati**, 0 falliti. Totale **328/328**.
- Nessuna modifica ai lettori PDF/OCR, `index.html`, Service Worker, calendario, storage o dati operativi. PR #52 resta in bozza, non unita e non distribuita.


## Collegamento controllato del netto al riepilogo di periodo

L'orchestratore reviewHv17PayrollPeriod accetta il parametro facoltativo netCalculationInput e richiama calculateMonthlyPayslipNet soltanto quando il chiamante fornisce tutti gli importi richiesti in modo esplicito: competenze monetarie lorde, rimborsi non imponibili, contributi del lavoratore, IRPEF, addizionali regionale e comunale, imposte sostitutive, altre trattenute, altri crediti e anticipi già pagati.

Il netto resta nullo se manca un importo, se le voci non sono confermate come tutte verificate o se i duplicati non sono risolti. Gli input incompleti generano un avviso e non vengono sostituiti con zero. Il calcolo è aritmetico: non determina aliquote, imponibili, spettanze o correttezza giuridica delle singole voci.

La funzione è isolata nell'orchestratore della fase 2 e non modifica i lettori PDF/OCR, la PWA operativa o i dati persistenti. I test coprono il calcolo con dati espliciti completi, il blocco per conferme mancanti e il rifiuto di importi incompleti.


## Calcolo netto mensile collegato al riepilogo di periodo — integrazione prudenziale

- L'orchestratore di periodo accetta ora un input netto facoltativo e richiama il calcolatore aritmetico già esistente.
- Sono obbligatori tutti gli importi espliciti: competenze monetarie, rimborsi non imponibili, contributi lavoratore, IRPEF, addizionali regionale e comunale, imposte sostitutive, altre trattenute, altri crediti e anticipi già pagati.
- Sono obbligatorie anche le conferme che tutte le voci siano state verificate e che i duplicati siano risolti.
- Se manca un importo o una conferma, il netto resta null e viene prodotto un avviso; non vengono inventati zeri o aliquote.
- Il risultato è esposto separatamente come netPayReview e non viene confuso con il confronto monetario automatico né con la certificazione fiscale/contrattuale.
- Test GitHub Actions sul commit codice `cebac1d6ca46a5c2100a3736623496f05cb5b195`: motore HV17 **326/326 superati**, 0 falliti; consulente **5/5 superati**, 0 falliti. Totale **331/331**.
- Un primo test ha rilevato un riferimento prematuro allo stato netto nel ramo di input non valido; corretto e rieseguito il workflow. Il commit finale ha superato la suite.
- Nessuna modifica ai lettori PDF/OCR, `index.html`, Service Worker, calendario, storage o dati operativi. PR #52 resta in bozza, non unita e non distribuita.


## Collegamento registro contabile → calcolo netto

Aggiunto il bridge isolato `payroll-net-ledger-bridge.js` e collegato all'orchestratore `reviewHv17PayrollPeriod` tramite il parametro facoltativo `netLedgerReview`.

Il bridge non presume che un ruolo del cedolino sia una trattenuta o una competenza: richiede una mappatura esplicita di ogni ruolo verso una delle dieci componenti del netto oppure un'esclusione esplicita per voci non monetarie/di calcolo (basi imponibili, detrazioni fiscali, contributi aziendali, contributi da verificare, informative e arrotondamenti). Controlla la compatibilità della categoria contabile, la presenza di tutti gli importi, i ruoli non mappati, i duplicati e le conferme di revisione.

Le trattenute registrate con segno negativo vengono trasformate in importi positivi soltanto all'interno del bridge del netto; il registro originale conserva il segno stampato. Competenze, rimborsi e crediti non possono essere negativi. Se anche una sola causale è sconosciuta, non classificata, non leggibile, duplicata o non mappata, il netto resta null e vengono elencati i motivi.

L'integrazione non attiva ancora una mappatura automatica universale G4/Securpol: i ruoli vanno configurati e verificati per il layout e per il periodo prima di usarli. Questo evita di scambiare imponibili, detrazioni, contributi aziendali o voci informative per denaro effettivamente pagato al lavoratore.

Test aggiunti: bridge contabile con segni di trattenuta, blocco per causali non mappate, categorie incompatibili, importi mancanti/duplicati e integrazione nel riepilogo Securpol. Nessuna modifica ai lettori operativi, OCR, PWA, Service Worker, calendario o storage.


Verifica CI del collegamento registro → netto sul commit codice `ba4f94d9b7535ad6097906dbbc2403aa0970e24b`: motore HV17 **332/332 superati**, 0 falliti, sintassi OK; consulente **5/5 superati**, 0 falliti. Totale **337/337**. La mappatura dei ruoli rimane esplicita e specifica per layout: non è ancora una classificazione universale automatica.


### Ulteriore presidio: benefit e buoni pasto

Il bridge netto ora richiede una seconda classificazione esplicita per ogni riga contabile di categoria `benefit`: `non-taxable-reimbursement`, `cash-credit` oppure `non-cash-benefit`. Quest'ultima può essere esclusa dal netto solo con dichiarazione esplicita. Un buono pasto non viene più trattato automaticamente come rimborso monetario o credito netto: senza prova del suo trattamento resta bloccato. Questo evita di gonfiare il netto sommando valori di benefit non monetari.


### Proposta prudenziale di mappatura Securpol/Zucchetti

Aggiunta `proposeSecurpolNetLedgerReview`: prepara una proposta di mappatura solo per ruoli già riconosciuti dal lettore con coppia codice/descrizione esatta del profilo SECURPOL SPA. Le competenze monetarie note, IVS, IRPEF netta, addizionali, imposta sostitutiva e trattenute personali sono indirizzate ai rispettivi campi del netto. Basi imponibili, IRPEF lorda, detrazioni, contributi aziendali/figurativi e voci contributive da verificare sono tenute fuori dal denaro netto.

La proposta non classifica automaticamente buoni pasto o altri benefit: li lascia in revisione umana. Qualsiasi ruolo nuovo o non previsto viene restituito in `unresolvedRoles` e impedisce di considerare la proposta completa. La funzione non conferma le righe né i duplicati e non avvia da sola il calcolo. È specifica per il layout Securpol/Zucchetti; nessuna mappatura universale G4 è stata dedotta.


### Proposta prudenziale di mappatura G4

Aggiunta `proposeG4NetLedgerReview` per il layout G4 riconosciuto. Le competenze monetarie dei codici campione (lavoro ordinario, straordinari, maggiorazioni domenicali/festive e notturne, indennità sesto giorno) sono proposte come competenze in denaro; le addizionali dell'anno precedente e l'imposta sostitutiva hanno campi separati.

La quota mensile di quattordicesima e la quota TFR maturata sono informative e non vengono sommate al netto corrente. Per questo la riga G4 173 è stata riclassificata da competenza a informativa. Le basi imponibili restano escluse. La somma L.207/24 (codice 9824) resta da verificare: non viene automaticamente trattata come credito netto. Ruoli nuovi e righe non riconosciute bloccano la proposta. Nessun mapping G4 è generalizzato ad altri layout o datori di lavoro.


### Trasparenza sulle voci non confrontabili con le ore dei turni

L'adattatore espone ora `hoursComparisonExcludedItems`: elenca le voci economiche già riconosciute ma non direttamente confrontabili con le ore dei turni perché espresse in giorni, prive di quantità oraria o appartenenti a una categoria non confrontabile. Esempi G4: lavoro ordinario pagato a giorni, straordinario domenicale/festivo con voce cumulativa e indennità del sesto giorno.

Queste righe non sono dichiarate né corrispondenti né errate. Restano visibili con causale, quantità e unità, evitando che una voce nota ma non confrontabile sparisca dal controllo. Il confronto delle ore ordinarie, straordinarie e delle maggiorazioni richiede ancora regole esplicite su orario contrattuale, distribuzione settimanale e causali; non si deduce lo straordinario dal solo totale dei turni.


Precisazione tecnica: le voci di straordinario notturno (G4 8019), straordinario feriale (8025), cumulativa domenicale/festiva (8016) e indennità del sesto giorno non vengono confrontate con il totale delle ore notturne/ordinarie/domenicali dei turni. La quantità della voce retributiva può rappresentare solo una parte delle ore o una maggiorazione, non l'intera dimensione temporale. Il lettore conserva la categoria descrittiva e l'unità, ma la riconciliazione usa un campo separato `hoursComparisonCategory` per confrontare esclusivamente quantità omogenee. In particolare, lo straordinario notturno non viene erroneamente equiparato a tutte le ore notturne lavorate.

## Aggiornamento 14/12/2026 — confronto turni con intervalli sovrapposti

- Il confronto turni/cedolino individua le categorie effettivamente coinvolte da intervalli di turno sovrapposti (ordinario/riposo/festivo e, quando l'intersezione ricade nelle relative fasce, notte/domenica).
- Per le sole categorie coinvolte restituisce `overlapping-shifts-review`, `comparable: false` e differenza nulla: evita di presentare come attendibile un totale gonfiato da righe sovrapposte.
- Le altre dimensioni restano confrontabili se i rispettivi dati sono completi. Le righe originali restano conservate e nessun turno viene eliminato o fuso.
- Test di regressione dedicato aggiunto.
- GitHub Actions sul commit `49258b74119aad78d6cc96edbaf3b444c9a8d780`: motore HV17 **339/339 superati**; consulente **5/5 superati**; 0 errori.
- La modifica resta confinata al modulo consulente isolato e ai relativi test/documentazione. Nessuna modifica ai lettori operativi, OCR, Service Worker, calendario, storage o dati dell'app. PR #52 ancora in bozza, senza merge né deploy.

## Aggiornamento — causali protette esplicitamente riconosciute

- La riconciliazione consulente confronta ora, quando il lettore fornisce la causale in modo esplicito, anche Legge 104, congedo parentale, congedo di maternità/paternità e infortunio.
- Le nuove categorie vengono confrontate solo per data e presenza della causale tra turni e presenze cedolino. Non viene attribuito alcun trattamento retributivo, contributivo o fiscale automatico e non vengono dedotte causali da codici non verificati.
- Nessuna modifica al lettore PDF operativo: il riconoscimento è confinato alla fase consulente e usa solo etichette già esplicite nei dati in ingresso.
- Test di regressione dedicato aggiunto. Dopo una prima esecuzione che ha evidenziato un errore di escape nella normalizzazione delle etichette, la correzione è stata verificata sul commit `3d1e4c14b2dc9e0294af9084a9a1f666db4b9600`: motore HV17 **340/340 superati**; consulente **5/5 superati**; 0 errori.

## Quadratura mensile movimenti ferie/permessi — 14/12/2026

- La riconciliazione espone `leaveMovementComparison` per i saldi disponibili (ferie, permessi, ROL, ex festività, flessibilità e banca ore).
- Il confronto del goduto con le quantità delle presenze è eseguito soltanto se la quantità mensile è esplicita, l'unità è esplicita e coincide con quella del saldo.
- Se mancano quantità, unità o il saldo goduto, la riga resta in revisione; giorni e ore non vengono convertiti e i valori mancanti non diventano zero.
- Test aggiunti per una quadratura in giorni espliciti e per il blocco quando l'unità del saldo non è verificata.
- Verifica CI del commit `13f65deb28729087b7bce1b7c1a517843d591e04` non ancora restituita da GitHub al momento dell'aggiornamento: non dichiarare il nuovo test superato finché il workflow non termina.


## Aggiornamento 14/12/2026 — ROL separati dai permessi

- Corretto il classificatore della riconciliazione: il codice esplicito `ROL` non viene più accorpato alla categoria generica `permessi`.
- I movimenti ROL sono confrontati con la causale ROL e con il saldo ROL separatamente; quantità e unità sono lette solo dai campi espliciti `rol_hours` / `rol_days`. Nessuna conversione e nessuna equivalenza presunta.
- Aggiunti test per la coesistenza di PE e ROL nella stessa giornata e per la quadratura mensile ROL in giorni espliciti.
- GitHub Actions sul precedente commit della PR: entrambi i workflow (motore HV17 e consulente) conclusi con esito **success**. La nuova correzione deve ancora completare i propri workflow.
- Modifica confinata al modulo consulente, test e documentazione; nessuna modifica ai lettori operativi, OCR, Service Worker, calendario, storage o dati dell'app.


### Esito CI — separazione ROL (14/12/2026)

La modifica funzionale è stata verificata sul commit `c9c6d0ce86101d5ab09016f9f546f4bee363ab24`:
- Motore HV17: **343/343 test superati**, 0 falliti.
- Consulente: **5/5 test superati**, 0 falliti.
- Entrambi i workflow GitHub Actions: **success**.
La documentazione è stata aggiornata successivamente; non cambia il codice verificato. La PR #52 resta in bozza, non unita e non distribuita.


## Revisione documentale riposi lavorati e compensativi — 14/12/2026

- Aggiunto il modulo isolato `reviewHv17RestCompensation`: considera i giorni di lavoro sul riposo soltanto quando il calendario dei riposi è stato fornito esplicitamente all'adattatore.
- Riconosce come evidenza economica la sola voce Securpol già mappata `weekly-rest-not-recovered-40`; quantità confrontabile solo se stampata in giorni. Unità mancanti, duplicati o quantità non leggibili bloccano la quadratura.
- Espone separatamente le date di riposo compensativo, senza abbinarle automaticamente ai giorni di riposo lavorati: il collegamento temporale del recupero resta da verificare.
- Può riportare l'importo stampato solo se la riga è letta e inclusa nel registro contabile senza duplicati. Non calcola l'importo dovuto, non applica percentuali e non conclude che il riposo non sia stato recuperato.
- Test dedicati per quantità uguale, quantità diversa, unità non verificata e riga duplicata. La nuova esecuzione CI deve terminare prima di dichiarare i test superati.
- Modulo e test restano nella PR consulente isolata; nessuna modifica ai lettori operativi, OCR, Service Worker, calendario, storage o dati dell'app.


### Esito CI — revisione riposi (14/12/2026)

- Dopo la correzione della validazione delle date e della normalizzazione delle causali, CI sul commit `2deb1dfeeacc973cd7f411617821e6e8f3d90702`: motore HV17 **347/347 test superati**, consulente **5/5 superati**, 0 errori.
- Entrambi i workflow GitHub Actions: **success**.
- Il controllo è documentale e quantitativo; non certifica il diritto alla maggiorazione né il mancato recupero del riposo.


### Aggiornamento — separazione G4 sesto giorno / Securpol riposo non goduto

- La revisione riposi espone ora anche il ruolo G4 `sixth-day-allowance` (codice 866) come evidenza economica separata.
- La quantità e l'importo stampati vengono mostrati solo se leggibili e non duplicati nel registro contabile.
- Il ruolo G4 sesto giorno non viene confrontato numericamente con i giorni di riposo settimanale lavorati e non viene equiparato alla voce Securpol `weekly-rest-not-recovered-40`.
- Il riepilogo conserva il collegamento al recupero come non verificato e non calcola alcun diritto economico.
- Test aggiunto per garantire la separazione tra le due causali. Esito CI da verificare.


### Esito CI — distinzione G4 sesto giorno (14/12/2026)

Sul commit funzionale `a9592d9721116298f5c5b5652901f6e3b0bb31da`:
- Motore HV17: **348/348 test superati**, 0 falliti.
- Consulente: **5/5 test superati**, 0 falliti.
- Entrambi i workflow GitHub Actions: **success**.
La documentazione è stata aggiornata dopo la verifica; nessun codice operativo dell'app è stato modificato.


### Collegamento maggiorazioni → registro cedolino (14/12/2026)

- Aggiunto `src/payroll/hv17-premium-payroll-review.js`: coordina il resolver HV17, il motore di prezzo e le righe del registro contabile.
- `reviewHv17PayrollPeriod` accetta ora `premiumReviewInput` e restituisce `premiumPayrollReview`; gli esiti di maggiorazione contribuiscono allo stato del riesame mensile.
- Il confronto economico richiede gruppi giornalieri già classificati, quantità esplicite, sezione e decorrenza HV17, oltre alla mappatura esplicita tra codice maggiorazione e ruolo cedolino.
- Importi del cedolino utilizzabili solo se letti e inclusi nel ledger; duplicati, voci non mappate, quantità mancanti e cumuli non confermati restano in revisione.
- Test di integrazione aggiunti per indennità domenicale Securpol (2 ore × €0,71 = €1,42) e blocco in presenza di duplicati.
- Limite attuale: il nuovo collegamento è disponibile nell'orchestratore di fase due, ma non è ancora invocato dalla PWA operativa né dalla pagina `consulente.html`. La costruzione dei gruppi classificati e la loro mappatura devono essere collegate alla futura interfaccia; nessun lettore PDF è stato modificato.
- Verifica CI sul commit finale da attendere; il primo tentativo sul commit `5610fd0` aveva un errore sintattico nel file orchestratore, successivamente corretto.


- Esito finale dopo le correzioni: workflow HV17 **350/350 test superati, 0 falliti** sul commit funzionale `024d23e76c1ea0a1f9efd525be0d1c980a6452ee`.
- Il workflow consulente era già verde (5/5) e non è stato modificato da questo intervento.


### Segmentazione automatica turni → maggiorazioni (14/12/2026)

- Aggiunto `src/payroll/hv17-shift-premium-groups.js`: costruisce gruppi per data civile e fascia diurna/notturna dai turni già adattati.
- I turni che attraversano la mezzanotte vengono divisi per data; domeniche e festività sono classificate con il calendario italiano già presente nel progetto. Le date di riposo arrivano esclusivamente dall'elenco esplicito `weeklyRestDates`.
- La fascia notturna (inizio/fine) è obbligatoriamente fornita dall'interfaccia/configurazione: non è hardcoded. Le tipologie di servizio notturno e rischio, le date di rischio e i dati sul recupero del riposo restano input espliciti.
- Conteggio della presenza notturna: una presenza per turno nella prima data con segmento notturno, non una presenza duplicata per ogni giorno attraversato dalla mezzanotte.
- La mappatura alle causali cedolino usa soltanto ruoli già riconosciuti dal reader adapter come mapping verificato: domenicale Securpol, notte/rischio diurno su posto fisso Securpol, riposo 40% se la sequenza di recupero è esplicitamente confermata, domenicale diurno 15% G4.
- Straordinario non classificato automaticamente: il saldo mensile non viene distribuito arbitrariamente sui singoli turni. Le maggiorazioni che richiedono ore/base, recupero, tipologia o cumulo non disponibili restano in revisione manuale.
- `reviewHv17PayrollPeriod` accetta `premiumReviewInput.autoBuildFromShifts = true` con `nightWindowStart`, `nightWindowEnd` e `referenceDate`; restituisce `premiumShiftGrouping` oltre al confronto economico. Non modifica i dati dei lettori o i PDF.
- Questa capacità è nel motore di fase due: non è ancora richiamata dalla PWA operativa o dalla pagina `consulente.html`. La configurazione e la UI devono ancora esporre in modo chiaro fascia notturna, profilo di servizio, date di riposo/recupero e basi economiche verificate.


- Verifica finale segmentazione turni: workflow HV17 **355/355 test superati, 0 falliti** sul commit funzionale `97e635d754c2677257a73df0d7c45749100df3c5`.
- I test coprono passaggio della mezzanotte, conteggio domenicale sulla sola data corretta, presenza notturna non duplicata, singolo evento di riposo e mappatura prudente dell'indennità di rischio su servizio fisso diurno.


## Prima interfaccia di verifica periodo HV17 — 14/12/2026

- Aggiunta la pagina isolata `consulente-verifica.html`, raggiungibile dalla pagina `consulente.html` senza cambiare il collegamento Gemini testuale.
- La pagina importa direttamente `reviewHv17PayrollPeriod` e presenta i campi del profilo HV17, la fascia notturna esplicita, le tipologie di servizio, le date di riposo/recupero e le basi economiche eventualmente verificate.
- Mostra segmenti generati per data/fascia, confronto ore, confronto maggiorazioni attese/pagate, controlli aritmetici e avvisi.
- La fascia notturna non è precompilata; livello, decorrenza profilo e periodo cedolino devono essere espliciti. Non vengono presunti orari, tipologia notturna/rischio, date di riposo, recuperi o basi economiche.
- Collegamento PDF locale aggiunto: la pagina importa `readLocalDocument` da `local-document-reader.js`, legge il PDF turni con tipo `s` e il PDF cedolino con tipo `p`, quindi passa i risultati direttamente a `reviewHv17PayrollPeriod`. Il testo delle pagine del cedolino viene inoltre estratto localmente con PDF.js e passato agli estrattori delle intestazioni/saldi Securpol e G4. Il pacchetto JSON resta disponibile solo come alternativa/manual fallback. La pagina non accede alla memoria interna della PWA e non salva i risultati nell'app.
- Nessun documento viene inviato a Gemini; nessun dato viene scritto nell'app o nello storage. Nessuna modifica ai lettori PDF/OCR, `index.html`, Service Worker, calendario o storage.
- PR #52 resta in bozza, senza merge né deploy. I test CI del commit d'interfaccia devono terminare prima di dichiarare la pagina verificata.


### Ricostruzione delle righe PDF del cedolino — 14/12/2026

- La schermata usa `pdfTextItemsToLines` per ricostruire le righe dai punti X/Y restituiti da PDF.js, mantenendo l'ordine visivo dei frammenti.
- Questo è necessario per gli estrattori delle tabelle ferie/permessi/banca ore, che lavorano su righe separate e non su un'unica stringa appiattita.
- Aggiunti test unitari per ordine visivo, tolleranza baseline, fallback senza coordinate e input non validi.
- La ricostruzione non corregge né modifica il PDF originale e non scrive nei dati operativi.


### Collaudo su cedolino Securpol Zucchetti — settembre 2026

- Nel campione Securpol il riquadro paga base/scatti è ripetuto nelle pagine 2 e 3 con gli stessi importi: paga base 1.468,88 e scatti 84,52. L'estrattore ora accetta le ripetizioni identiche e conserva entrambe le pagine sorgente; se gli importi divergono, blocca l'associazione e richiede revisione.
- Il riepilogo dello statino in pagina 1 riporta 94,15 ore ordinarie, 79,45 ore ferie e 40,30 ore straordinario nel formato ore/minuti. La conversione attesa è rispettivamente 94,25 h, 79,75 h e 40,50 h decimali.
- Il riepilogo del cedolino in pagina 2 riporta 94,25 ore ordinarie e 40,50 ore straordinarie. I valori sono coerenti con la conversione dello statino; non vanno sottratti né sommati una seconda volta.
- La tabella ratei in pagina 3 riporta ferie: residuo AP 34,25 gg, maturato 17,25 gg, goduto 13,00 gg, saldo 38,50 gg. Il controllo aritmetico torna: 34,25 + 17,25 - 13 = 38,50.
- Il documento non contiene il foglio turni mensile completo abbinato al cedolino: questo controllo verifica l'estrazione del cedolino e la coerenza interna statino/cedolino, non certifica ancora il confronto individuale turni-paga.
