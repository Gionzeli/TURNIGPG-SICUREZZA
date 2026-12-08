# PaddleOCR.js spike isolato

Questa prova è separata dall'app Turni GPG e non viene importata nella PWA.

## Scopo
Verificare il nuovo SDK browser ufficiale `@paddleocr/paddleocr-js@0.4.2` con PP-OCRv6 tiny. Il modello tiny è dichiarato per 49 lingue, compreso l'italiano; non include il giapponese. La coppia tiny viene selezionata tramite nomi espliciti del modello. PDF.js renderizza fino a 6 pagine in canvas; PaddleOCR riconosce le immagini nel browser usando WASM single-thread.

## Avvio
Da questa cartella:

```sh
npm install
npm run dev
```

Aprire l'indirizzo locale mostrato da Vite, scegliere una foto o un PDF scansionato (max 6 pagine, 30 MB) e avviare OCR.

## Cosa viene scaricato
Al primo avvio il browser deve scaricare il codice, i runtime WASM e i modelli OCR (tiny circa 6,3 MB per la coppia modello, oltre a runtime e dipendenze). I modelli sono distribuiti esternamente al repository e il loro caricamento dipende da rete e CORS. La prova non garantisce ancora funzionamento offline né persistenza del modello.

## Limiti e sicurezza
- Nessuna chiamata applicativa invia il documento o il testo a un server.
- Le richieste di rete per SDK/runtime/modelli sono necessarie al primo avvio.
- Il risultato è solo testo candidato con punteggi e coordinate: non modifica l'archivio e non calcola buste paga.
- L'elaborazione è main-thread/WASM single-thread per non richiedere COOP/COEP; può bloccare temporaneamente la pagina.
- La compatibilità Android Chrome e iOS Safari va verificata su dispositivi reali.
- Non è integrato in Turni GPG, non modifica la PWA pubblicata e non riattiva il vecchio OCR.

## Stato della prova
- [x] Dipendenze installate dal workflow GitHub.
- [x] Build Vite completata nel workflow isolato (run 47983631780, prima della pulizia branch).
- [x] Limite di dimensione e numero pagine, validazione tipo file, pulizia canvas e rilascio PDF inseriti.
- [ ] Esecuzione reale del motore nel browser e download modelli.
- [ ] Riconoscimento scansioni Securpol e G4, confrontato con i testi attesi.
- [ ] Verifica separata su Android Chrome e iPhone Safari.
- [ ] Verifica CORS, cache e riapertura offline.

Solo dopo esito positivo si valuta una proposta d'integrazione con test e approvazione separati.
