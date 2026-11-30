# Avvio fusione applicazioni — inventario iniziale

Branch di lavoro autorizzato: `codex/employee-shift-date-range-query`
Commit di riferimento iniziale: `a7528ee38ec0183c3fd8ce4d245e63705e08cf18`

## Stato rilevato

Il repository contiene un'app PWA principale (entry point `index.html`) e un nucleo DSM Core modulare in `src/`. Nell'albero del repository non è stata individuata una seconda app autonoma con un proprio entry point `index.html`; l'ipotesi di fusione tra due app va quindi confermata identificando la seconda fonte (repository, export o progetto esterno).

## App attuale / runtime legacy

- Entry point: `index.html`
- UI, turni/calendario e calcolo: runtime legacy contenuto nell'entry point e script associati
- Firebase client/UI: `firebase-client.js`, `firebase-ui.js`, `firebase-ui-v3-13.js`
- Offline/PWA: `sw.js`, manifest e aggiornamenti
- AI/OCR locali: `local-ai-bootstrap.js`, `local-deepseek.js`, `local-qwen.js`, `local-reader.js`, `local-learning.js`
- Export/import e backup: flussi legacy e guida `LEGACY-EXPORT-GUIDE.md`

## Nucleo DSM Core già presente

- `src/core/database/`: database/schema/transazioni e sessione
- `src/core/account/`: contesto account, guard e lifecycle
- `src/core/repositories/`: profili, turni, assenze, storico, settings, migration jobs e quarantine
- `src/core/services/`: validazione, profili, turni, assenze, storico
- `src/adapters/firebase/`: adapter autenticazione e rinnovo sessione
- `src/ui/`: composizione DSM, bridge account canonico, bootstrap, inviti, storico e pagina migrazione legacy

Il documento `DSM-CORE-IMPLEMENTATION.md` descrive esplicitamente il core come preliminare e non ancora sostitutivo del runtime legacy.

## Direzione della fusione

1. **Target**: consolidare il runtime UI e le funzioni esistenti sull'architettura DSM Core, senza perdere feature.
2. **Inventario funzionale**: enumerare schermate, funzioni, dati, import/export, login, modalità offline e collaboratori.
3. **Matrice di corrispondenza**: per ogni funzione indicare legacy, core, gap, fonte dati, test e decisione (mantenere, migrare, sostituire, eliminare solo dopo verifica).
4. **Strato di integrazione**: collegare progressivamente UI ai servizi/repository core con feature flag e percorsi reversibili.
5. **Migrazione dati**: export e riconciliazione read-only; deduplicazione/quarantena; nessuna importazione o cancellazione automatica.
6. **Test di parità**: confrontare calcoli e workflow tra legacy e core su fixture sintetiche; verificare regressioni.
7. **Cutover**: solo dopo copertura funzionale, test e autorizzazione esplicita, pianificare transizione con rollback.

## Primo blocco di lavoro

La prima attività implementativa deve essere una matrice di parità delle funzioni legacy/core e l'identificazione della seconda app sorgente. In parallelo, si può preparare un piccolo collegamento di UI al core su un percorso isolato e reversibile, ma non sostituire l'entry point né attivare l'autenticazione canonica.

## Vincoli di sicurezza e rilascio

- Restare sul branch autorizzato.
- Nessuna modifica a `main`, nessun merge, deploy o pubblicazione.
- Nessuna attivazione dell'autenticazione canonica.
- Usare fixture sintetiche ed emulatori; niente credenziali reali.
- Non importare, sovrascrivere o cancellare dati dell'utente durante l'inventario.


## Inventario funzionale verificato — aggiornamento 2026-11-29

### Runtime legacy (entry point `index.html`)

La navigazione principale espone Turni, Busta paga, Skill, DSM, Aggiornamenti e, in base all'accesso, Collaboratori/Condividi e Accesso. Nell'entry point sono presenti inoltre:
- calendario mensile, registrazione/modifica/eliminazione turni, riepiloghi e dettaglio ore per categoria;
- calcolo paga/forecast, parametri personali, profilo contrattuale, dizionario delle voci cedolino e valori mensili;
- skill/corsi/qualifiche e promemoria scadenze;
- lettura locale di cedolini, turni e formazione, con OCR e parser; i runtime/modelli non inclusi restano non disponibili e non devono essere sostituiti da servizi remoti;
- backup cifrato, export JSON senza password, CSV e ripristino;
- autenticazione e gestione collaboratori legacy, richieste, periodi di accesso e condivisione;
- PWA/offline, aggiornamenti e stampa/PDF.

Questa è una ricognizione del codice dell'entry point, non una certificazione che ogni funzione sia operativa in ogni build o dispositivo. In particolare l'assenza degli asset OCR/AI è dichiarata nella documentazione e blocca la lettura automatica in modalità fail-closed.

### DSM Core / UI attualmente individuati

- Servizi/repository Core: profili, turni, assenze, cronologia, impostazioni primitive, migration jobs e quarantine.
- UI Core: composizione sessione, pagina turni, pagina cronologia con CSV, anteprima migrazione legacy read-only, bridge account canonico e inviti membership.
- La pagina di migrazione analizza backup JSON in memoria e non importa automaticamente.
- Il bridge canonico espone al collaboratore il proprio profilo lavorativo e i propri turni; il bootstrap Firebase è condizionato dal flag `TURNI_DSM_CANONICAL_AUTH_ENABLED`, che resta disattivato.
- La pagina Skill, il calcolo paga completo, il calendario mensile legacy, la gestione backup/ripristino, la condivisione legacy e gli strumenti OCR non hanno ancora una UI Core sostitutiva completa attestata nell'albero `src/ui`.

### Gap prioritari di parità

| Area legacy | Stato Core rilevato | Gap prima della sostituzione |
|---|---|---|
| Turni e calendario | Servizio turni, pagina turni isolata e bridge self-service | Parità calendario mensile, riepiloghi e workflow; test comparativi su casi limite |
| Busta paga | Profilo e parametri base nel Core; D-02 compensi canonici non esposti | Motore paga/forecast, voci, periodi, unità e confronto numerico |
| Skill/formazione | Riconoscimento legacy e quarantine nell'adapter; nessuna pagina Core completa | Repository/servizio/UI, scadenze, provenienza e privacy |
| OCR documenti | Runtime legacy locale dichiarato ma asset mancanti; nessun percorso Core equivalente | Bundle asset verificato, licenze, test offline e revisione parser |
| Backup/import | Ispezione e riconciliazione read-only | Piano import esplicito, mapping, deduplica, quarantine, rollback e consenso |
| Collaboratori/accesso | Bridge canonico e inviti predisposti, flag auth spento | Ruoli/scope, lifecycle e migrazione senza sovrapporre policy legacy e canonica |
| Cronologia | HistoryService, UI e CSV locale | Parità eventi, retention e confine tra export locale e D-06/D-07 |
| PWA/offline | PWA legacy; Core IndexedDB isolato | Cache/versioning, transizioni lifecycle, offline e aggiornamento senza perdita dati |

### Criterio di completamento

Non dichiarare una funzione migrata sulla sola presenza di un repository o servizio. Per ogni riga servono: contratto dati canonico, UI sostitutiva, comportamento comparabile su fixture sintetiche, test di regressione, percorso di rollback e decisione esplicita sul dato legacy. Nessuna feature legacy va rimossa finché la relativa parità non è verificata.

La seconda applicazione autonoma non è contenuta in questo repository: l'inventario non può attestare la fusione app-to-app finché non viene identificato il secondo repository o fornito un export sorgente.
