# PaddleOCR.js spike isolato

Questa prova è separata dall'app Turni GPG e non viene importata nella PWA.

## Scopo
Verificare il SDK browser ufficiale `@paddleocr/paddleocr-js@0.4.2` con PP-OCRv6 tiny. La documentazione SDK indica che `PP-OCRv6_tiny` va selezionato tramite nomi espliciti dei modelli; la famiglia tiny è multilingue. PDF.js renderizza fino a 6 pagine in canvas. PaddleOCR esegue inferenza locale via ONNX Runtime Web WASM in un worker dedicato per non occupare direttamente il thread UI.

## Avvio
Da questa cartella:

```sh
npm install
npm run dev
```

Aprire l'indirizzo locale mostrato da Vite, scegliere una foto o un PDF scansionato (max 6 pagine, 30 MB) e avviare OCR.

## Cosa viene scaricato
Al primo avvio il browser deve scaricare codice, runtime WASM e modelli OCR. I modelli sono distribuiti esternamente al repository e il loro caricamento dipende da rete e CORS. La prova non garantisce ancora funzionamento offline né persistenza del modello.

## Limiti e sicurezza
- Nessuna chiamata applicativa invia il documento o il testo a un backend.
- Le richieste di rete per SDK/runtime/modelli sono necessarie al primo avvio.
- Il risultato è solo testo candidato con punteggi e coordinate: non modifica l'archivio e non calcola buste paga.
- Worker dedicato + WASM single-thread; non si richiedono COOP/COEP per la configurazione scelta.
- La compatibilità Android Chrome e iOS Safari va verificata su dispositivi reali.
- Non è integrato in Turni GPG, non modifica la PWA pubblicata e non riattiva il vecchio OCR.

## Stato della prova
- [x] Dipendenze installate dal workflow GitHub.
- [x] Build Vite completata nel primo workflow (run 47983631780); la build sul branch ripulito è passata (run 47983821687).
- [x] Limite di dimensione e numero pagine, validazione tipo file, pulizia canvas e rilascio PDF inseriti.
- [x] Inferenza spostata nel worker SDK.
- [x] Inferenza reale nel browser su immagine sintetica e PDF sintetico (Playwright headless; run 47988286610, 2 test superati).
- [x] Gestione isolata degli errori per pagina: se una pagina fallisce, le altre vengono comunque elaborate e il risultato segnala pagina, righe riconosciute e confidenza media quando disponibile (commit f5fd55d).
- [ ] Nuovo workflow CI dopo la gestione degli errori per pagina.
- [ ] Riconoscimento con PaddleOCR dei PDF reali Securpol e G4, confrontato con testi attesi. I campioni sono stati controllati separatamente con OCR locale di confronto, ma non ancora con questo SDK.
- [ ] Verifica separata su Android Chrome e iPhone Safari.
- [ ] Verifica CORS, cache e riapertura offline.

Solo dopo esito positivo si valuta una proposta d'integrazione con test e approvazione separati.

## Riferimenti SDK
- Guida browser: https://www.paddleocr.ai/latest/en/version3.x/inference_deployment/cross_platform/browser.html
- README del pacchetto ufficiale: https://github.com/PaddlePaddle/PaddleOCR/tree/main/paddleocr-js/packages/core


## Dimensioni build (run 47988286610)
- Bundle iniziale principale: circa 368 KB.
- Chunk del motore OCR: circa 10,5 MB, caricato solo quando si avvia il riconoscimento.
- Runtime WASM: circa 29,5 MB; il download effettivo dipende dal browser e dalla cache.

Il caricamento differito riduce il peso iniziale, ma non rende leggero il download necessario per la prima esecuzione OCR. Prima dell'integrazione vanno misurati memoria, tempi e stabilità su telefoni reali.
