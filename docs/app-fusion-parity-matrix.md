# Matrice di parità funzionale — Legacy → DSM Core

Riferimento branch: `codex/employee-shift-date-range-query`
Commit base: `92c4eaf9865b6a2f24538eb2809f02724b0b3abb`

Questa matrice è una prima ricognizione statica. “Core presente” significa che esistono repository/servizi o componenti di base, non che la UI completa sia migrata o pronta per gli utenti.

| Area | Runtime legacy | DSM Core / nuova struttura | Stato | Passo per la fusione |
|---|---|---|---| 
| Avvio/PWA/offline | `index.html`, manifest, service worker | Non sostituito | Legacy mantenuto | Conservare avvio e offline; progettare nuova shell solo dopo inventario UI |
| Turni/calendario | UI e logica nel runtime legacy | `ShiftRepository`, `ShiftService`, validazione e revisioni | Core dati parziale | Test di parità su tipi turno, ore, date, flag e viste; poi collegare una vista isolata |
| Profilo e parametri paga | UI/calcoli legacy | `ProfileRepository`, `ProfileService` e schema parametri | Core dati parziale | Verificare tutte le variabili e formule, confrontare calcoli con fixture sintetiche |
| Assenze/ferie/permessi | Dati legacy e funzioni runtime | `AbsenceRepository`, `AbsenceService` | Core parziale | Mappare categorie, quote, maturazione e workflow; riconciliare prima di importare |
| Storico | Runtime legacy | Repository/service e UI storico/CSV | Componenti presenti | Verificare parità, formato export, filtri e contenuto sensibile |
| Impostazioni | Runtime legacy | `SettingsRepository` con limiti; nessun SettingsService allowlist/UI completa | Solo base dati | Definire allowlist e interfaccia; escludere segreti e dati personali non necessari |
| Account e identità | Login e account Firebase legacy | Account context/guard/lifecycle, Firebase adapter, bridge canonico | Integrazione predisposta ma non attivata | Non abilitare auth; verificare flusso di sessione in emulatori prima della migrazione |
| Collaboratori/inviti/ruoli | UI legacy e Firebase client | Membership service/UI inviti e policy backend | Backend e UI parziali, collegamento disattivato | Matrice ruolo-per-azione e test di autorizzazione; mantenere deny-by-default |
| Backup/export/import | Export legacy e guide | Adapter di sola lettura, report e quarantine | Analisi, non import | Definire regole per duplicati, conflitti, fonte autorevole e checkpoint di rollback |
| Formazione/qualifiche | Dati extra legacy | Riconoscimento legacy e quarantine; nessuna parità UI/core confermata | Migrazione non pronta | Inventario campi, validazione e test; mantenere record ambigui in quarantena |
| OCR/documenti/AI locale | Script bootstrap e reader/AI locali; asset dichiarati incompleti | Non è stata individuata una sostituzione Core completa | Legacy/feature limitata | Inventario moduli, asset e stato reale; mantenere offline e senza servizi remoti |
| Busta paga/cedolino | Calcoli e import legacy | Non individuato servizio Core equivalente completo | Legacy-only per ora | Isolare formule e parser, creare fixture e test di parità prima di portare UI |
| Condivisione/QR/notifiche | Funzioni runtime legacy | Non è stata verificata parità Core | Da inventariare | Catalogare modalità e permessi; non trasferire credenziali o dati sensibili nei link |
| Tema/accessibilità/UI mobile | UI legacy | Nessuna shell Core sostitutiva confermata | Legacy mantenuto | Portare design system e accessibilità dopo shell e navigazione |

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