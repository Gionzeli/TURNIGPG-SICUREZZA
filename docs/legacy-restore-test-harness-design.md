# Harness isolato per PREPARE/COMMIT del restore legacy

Data: 2026-11-29
Stato: modello di test-only implementato; non è codice di restore operativo e non è ancora stato eseguito
Branch autorizzato: codex/employee-shift-date-range-query

## Scopo

Definire e verificare progressivamente il contratto di integrità prima di implementare il restore. Il modulo `tests/browser/legacy-restore-harness-model.test.mjs` contiene un modello in-memory test-only; non importa `index.html`, non chiama storage/browser reale e non esercita il restore di produzione. Il runner Playwright lo importa, ma la presenza nel runner non equivale a test eseguito.

## Stato sintetico di prova (sentinel)

La baseline usa sentinel univoci per ciascun dominio:
- params e profile: sentinel distinti
- shifts: due record con ID sintetici
- extra.quota, extra.real, extra.tpl, extra.skills: sentinel separati
- leavePayslip, history e training archive: sentinel distinti

I sentinel sono valori di test non realistici, senza PII. Baseline, piano e stato target sono clonati separatamente.

## Contratto di conservazione modellato

- Se una sezione è assente dal backup, il valore target esistente è preservato.
- Se `params`, `profile` o `extra` sono presenti come oggetti, il modello applica una fusione superficiale delle sole chiavi esplicitamente presenti; le chiavi omesse restano invariate.
- Un oggetto `extra: {}` è esplicito ma non cancella le chiavi già presenti; HAR-018 verifica questa condizione.
- `extra: null` e sezioni oggetto con tipo errato sono rifiutate in PREPARE.
- `shifts` è una sezione array richiesta dal modello; un array vuoto è esplicito e sostituisce la lista target.
- leavePayslip, history e training non sono sezioni importabili del modello corrente e restano preservati.
- Questa è una policy del modello di test, non una decisione definitiva sulla semantica del prodotto né un'implementazione operativa.

## Casi presenti nel modello

HAR-001..015 coprono PREPARE senza mutazioni, JSON malformato, sezioni mancanti, forma shifts errata, fingerprint obsoleto dello stato target, isolamento snapshot, rollback dopo errori, fault post-apply, rollback fallito, piano ripetuto, undo, receipt alterato e report senza payload.

HAR-016 verifica che le sezioni assenti preservino params/profile/extra e i domini esclusi (leavePayslip, history, training), mentre shifts esplicitamente vuoto sostituisce i turni.

HAR-017 verifica che un extra parziale preservi le chiavi omesse, che skills esplicitamente vuoto sostituisca la lista e che extra null venga rifiutato.

HAR-018 verifica che un oggetto extra vuoto preservi tutte le chiavi extra esistenti.

## Test read-only dell'adapter reale

`tests/browser/legacy-restore-adapter.test.mjs` importa le funzioni reali dell'adapter e verifica validazione/quarantena, copertura backup, conflitti tra snapshot e riconciliazione formazione. I tre casi aggiunti sulla formazione verificano firme duplicate ambigue, conteggio dei record non abbinati e limite a 20 riferimenti nel report quando il confronto supera 40 coppie. Questi test esercitano l'adapter in memoria e non il restore, non accedono a storage e non dimostrano l'esecuzione CI.

Il caso aggiuntivo verifica inoltre che un archivio formazione valido ma vuoto (`[]`) sia distinto da un archivio assente: i corsi dei backup restano non abbinati e la revisione è obbligatoria.

Lo storico `tg_change_history_v1` è validato solo sul piano strutturale: schema, ID evento non vuoti e univoci, timestamp ISO canonici non regressivi, tipi evento ammessi e coerenza locale dei campi `before`/`after`. Non contiene un'identità dell'attore verificata, una prova di origine, una firma o una catena hash; inoltre la validazione locale degli eventi non dimostra la continuità completa delle transizioni. Di conseguenza non è prova di autenticità, non attribuisce responsabilità e non può autorizzare importazioni o ricostruzioni forensi. Va trattato come materiale storico non autenticato, da confrontare con fonti indipendenti.

