# Decisione tecnica: AI locale per Turni GPG

## Obiettivo e vincoli
Integrare un modello linguistico eseguito sul dispositivo, senza API AI a pagamento, senza server da gestire e senza inviare PDF o testo a servizi AI esterni. Gli originali e i dati confermati restano nell'archivio locale già esistente. La PWA deve restare utilizzabile anche quando l'AI non è supportata.

## Esito della verifica dei runtime (8 dicembre 2026)

### MediaPipe LLM Inference Web
- Google dichiara l'API LLM Inference in modalità maintenance-only e raccomanda LiteRT-LM per i nuovi progetti.
- L'esempio web ufficiale richiede WebGPU e cita Chrome su macOS/Windows come browser di esempio.
- Non è quindi la base scelta per una nuova integrazione.

### LiteRT-LM Web
- È il percorso attuale di Google per LLM in JavaScript/Web, ma la guida lo marca ancora Early Preview.
- Richiede WebGPU nel browser.
- La raccolta ufficiale dei modelli Web documenta Gemma 4 E2B/E4B e modelli più grandi; non documenta Gemma 3 1B IT come modello Web supportato.
- Il modello browser Gemma 4 E2B pubblicato per LiteRT-LM è indicato a circa 2,34 GB su disco (oltre 2 GB): troppo oneroso da imporre come download predefinito su telefoni con memoria o spazio limitati. I benchmark web pubblicati sono su MacBook Pro M4 Max con memoria elevata e non certificano telefoni.
- La compatibilità iOS Safari va verificata sulla versione esatta del pacchetto e del dispositivo. Un problema JSPI segnalato per Safari/WebKit è stato chiuso dagli sviluppatori come corretto in LiteRT-LM 0.14.0; non basta però questa correzione per certificare la PWA su tutti gli iPhone.
- L'API consente in linea di principio di caricare un modello da URL, Blob o File; questo permette di progettare un download iniziale e una cache locale, ma persistenza e funzionamento offline vanno provati nel browser reale.

### Decisione sul modello
- Gemma 3 1B IT int4 (circa 529 MB nel tutorial Google) resta solo un candidato di ricerca: non va collegato al runtime Web finché non esiste una build Web ufficialmente compatibile e verificata.
- Non adottare automaticamente Gemma 4 E2B: la build browser considerata nella diagnostica pesa circa 2,34 GB decimali (2,18 GiB), quindi è troppo pesante come download predefinito su telefoni.
- Prima di selezionare un modello, confrontare i modelli effettivamente presenti nella raccolta LiteRT-LM Web, le licenze, la dimensione reale e i requisiti hardware.
- Non riproporre Qwen, PaddleOCR o il precedente stack OCR contestato.

## Flusso applicativo previsto
1. Il browser legge il PDF localmente con il parser già presente.
2. Il modello riceve solo il testo estratto, in segmenti per pagina; il PDF originale non viene trasmesso.
3. Il modello restituisce esclusivamente JSON conforme a uno schema versionato per turni e cedolini.
4. Il parser valida tipi, unità, date, importi e riferimenti alle righe originali.
5. Le regole deterministiche esistenti calcolano e confrontano ore, notti, straordinari, domeniche e importi.
6. Nessun dato viene confermato o salvato senza revisione dell'utente; archivio e backup restano locali.

## Nuovo candidato OCR browser individuato (non ancora adottato)
- Il progetto ufficiale PaddleOCR pubblica `@paddleocr/paddleocr-js` (0.4.2), un SDK browser che esegue inferenza lato client con ONNX Runtime Web e OpenCV.js; la documentazione ufficiale descrive PP-OCRv5 e la lingua italiana.
- La documentazione SDK segnala responsabilità lato hosting per WASM multithread/WebGPU e worker; l'uso single-thread WASM evita di dipendere da COOP/COEP, ma può essere più lento.
- La documentazione community più recente descrive PP-OCRv6 small (circa 31,2 MB) e tiny (circa 6,3 MB), ma non è ancora una conferma sufficiente per inserirlo in produzione.
- È un candidato diverso dal vecchio bundle Paddle installato manualmente: il SDK gestisce runtime e risorse, ma vanno verificati URL/CORS dei modelli, caching offline, memoria e iPhone Safari.
- Non è stato aggiunto al progetto e non sostituisce la decisione di tenere disattivato il vecchio OCR. Prima serve una prova isolata, con asset fissati/versionati e test sui documenti Securpol/G4.

