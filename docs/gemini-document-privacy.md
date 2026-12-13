# Privacy della lettura documenti con Gemini

## Motore e percorso dati

- Cedolini e turni vengono letti esclusivamente da Gemini Developer API tramite Firebase AI Logic (GoogleAIBackend).
- Non viene caricato né eseguito alcun motore di lettura locale, modello ONNX o runtime di inferenza sul dispositivo.
- Il flusso attualmente attivo nell'interfaccia resta il lettore locale protetto: la nuova pipeline Gemini non è ancora collegata ai pulsanti di importazione.
- `gemini-document-input.js` introduce una preparazione locale per PDF: rasterizzazione pagina per pagina, OCR locale italiano, oscuramento delle righe riconosciute come dati personali, rimozione dei metadati tramite esportazione PNG e rilevamento dei codici QR/barcode quando il browser lo supporta.
- Se una pagina contiene immagini e il browser non può verificare QR/barcode, oppure l'OCR non fornisce testo sufficiente, la preparazione si interrompe e il documento non viene inviato.
- La preparazione richiede inoltre una revisione visiva esplicita di tutte le pagine; la conferma è un passaggio separato (`confirmGeminiRedactionReview`). L'interfaccia di anteprima/revisione deve ancora essere implementata.
- `firebase-ai-reader.js` ora rifiuta il PDF originale e accetta esclusivamente pagine PNG prodotte dalla pipeline locale e registrate come verificate. Il controllo impedisce l'invio accidentale del Blob originale da questo modulo.
- La rilevazione automatica non può garantire da sola di individuare ogni firma manoscritta o ogni dato personale non etichettato: la revisione visiva è obbligatoria. Fino a quando la UI non mostra tutte le pagine oscurate e non raccoglie la conferma, Gemini non è utilizzabile dall'app.
- La risposta Gemini deve essere JSON; l'integrazione successiva dovrà confrontarla con OCR locale, mostrare differenze e salvare soltanto dopo conferma.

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

Non dichiarare la lettura Gemini attiva finché non sono completati e provati con PDF reali autorizzati di cedolino e turni tutti i passaggi:
1. anteprima di tutte le pagine rasterizzate e oscurate localmente;
2. controllo QR/barcode e richiesta di revisione umana per firme o dati personali residui;
3. blocco certo dell'invio se la protezione non è verificata;
4. chiamata Gemini con sole pagine PNG protette, mai con il PDF originale;
5. confronto campo per campo tra OCR locale e Gemini, con conflitti evidenziati e senza sovrascritture silenziose;
6. gestione esplicita degli errori/quota Google e nessun provider a pagamento;
7. anteprima e conferma prima del salvataggio;
8. test Android e iPhone, inclusi PDF testuali e scansioni.
