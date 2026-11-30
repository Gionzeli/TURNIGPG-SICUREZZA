# Design PREPARE/COMMIT — ripristino legacy in sicurezza

Data: 2026-11-29
Stato: proposta tecnica, solo documentazione
Ambito: ripristino backup legacy; nessuna scrittura runtime o import DSM

## Obiettivo

Separare il ripristino in una fase senza effetti collaterali, che costruisce un piano verificabile, e una fase di applicazione protetta. Un backup parziale non deve cancellare o azzerare campi locali non rappresentati; un errore in qualsiasi punto deve lasciare lo stato identico al precedente.

## Contratto API proposto (non implementato)

- `prepareRestore({ rawJson, currentSnapshot, policy })`: pura; parse/validate, produce piano immutabile con manifest, conteggi, anomalie/quarantena, trasformazioni proposte e conflitti. Non accede a DOM, LocalStorage, IndexedDB, filesystem, rete o Firebase.
- `commitRestore({ plan, storeAdapter, confirmToken })`: mutazione solo dopo approvazione esplicita dell'utente; controlla schema/versione e fingerprint del piano, acquisisce snapshot profondo completo, applica in transazione o con journal e rollback, verifica lo stato finale.
- `undoRestore({ receipt, storeAdapter })`: ripristina la snapshot completa e verifica, non usa una copia parziale.
- `summarizeRestorePlan(plan)`: restituisce soltanto un report minimizzato e privo di payload, segreti e valori sensibili.

Queste firme sono illustrative e non autorizzano ancora l'implementazione.

## Invarianti P0

1. **Nessuna mutazione in PREPARE.** Un adapter spy deve dimostrare zero letture/scritture persistenti e zero chiamate esterne.
2. **Assenza non equivale a null/empty.** Ogni campo deve essere classificato come presente, presente-vuoto, assente, escluso o non valido. Per campi non presenti nel backup la policy predefinita è preservare il dato locale; eventuale sostituzione deve essere esplicita e confermata.
3. **Piano non modificabile.** PREPARE produce una copia congelata/serializzata e un fingerprint deterministico; COMMIT rifiuta piani cambiati o diventati obsoleti.
4. **Snapshot integrale.** L'undo/journal include ogni store e campo interessato, non solo params/profile/shifts o parte di extra. Include almeno skills, leavePayslip, storico e formazione separata se la policy decide di trattarli.
5. **Commit atomicità.** Preferire transazione nativa per store correlati. Se il backend non può transare tutti gli store, usare journal, applicazione staging, verifica e rollback completo; non mostrare lo stato nuovo prima del successo.
6. **Errore fail-closed.** Se rollback o verifica di rollback falliscono, marcare recovery-required, bloccare altre mutazioni e mostrare istruzioni di recupero minimizzate. Non dichiarare successo.
7. **No silent loss.** Record non validi, trasformati, duplicati o esclusi devono avere conteggio e motivazione; nessuna eliminazione/deduplicazione automatica senza regola approvata.
8. **Revisione esplicita.** COMMIT richiede conferma collegata a un fingerprint e a un riepilogo completo delle inclusioni/esclusioni.
9. **Provenienza.** Ogni valore importato conserva fonte, indice/ID di origine, versione schema e regola applicata; le deduzioni non devono essere presentate come fatti.
10. **Idempotenza.** Ripetere lo stesso piano non deve generare duplicati né cambiare i dati già applicati.

## Manifest di copertura

Versionare un manifest per formato backup e target, che elenchi:
- sezioni/chiavi riconosciute e tipo;
- store di destinazione;
- comportamento quando il campo manca, è vuoto o invalido;
- campi esclusi e motivo;
- trasformazioni, normalizzazioni e deduplicazione;
- provenienza e test fixture associati.

Il formato standard legacy attuale non deve essere presentato come backup completo: lo snapshot ferie/permessi, lo storico e la formazione separata non sono contenuti nell'export standard.

## Sequenza di test

- PREPARE: file vuoto, JSON malformato, schema sconosciuto, sezioni assenti/null/vuote, date impossibili, duplicati, record oltre limite, segreti nei payload; adapter spy conferma zero scritture.
- Pianificazione: sentinel univoci per ogni campo; compare inclusioni, esclusioni, preservazioni e trasformazioni.
- Commit: fingerprint mismatch, snapshot obsoleto, errore in ogni fase, storage quota/permission failure, errori di verifica.
- Rollback/undo: confronto deep-equal di tutti gli store con lo stato precedente; failure del rollback conduce a recovery-required.
- Idempotenza: applicazione ripetuta del piano produce lo stesso stato.
- Sicurezza: report e log non contengono raw records, PIN/hash/salt, note o payload sensibili.
- Integrazione: test sintetici nel workflow CI su storage isolato; niente account Firebase reale o dati personali.

## Gate

Questa specifica non implementa PREPARE/COMMIT, non autorizza importazioni, non attiva Firebase e non abilita la fusione. Il lavoro runtime deve iniziare soltanto dopo review di questo contratto e dopo un test harness isolato che dimostri le invarianti P0.
