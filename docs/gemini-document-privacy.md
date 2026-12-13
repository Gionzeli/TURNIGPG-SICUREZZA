# Privacy della lettura documenti con Gemini

## Motore e percorso dati

- I lettori PDF/OCR operativi per turni e cedolini sono preesistenti e fuori ambito: non vanno modificati, sostituiti, instradati a Gemini né sottoposti a nuove chiamate cloud.
- Gemini è riservato esclusivamente alla fase 2: consulente del lavoro HV17, interpretazione normativa/contrattuale e spiegazioni. Non deve importare, leggere, riscrivere o salvare i PDF turni/cedolini già gestiti dai lettori.
- Il modulo `firebase-ai-reader.js` contiene una vecchia capacità di lettura documentale Gemini; non collegarla ai flussi turni/cedolini e non riutilizzarla per il consulente. La nuova esperienza fase 2 dovrà essere un'interfaccia separata, basata su domande e regole/versioni ufficiali, senza modificare i lettori protetti.
- Non è ancora implementata una UI separata per il consulente Gemini né un flusso di upload documentale privacy-redacted. Nessun oscuramento automatico è da considerare operativo.

## Piano gratuito e limiti

- Il provider è Gemini Developer API, non Vertex AI / Agent Platform.
- Il modello operativo è fissato a gemini-3.8-flash; il livello di ragionamento è LOW.
- Il progetto resta sul piano Firebase Spark senza collegare un account di fatturazione. Non viene attivato un fallback a modelli o provider a pagamento.
- Una sola richiesta e un solo file per importazione. Limite locale file: 12 MB, per mantenere la richiesta inline sotto il limite complessivo documentato di 20 MB, considerando l'espansione Base64.
- Il PDF viene elaborato da Gemini pagina per pagina. Documenti lunghi o pesanti possono richiedere più tempo o superare le quote.
- Le quote RPM, TPM e RPD sono assegnate al progetto, possono variare e vanno verificate in Google AI Studio. Un errore 429 viene mostrato come limite quota/capacità; l'app non effettua cicli di retry e non cambia modello.
- Il livello gratuito Gemini Developer API può utilizzare i contenuti inviati per migliorare i prodotti Google. Non inviare documenti senza autorizzazione e senza aver informato l'interessato.

## Firebase e altri dati

Firebase continua a gestire autenticazione, membership e le altre funzioni configurate nell'app. Questa informativa riguarda il percorso di lettura documenti e non certifica la conformità legale complessiva né modifica automaticamente gli altri flussi Firebase.

## Regola di rilascio

Non dichiarare attivo il consulente Gemini finché non sono completati e provati i seguenti passaggi:
1. separazione UI e API dal lettore turni/cedolini;
2. corpus/versionamento fonti HV17 e riferimenti normativi, con date di efficacia e fonti;
3. Gemini risponde solo su quesiti di consulenza, espone fonti e segnala quando non può verificare;
4. nessun accesso automatico ai PDF operativi o ai dati personali del lavoratore;
5. gestione esplicita quote/errori Google e nessun provider a pagamento;
6. informativa, consenso e test Android/iPhone.
