# Modello dati e logica del Consulente

## Obiettivo

Il Consulente deve essere un verificatore leggibile per lavoratori che non conoscono il cedolino. Deve mostrare poche informazioni essenziali, spiegando in linguaggio semplice se il mese è coerente o dove serve un controllo. Non deve esporre decine di schede di calcolo né chiedere ripetutamente dati già presenti nei documenti.

## Flusso delle fonti

1. Recuperare dall'archivio locale già esistente i turni, gli statini presenze e i cedolini.
2. Riutilizzare i dati estratti dai lettori esistenti senza riscrivere o alterare i lettori.
3. Associare documenti e dati al mese di competenza, distinguendo data del documento, periodo lavorato e data di pagamento.
4. Applicare solo regole il cui ambito, decorrenza e condizioni sono soddisfatti.
5. Conservare separatamente valore letto, valore calcolato, fonte, affidabilità e motivazione.
6. Se un dato manca o è ambiguo, non inventarlo: indicare esattamente il dato mancante.

## Riconciliazione dei documenti

- Turni: segmenti data/orario/postazione, inclusi più servizi nello stesso giorno e attraversamento mezzanotte.
- Statino: presenze/assenze ufficiali, causali e ore.
- Cedolino: competenze, trattenute, imponibili, totali ufficiali, ratei e saldi.
- Confrontare prima turni e statino; poi statino e cedolino; infine applicare le regole contrattuali e fiscali.
- Evitare doppi conteggi quando un turno compare sia nel calendario manuale sia in un PDF archiviato.
- Una voce di cedolino non prova da sola la data o la causale di un turno/riposo.

## Gerarchia di certezza

- **Verificato:** documento fonte e regola applicabile concordano.
- **Da controllare:** possibile discrepanza, manca una prova o un dato.
- **Non calcolabile:** manca un parametro essenziale o l'ambito della regola non è certo.
- **Nessuna anomalia:** le verifiche possibili sono state completate e non emergono differenze.

Non usare “errore del datore” o “credito certo” se la prova non è completa. Un importo superiore al riferimento non è automaticamente una perdita per il lavoratore.

## Riconciliazione contabile

Il totale lordo/competenze, totale trattenute e netto devono provenire dalle rispettive etichette e colonne ufficiali del cedolino. Non sommare indiscriminatamente le righe perché possono esserci imponibili, subtotali e dati statistici. Non usare fallback da colonna competenze a trattenute o viceversa. Se il totale ufficiale non è leggibile con corrispondenza univoca, mostrare “non riconosciuto” e non inventare.

## Dashboard essenziale

Ordine consigliato:
1. Esito del mese: verificato / 1 controllo necessario / documenti incompleti.
2. Totali ufficiali cedolino: lordo, trattenute, netto (solo se riconosciuti).
3. Turni e presenze: giornate/ore confrontate e differenze reali.
4. Anomalie essenziali: ore/giornate, maggiorazioni, ferie, buoni pasto, riposi, ratei.
5. Progressivo mese: stima maturata fino alla data, separando lordo certo, voci variabili confermate e importi ancora stimati. Non chiamare “netto previsto” un calcolo privo di imponibili e dati fiscali annuali.
6. Azione: spiegazione semplice e bozza email solo quando esiste una discrepanza documentata.

## Progressivo giornaliero

- Aggiornare le ore e le causali dopo ogni turno confermato.
- Distinguere retribuzione fissa maturata, variabili già maturate e variabili non ancora verificate.
- Usare divisore 173 solo per le voci cui si applica; non convertire ore in euro con una paga base sbagliata.
- Per il netto progressivo usare una stima dichiarata, non un importo certo, salvo che il cedolino fornisca basi fiscali e contributive complete.
- Mostrare quanto manca al riferimento contrattuale solo se il riferimento è definito e comparabile.

## Privacy e tecnologia

- Il normale flusso documentale resta locale e riutilizza l'archivio già esistente.
- Gemini è escluso dal flusso del Consulente e non è il motore primario né secondario.
- Non inviare documenti personali a servizi esterni.
- Nell'archivio contrattuale conservare soltanto norme e dati generali, mai documenti o identificativi personali.
