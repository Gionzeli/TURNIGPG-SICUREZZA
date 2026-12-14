# Privacy della lettura documenti con Gemini

## Motore e percorso dati

- Cedolini e turni vengono letti esclusivamente da Gemini Developer API tramite Firebase AI Logic (GoogleAIBackend).
- Non viene caricato né eseguito alcun motore di lettura locale, modello ONNX o runtime di inferenza sul dispositivo.
- L'app invia direttamente a Google un PDF, JPG, PNG o WEBP originale, solo dopo consenso esplicito.
- Prima dell'invio il codice controlla formato e dimensione; non esegue oscuramento, anonimizzazione o rimozione dei metadati.
- Gemini riceve istruzioni per ignorare nomi, cognomi, codici fiscali, matricole, IBAN, indirizzi, recapiti, firme e identificativi. Questa istruzione non oscura i dati e non garantisce che il servizio non li tratti: i dati visibili nel documento vengono trasmessi.
- La risposta deve essere JSON. L'app normalizza e valida i campi, mostra un'anteprima e salva soltanto dopo conferma.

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

Non dichiarare la lettura funzionante finché non è stata provata con PDF reali autorizzati di cedolino e turni, verificando:
1. avvio della chiamata Gemini;
2. gestione visibile degli errori Firebase/Google, senza timeout generici che nascondono il motivo;
3. JSON valido e campi verificati;
4. anteprima e conferma prima del salvataggio;
5. assenza di chiamate a motori locali o provider a pagamento.


## Blocco preventivo attivo nel branch di sviluppo

Dal commit aa3dba8194e3a35aa97c56219281df10eb30dedd, `prepareGeminiInput` rifiuta l'invio di qualsiasi documento finché l'oscuramento locale non sarà implementato e verificato. Il blocco è intenzionale: non è una funzione di anonimizzazione e non rende Gemini disponibile; impedisce soltanto che il PDF originale venga trasmesso fingendo che sia protetto. La riattivazione richiede una pipeline che produca una copia raster/PDF con oscuramenti irreversibili verificati, conservando il layout, e test su PDF autorizzati.