## Limite documenti fotografati/scansionati
Gemma 4 E2B è un modello testuale: non legge direttamente le immagini delle pagine. Per i PDF scansionati o le foto serve un componente OCR/visione separato, da valutare senza riattivare alla cieca il vecchio stack che ha dato problemi. Finché questo componente non è verificato, l'app deve dichiarare quando il PDF non contiene testo leggibile e non inventare campi.

## Compatibilità e condizioni di attivazione
- Rilevare WebGPU, memoria disponibile, spazio libero e versione runtime prima di proporre il download.
- Primo download del modello solo su Wi-Fi, mostrando dimensione e spazio richiesto.
- Conservare il modello nella cache persistente del browser quando supportato; mostrare lo stato del modello.
- Se runtime o memoria non sono sufficienti, disattivare l'AI locale senza bloccare lettura PDF, archivio e controlli deterministici.
- Verificare separatamente Android Chrome e iOS Safari su dispositivi reali; il supporto teorico WebGPU non equivale a compatibilità garantita su ogni dispositivo.
- Evitare dipendenze da header COOP/COEP non configurabili su GitHub Pages. Se il runtime scelto li richiede, non procedere senza soluzione compatibile con hosting statico.
- Durante l'inferenza, nessuna richiesta di rete deve contenere testo del documento o dati personali. Le sole richieste ammesse sono il download iniziale del runtime/modello e gli aggiornamenti esplicitamente autorizzati.

## Criteri di accettazione
- Modello scaricato una volta, poi inferenza offline verificata dopo riavvio del browser e modalità aereo.
- Test con campioni Securpol e G4, senza confrontare documenti appartenenti a lavoratori diversi.
- Ogni campo AI deve includere pagina e breve estratto di origine; campi ambigui restano non confermati.
- Verifica di qualità, memoria, tempi, batteria e persistenza su dispositivi reali Android e iPhone.
- Nessuna modifica alla PWA pubblicata finché build, test automatici e prove reali non sono superati.

## Stato
È stato aggiunto un controllo locale preliminare del browser (contesto sicuro, WebGPU e stima dello spazio): è solo diagnostica, non scarica modelli e non prova l'inferenza. Runtime e modello definitivi NON ancora selezionati. Il vecchio endpoint AI cloud, la relativa interfaccia di consenso e il codice di estrazione cloud sono stati rimossi dal ramo locale. È stato rimosso anche il vecchio fallback OCR Tesseract dal lettore PWA e dal lettore API, insieme alle dipendenze dedicate: il lettore estrae solo testo PDF selezionabile e segnala le pagine senza testo; non avvia più OCR legacy. Non dichiarare l'AI pronta e non attivare un nuovo flusso AI prima di avere superato i criteri di accettazione. La PWA pubblicata resta invariata.

## Fonti tecniche
- LiteRT-LM Web API e modelli supportati: https://developers.google.com/edge/litert-lm/js
- LiteRT browser requirements (Chrome 113+, Safari 17.4+, WebGPU): https://developers.google.com/edge/litert/overview
- LiteRT-LM overview e stato SDK: https://developers.google.com/edge/litert-lm/overview
- Gemma 4 E2B modello e dettagli: https://developers.google.com/edge/litert-lm/models/gemma-4
- PaddleOCR.js browser SDK ufficiale: https://www.paddleocr.ai/latest/en/version3.x/inference_deployment/cross_platform/browser.html
- PaddleOCR PP-OCRv5 lingue supportate (incluso italiano): https://www.paddleocr.ai/latest/en/version3.x/pipeline_usage/OCR.html
- MediaPipe LLM Inference maintenance-only: https://developers.google.com/edge/mediapipe/solutions/genai/llm_inference
- MediaPipe Web sample e prerequisiti WebGPU: https://github.com/google-ai-edge/mediapipe-samples/blob/main/examples/llm_inference/js/README.md
- Gemma 3 1B su mobile e web: https://developers.googleblog.com/gemma-3-on-mobile-and-web-with-google-ai-edge/
- LiteRT-LM Safari JSPI compatibility issue (closed as fixed in 0.14.0): https://github.com/google-ai-edge/LiteRT-LM/issues/2616
