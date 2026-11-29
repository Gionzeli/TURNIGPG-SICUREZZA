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
