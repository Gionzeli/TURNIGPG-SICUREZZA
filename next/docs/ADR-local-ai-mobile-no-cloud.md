# Decisione tecnica: AI locale per Turni GPG

## Obiettivo
Integrare un modello linguistico eseguito sul dispositivo, senza API a pagamento, senza chiavi segrete e senza inviare PDF o testo a servizi AI esterni. Gli originali e i dati confermati restano nell'archivio locale già esistente.

## Modello candidato
- Google Gemma 3 1B IT, variante quantizzata int4.
- Riferimento ufficiale Google: circa 529 MB per la variante int4 illustrata nel tutorial; la build effettiva può avere dimensioni diverse.
- Modello multilingue instruction-tuned, da valutare sui documenti italiani reali.
- Non si ripropongono Qwen, PaddleOCR o il precedente stack OCR contestato.

## Runtime: scelta da validare
La PWA richiede un runtime browser, non una libreria esclusivamente nativa:
- Valutare prima MediaPipe LLM Inference per Web, verificando la disponibilità effettiva della build web e la compatibilità con il modello Gemma 3 1B.
- Valutare WebLLM/WebGPU come alternativa solo se il modello Gemma scelto è effettivamente disponibile in formato MLC compatibile.
- LiteRT-LM/MediaPipe nativo è un percorso distinto: può essere usato in app Android/iOS native, ma non va considerato automaticamente integrabile nella PWA GitHub Pages.

## Flusso applicativo previsto
1. Il browser legge il PDF localmente con il parser già presente.
2. Il modello riceve solo il testo estratto, in segmenti per pagina; il PDF originale non viene trasmesso.
3. Il modello restituisce esclusivamente JSON conforme a uno schema versionato per turni e cedolini.
4. Il parser valida tipi, unità, date, importi e riferimenti alle righe originali.
5. Le regole deterministiche esistenti calcolano e confrontano ore, notti, straordinari, domeniche e importi.
6. Nessun dato viene confermato o salvato senza revisione dell'utente; archivio e backup restano locali.

## Compatibilità e condizioni di attivazione
- Rilevare il supporto runtime/WebGPU e la memoria disponibile prima di proporre il download.
- Primo download del modello solo su Wi-Fi, mostrando dimensione e spazio richiesto.
- Conservare il modello nella cache persistente del browser quando supportato; mostrare lo stato del modello.
- Se runtime o memoria non sono sufficienti, disattivare l'AI locale senza bloccare lettura PDF, archivio e controlli deterministici.
- Verificare separatamente Android Chrome e iOS Safari; il supporto dichiarato di una piattaforma non equivale a compatibilità garantita su ogni dispositivo.
- Evitare dipendenze da header COOP/COEP non configurabili su GitHub Pages. Se il runtime li richiede, non procedere senza soluzione compatibile con hosting statico.
- Durante l'inferenza, nessuna richiesta di rete deve contenere testo del documento o dati personali. Le sole richieste ammesse sono il download iniziale del runtime/modello e gli aggiornamenti esplicitamente autorizzati.

## Criteri di accettazione
- Download modello una tantum, poi esecuzione offline verificata.
- Test con campioni Securpol e G4, senza confrontare documenti appartenenti a lavoratori diversi.
- Ogni campo AI deve includere pagina e breve estratto di origine; campi ambigui restano non confermati.
- Verifica di qualità, memoria, tempi e batteria su dispositivi reali Android e iPhone.
- Nessuna modifica alla PWA pubblicata finché build, test automatici e prove reali non sono superati.

## Limiti noti
Un modello da circa mezzo gigabyte non è adatto a tutti i telefoni. Un modello da 1B parametri può essere meno affidabile dei servizi AI più grandi; perciò l'AI propone estrazioni, ma non decide paghe o calcoli. La compatibilità iOS/Android della PWA deve essere misurata, non presunta.

## Fonti tecniche
- Google Gemma 3 1B su mobile e web: https://developers.googleblog.com/gemma-3-on-mobile-and-web-with-google-ai-edge/
- Google LiteRT GenAI: https://developers.google.com/edge/litert/genai/overview
- Google MediaPipe LLM Inference: https://ai.google.dev/edge/mediapipe/solutions/genai/llm_inference
- WebLLM FAQ/browser support: https://webllm.io/docs/faq/
- Modello LiteRT Gemma 3 1B IT: https://huggingface.co/litert-community/Gemma3-1B-IT
