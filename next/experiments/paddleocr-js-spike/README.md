# PaddleOCR.js spike isolato

Questa prova è separata dall'app Turni GPG e non viene importata nella PWA.

## Scopo
Verificare il nuovo SDK browser ufficiale `@paddleocr/paddleocr-js@0.4.2` con PP-OCRv6 tiny e lingua italiana. PDF.js renderizza fino a 6 pagine in canvas; PaddleOCR riconosce le immagini nel browser usando WASM single-thread. Non vengono caricati PDF o testi su un backend.

## Avvio
Da questa cartella:

```sh
npm install
npm run dev
```

Aprire l'indirizzo locale mostrato da Vite, scegliere una foto o un PDF scansionato (max 6 pagine) e avviare OCR.

## Cosa viene scaricato
Al primo avvio il browser deve scaricare il codice, i runtime WASM e i modelli OCR. I file modello sono esterni al repository e il loro caricamento dipende da CORS/CDN. La prova non garantisce ancora funzionamento offline né persistenza del modello.

## Limiti e sicurezza
- Nessuna chiamata applicativa invia il documento o il testo a un server.
- Le richieste di rete per SDK/runtime/modelli sono necessarie al primo avvio.
- Il risultato è solo testo candidato con punteggi e coordinate: non modifica l'archivio e non calcola buste paga.
- L'elaborazione è main-thread/WASM single-thread per non richiedere COOP/COEP; può bloccare temporaneamente la pagina.
- La compatibilità Android Chrome e iOS Safari va verificata su dispositivi reali.
- Non è integrato in Turni GPG, non modifica la PWA pubblicata e non riattiva il vecchio OCR.

## Criteri della prova
1. Build Vite completata.
2. Avvio e caricamento del motore su browser Android.
3. Riconoscimento corretto di scansioni Securpol e G4, confrontato con i testi attesi.
4. Verifica separata su iPhone Safari.
5. Verifica CORS, download, cache e riapertura offline.
6. Solo dopo esito positivo si valuta una proposta d'integrazione con test e approvazione separati.
