# Piano di validazione senza perdita — migrazione Legacy → DSM Core

Data: 2026-11-29  
Stato: proposta tecnica e test plan; nessuna modifica runtime.

## Scopo

Rendere verificabile ogni trasformazione eseguita dall'adapter prima che esista un importatore. L'anteprima deve rappresentare l'intero input, non soltanto la parte accettata. Ogni elemento deve avere un esito esplicito e riconducibile alla propria posizione nella fonte.

## Contratto di validazione proposto

Per ogni sezione e record sorgente, produrre un esito con:

- `sourceId`: identificatore della fonte (mai derivato da dati personali);
- `section`: sezione sorgente;
- `sourceIndex`: indice originale, quando applicabile;
- `status`: `ready`, `needs-confirmation`, `quarantined` oppure `excluded`;
- `reasonCodes`: codici stabili e non contenenti valori personali;
- `transformations`: elenco delle trasformazioni proposte, con campo e regola applicata;
- `targetPreview`: solo i campi allowlist destinati a Core.

Il valore originale completo non va duplicato nel report generale: se necessario per la revisione, resta nella fonte locale selezionata o in un contenitore di quarantena separato, minimizzato e non persistito automaticamente. Il report aggregato deve includere conteggi di input, ready, confirmation, quarantine ed excluded per ciascuna sezione. Deve valere sempre:

`inputCount = readyCount + confirmationCount + quarantineCount + excludedCount`

Gli elementi oltre i limiti di elaborazione non possono essere ignorati: l'intera sezione va marcata `incomplete` oppure il file va rifiutato, indicando il conteggio non elaborato. Nessun report può mostrare `ready` se la copertura della sezione è incompleta.

## Regole di validazione da definire

### Date

- Validare il calendario reale (giorni per mese e anni bisestili), non solo il formato ISO.
- Gestire gli anni 0001–0099 senza conversioni locali/UTC che li reinterpretino.
- Distinguere campo assente, stringa vuota e data malformata.
- Per data rilascio/scadenza, verificare la coerenza temporale secondo regole esplicite; non inventare una data mancante.
- Una data impossibile porta il record in quarantena, non viene convertita in stringa vuota.

### Quantità e ore

- Accettare solo numeri finiti nel dominio previsto.
- Non convertire `-1`, stringhe arbitrarie, `NaN` o infinito in zero.
- Non applicare clamp o arrotondamenti invisibili. Una correzione proposta richiede conferma e deve essere mostrata.
- Definire unità, precisione e massimi di dominio prima di fissare limiti applicativi.

### Testo e identificativi

- Se il testo supera il limite Core, non tagliarlo silenziosamente.
- Identificare collisioni che derivano da normalizzazione o troncamento.
- Gli ID generati devono essere stabili per la stessa fonte e record, ma non possono diventare prova di identità o titolarità.
- Tipi e categorie fuori allowlist devono essere messi in quarantena, non riclassificati implicitamente in `Altro`.

### Sezioni e versioni

- Manifest versionato per ogni formato, con sezioni richieste, opzionali, escluse e sconosciute.
- Una sezione assente non equivale a una sezione vuota.
- I campi sconosciuti generano un avviso di copertura; se possono contenere dati non mappati, il file non è dichiarato completo.
- Il limite di dimensione/numero record deve causare rifiuto o esito incompleto esplicito.

## Casi di test

| ID | Input sintetico | Asserzioni obbligatorie |
|---|---|---|
| MIG-VAL-001 | 13 modelli e 201 qualifiche | Conteggi esatti; nessun record perso senza esito; report incompleto o rifiuto se esiste limite |
| MIG-VAL-002 | Date 2024-02-29, 2025-02-29, 2026-02-30, 2026-04-31 | Solo date reali accettate; impossibili in quarantena |
| MIG-VAL-003 | Date anno 0001, 0099, 0100 e 2000 | Round-trip invariato; nessuno shift di secolo/fuso |
| MIG-VAL-004 | Ore -1, "otto", NaN, Infinity, 0, limite, limite+1 | Nessuna conversione silenziosa; status e reason code corretti |
| MIG-VAL-005 | Titolo/ente/note al limite e oltre il limite | Nessun taglio silenzioso; trasformazione esplicita o quarantena |
| MIG-VAL-006 | Due ID distinti che collidono dopo normalizzazione | Collisione rilevata; nessun merge/dedupe automatico |
| MIG-VAL-007 | Tipo qualifica non previsto | Quarantena, non fallback automatico ad Altro |
| MIG-VAL-008 | Campo assente vs null vs stringa vuota vs zero | Semantica distinta e coperta per ogni campo |
| MIG-VAL-009 | Chiavi top-level e campi extra sconosciuti | Warning e copertura non completa; nessun campo perso silenziosamente |
| MIG-VAL-010 | Sezione extra assente, vuota, malformata | Stati distinti; nessun reset implicito |
| MIG-VAL-011 | Conteggio per ogni sezione con record misti | Equazione dei conteggi rispettata; ogni sourceIndex compare una sola volta |
| MIG-VAL-012 | File oltre dimensione e numero record consentiti | Rifiuto controllato o stato incomplete, mai anteprima parziale presentata come completa |
| MIG-VAL-013 | Testo potenzialmente personale in note e warning | Nessun valore grezzo nei log/report aggregati |
| MIG-VAL-014 | Stessa fixture analizzata due volte | Risultato deterministico, senza scritture né effetti collaterali |

## Sequenza tecnica sicura

1. Aggiungere test unitari all'adapter attuale che documentino il comportamento esistente, marcando i casi di perdita come test attesi a fallire solo dopo aver concordato il nuovo contratto.
2. Introdurre validator puri e riusabili per data, quantità e testo; nessun accesso a storage o Firebase.
3. Aggiungere esiti per record e conteggi per sezione; mantenere l'adapter in sola lettura.
4. Aggiornare la UI di anteprima per mostrare incompletezza e trasformazioni senza mostrare contenuti personali non necessari.
5. Integrare i casi nel workflow browser/Playwright e richiedere CI verde ripetibile.
6. Solo dopo, definire mapping canonico e piano transazionale di importazione, separato dalla fase di analisi.

## Criteri di uscita

- Tutti i test MIG-VAL-001…014 superati.
- Nessun record senza esito.
- Nessuna normalizzazione distruttiva non dichiarata.
- Nessun report che dichiari completa una sezione troncata o parzialmente analizzata.
- Nessuna scrittura su IndexedDB, LocalStorage, Firestore o Firebase durante l'analisi.
- Revisione del mapping e approvazione esplicita prima di qualsiasi importazione.

Questo piano non autorizza la migrazione, il collegamento dell'autenticazione canonica, la fusione o il cutover.
