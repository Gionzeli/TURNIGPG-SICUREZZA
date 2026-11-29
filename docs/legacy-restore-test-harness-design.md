# Harness isolato per PREPARE/COMMIT del restore legacy

Data: 2026-11-29
Stato: design e fixture blueprint, non eseguibile/non implementato
Branch autorizzato: codex/employee-shift-date-range-query

## Scopo

Definire un test harness riproducibile per dimostrare integrità, rollback e assenza di scritture prima di implementare il restore. Tutti i test operano su state object sintetici e adapter in-memory; non importano index.html e non chiamano storage/browser reale.

## Stato sintetico di prova (sentinel)

Usare un deep-frozen fixture con sentinel univoci per ciascun dominio:
- params: `param-sentinel-A`
- profile: `profile-sentinel-B`
- shifts: due record con ID sintetici `shift-sentinel-C/D`
- extra.quota, extra.real, extra.tpl, extra.skills: sentinel separati
- leavePayslip: `leave-sentinel-E`
- history: `history-sentinel-F`
- training archive: `training-sentinel-G`

I sentinel sono valori di test non realistici, senza PII. La fixture di baseline viene deep-clonata e mai condivisa mutabilmente con il piano o lo stato target.

## Componenti del harness (da implementare)

1. `makeSyntheticState(overrides)`: produce baseline e backup sintetici versionati.
2. `InMemoryStoreAdapter`: implementa read/snapshot/apply/restore, registra l'ordine delle operazioni e non ha accesso a storage reale.
3. `FaultInjector`: genera errore deterministico al passo N (prepare, validate, stage, apply domain, verify, rollback).
4. `deepStateEqual`: confronto completo, incluse chiavi assenti/null/empty, array, nested fields e ordine dove semanticamente rilevante.
5. `runRestoreScenario`: esegue PREPARE, verifica zero writes, poi COMMIT solo in test con approvazione simulata; raccoglie esito e stato.
6. `sanitizeReport`: controlla che output non contenga payload, sentinel sensibili, note, PIN, hash, salt o raw object.

## Test harness P0

| ID | Iniezione | Assert principale |
|---|---|---|
| HAR-001 | PREPARE valido | piano deterministico; writes=0; stato invariato |
| HAR-002 | JSON malformato | rifiuto; stato invariato; writes=0 |
| HAR-003 | backup con sezioni mancanti | piano espone assenti vs preservate; nessun azzeramento implicito |
| HAR-004 | backup con record invalido | quarantena motivata; niente scarti silenziosi |
| HAR-005 | piano alterato dopo conferma | fingerprint mismatch, commit rifiutato |
| HAR-006 | stato target cambiato tra prepare e commit | piano obsoleto rifiutato |
| HAR-007 | errore durante stage | stato target invariato |
| HAR-008 | errore dopo apply di ogni dominio | rollback completo, deepStateEqual baseline |
| HAR-009 | errore nella verifica post-commit | rollback completo o stato recovery-required |
| HAR-010 | errore durante rollback | recovery-required; non dichiarare success |
| HAR-011 | commit ripetuto | idempotenza, nessun duplicato/cambio cumulativo |
| HAR-012 | undo dopo commit | ripristino deep-equal baseline |
| HAR-013 | undo con receipt alterato/obsoleto | rifiuto fail-closed |
| HAR-014 | report/log | nessun sentinel/raw/sensitive value presente |
| HAR-015 | manifest con esclusioni | il report indica ogni esclusione; complete=false |

## Strategia di injection

L'adapter in memoria deve enumerare le fasi di scrittura in modo deterministico. Per ogni fase i test iterano un indice fault (1..N), rilanciano da uno stato baseline indipendente, iniettano un errore e confrontano lo stato risultante con baseline. Evitare fault injection globale non deterministica.

Il rollback è un risultato distinto dal commit: se il rollback non riesce, il test deve rilevare esplicitamente `recoveryRequired=true`, senza presentare l'operazione come annullata con successo.

## Criteri di passaggio

- Tutti i test HAR-001..015 verdi su CI almeno in due run indipendenti.
- Zero accessi a LocalStorage, IndexedDB, Firebase, network o download.
- PREPARE con zero mutazioni e report minimizzato.
- Fault injection a ogni punto di applicazione e rollback verificato.
- Undo e idempotenza dimostrati con deep equality completa.
- Nessun test bypassa le funzioni del restore per simulare un successo fittizio.

## Sequenza

1. Implementare harness in modulo test-only senza toccare codice operativo.
2. Eseguire HAR-001..006 e correggere solo il test harness/prepare.
3. Implementare commit isolato e aggiungere HAR-007..010.
4. Implementare receipt/undo e aggiungere HAR-011..013.
5. Controlli di privacy HAR-014 e coverage HAR-015.
6. Integrare nel workflow browser CI; raccogliere due run verdi.
7. Solo dopo, review separata per eventuale restore UI.

## Limiti

Questo documento è un piano, non codice funzionante. Nessun harness, test HAR, PREPARE, COMMIT, rollback o undo è stato implementato o eseguito. Nessuna importazione o fusione è autorizzata.
