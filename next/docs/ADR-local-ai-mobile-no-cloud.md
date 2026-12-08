# Decisione tecnica: AI locale per Turni GPG

## Obiettivo
Integrare un modello linguistico eseguito sul dispositivo, senza API a pagamento, senza chiavi segrete e senza inviare PDF o testo a servizi AI esterni. Gli originali e i dati confermati restano nell'archivio locale già esistente.

## Candidato iniziale da valutare
- Modello: Google Gemma 3 1B IT, quantizzato 4-bit.
- Runtime web: WebLLM/WebGPU.
- Dimensione indicativa del modello: circa 711 MB (dipende dalla build e dalla cache).
- Motivo: modello instruction-tuned multilingue relativamente piccolo; evita di riproporre Qwen, PaddleOCR o la precedente architettura locale contestata.

## Flusso applicativo previsto
1. Il browser legge il PDF localmente con il parser già presente.
2. Il modello riceve solo il testo estratto, in segmenti per pagina; il PDF originale non viene trasmesso.
3. Il modello restituisce esclusivamente JSON conforme a uno schema versionato per turni e cedolini.
4. Il parser valida tipi, unità, date, importi e riferimenti alle righe originali.
5. Le regole deterministiche esistenti calcolano e confrontano ore, notti, straordinari, domeniche e importi.
6. Nessun dato viene confermato o salvato senza revisione/consenso dell'utente; archivio e backup restano locali.

## Compatibilità e condizioni di attivazione
- Rilevare WebGPU e memoria disponibile prima di proporre il download.
- Primo download del modello solo su Wi-Fi, con dimensione e spazio richiesto mostrati chiaramente.
- Salvare il modello nella cache persistente del browser quando supportato; offrire una verifica dello stato del modello.
- Se WebGPU o memoria non sono sufficienti, disattivare l'AI locale senza bloccare lettura PDF, archivio e controlli deterministici.
- Verificare separatamente Android Chrome e iOS Safari; il supporto teorico WebGPU non equivale a compatibilità garantita su ogni dispositivo.
- Evitare dipendenze da header COOP/COEP non configurabili su GitHub Pages. Se il runtime selezionato li richiede, non procedere con quel runtime senza soluzione compatibile con l'hosting statico esistente.

## Criteri di accettazione prima dell'integrazione
- Nessuna richiesta di rete contenente testo del documento o dati personali durante l'inferenza.
- Download modello una tantum, poi esecuzione offline verificata.
- Test con campioni Securpol e G4, senza confrontare documenti appartenenti a lavoratori diversi.
- Ogni campo AI deve includere pagina e breve estratto di origine; campi ambigui restano non confermati.
- Nessuna modifica alla PWA pubblicata finché build, test automatici e prove reali su Android/iPhone non sono superati.

## Limiti noti
Un modello da circa 711 MB non è adatto a tutti i telefoni. La qualità di un modello da 1B parametri può essere inferiore ai servizi AI più grandi; perciò l'AI propone estrazioni, ma non decide paghe o calcoli. La compatibilità iOS/Android deve essere misurata sui dispositivi reali, non presunta.

## Fonti tecniche da rivalutare durante l'implementazione
- WebLLM modelli: https://webllm.mlc.ai/models/
- WebLLM FAQ/browser support: https://webllm.io/docs/faq/
- Google AI Edge / MediaPipe: https://developers.google.com/edge/mediapipe/solutions
- LiteRT-LM: https://developers.google.com/edge/litert-lm/overview