Nell'anteprima dell'archivio formazione l'ID generato `legacy-training-N` resta un identificativo tecnico di posizione; l'eventuale ID originario è conservato separatamente in `sourceId` (null se assente). Non viene usato come prova d'identità né come chiave automatica di abbinamento: può mancare, ripetersi o non essere stabile tra esportazioni. La riconciliazione resta basata sui campi descrittivi e segnala le ambiguità per revisione.

La riconciliazione formazione normalizza Unicode, spazi ripetuti e maiuscole/minuscole nei campi testuali prima di confrontare le firme. Un titolo uguale con scadenza diversa è classificato come corrispondenza da rivedere, non come duplicato certo: può rappresentare un rinnovo. I test coprono entrambe le condizioni. È stato corretto anche il pattern di normalizzazione degli spazi, che prima non collassava correttamente sequenze di whitespace.

## Limiti del modello attuale

- Il modello è una simulazione sintetica e non chiama adapter o codice di restore reali.
- Non verifica la validazione record/quarantena, la semantica di tutti i campi, la persistenza multi-store o un rollback transazionale reale.
- La fusione superficiale degli oggetti è deliberatamente minimale: non è ancora una strategia di merge versionata per ogni dominio.
- La presenza del test nel runner non dimostra che sia stato eseguito; servono run CI reali.
- Non è autorizzata alcuna importazione o fusione.

## Criteri di passaggio

- Tutti i casi HAR-001..018 verdi su CI almeno in due run indipendenti.
- Zero accessi a LocalStorage, IndexedDB, Firebase, network o download.
- PREPARE con zero mutazioni e report minimizzato.
- Fault injection a ogni punto di applicazione e rollback verificato.
- Undo e idempotenza dimostrati con deep equality completa.
- Successiva integrazione con codice reale separata e reviewata; il modello da solo non basta.

## Sequenza

1. Eseguire il modello test-only e correggere eventuali errori del modello.
2. Estendere i casi per semantica per-dominio, coverage e conflitti.
3. Progettare adapter di staging e commit transazionale reale senza attivarlo.
4. Testare la logica reale con storage sintetico/emulato e fault injection.
5. Ottenere due run CI verdi indipendenti.
6. Solo dopo, review separata per eventuale restore UI.

Nessun restore operativo, importazione o fusione è stato eseguito o autorizzato.
## Verifica del collegamento al restore operativo — 2026-11-29

È stata confrontata la simulazione HAR con il flusso effettivo in `index.html` (sezione import file, handler `file.onchange`, circa righe 592–599; `cleanX`, circa riga 830). La differenza è sostanziale:

- Il restore reale costruisce lo snapshot undo con `params`, `profile`, `shifts` e solo `quota/real/tpl`; non include `skills` né `leavePayslip`.
- Il restore assegna `X = { ...X, ...cleanX(o.extra) }` quando `extra` è presente. `cleanX` assegna `leavePayslip: null` se la proprietà non è presente nell'oggetto importato. Poiché l'export standard non include `leavePayslip`, un restore standard può azzerare il dato locale.
- Il callback Annulla ripristina soltanto `quota/real/tpl` dalla snapshot parziale e quindi non ripristina `skills` né `leavePayslip`.
- Il blocco `catch` mostra un messaggio di errore, ma nel flusso osservato non esegue un rollback esplicito dello stato già modificato se una fase successiva fallisce.
- Il restore filtra turni privi di `date` o `type`, genera ID mancanti e chiama `dedupe(true)`: sono trasformazioni operative, non semplici controlli read-only.

Queste osservazioni confermano i gate RST-002/003/007/009 del piano: non usare il ripristino legacy su dati da conservare e non considerare HAR-001..018 una prova di sicurezza del restore reale. Il modello simula un contratto diverso e più sicuro; non dimostra che il runtime lo rispetti.

**Stato della verifica:** ispezione statica del sorgente GitHub; nessun restore eseguito, nessun dato locale letto e nessun test runtime dichiarato superato. Prima di correggere il flusso occorre estrarre una logica pura testabile, definire il manifest e implementare staging/rollback completo con fixture sintetiche.