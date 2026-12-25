# Assistente fiscale — prima integrazione tecnica

## Stato
Prototipo integrato soltanto nel branch `tax-assistant-design`. Non è stato eseguito merge su `main`, deploy GitHub Pages o aggiornamento dell'app pubblicata.

## Cosa è stato aggiunto
- `src/ui/tax-assistant-page.js`: modulo autonomo che aggiunge una scheda fiscale alla pagina Consulente, accanto e separata dal Consulente del lavoro.
- `index.html`: caricamento del modulo con script module.
- Selezione informativa SPID, CIE o CNS.
- Collegamento diretto alla pagina ufficiale di accesso alla dichiarazione precompilata: https://infoprecompilata.agenziaentrate.gov.it/portale/accedi-precompilata.
- Verificata la pagina ufficiale: indica l'accesso tramite SPID, CIE e CNS.
- Cinque sezioni di controllo guidato: redditi, familiari, spese, altri dati/pagamenti, controllo finale.
- Checklist interattiva per segnare le sezioni controllate.

## Limiti intenzionali
- SPID, CIE, CNS, password, PIN e OTP non vengono richiesti né gestiti dall'app.
- Il modulo non legge il Cassetto fiscale e non importa automaticamente i dati della precompilata.
- Le modifiche e l'invio restano sul portale ufficiale.
- Nessun archivio fiscale o dato reddituale viene creato in questa prima integrazione.
- Nessuna modifica al motore, agli archivi o alla schermata esistente del Consulente del lavoro.

## Riferimento ufficiale
La pagina dell'Agenzia dedicata all'accesso alla precompilata descrive i tre metodi SPID, CIE e CNS e il percorso verso la dichiarazione. Il collegamento è informativo: l'app non effettua login né legge la sessione del portale.

## Prima del rilascio
1. Verificare il rendering nel browser mobile e il comportamento del collegamento ufficiale.
2. Verificare che la scheda fiscale resti separata dal controllo cedolini.
3. Aggiornare in modo coordinato versione app, cache/service worker e informazioni aggiornamento soltanto al momento del rilascio approvato.
4. Eseguire il test sul telefono prima di qualsiasi merge o deploy.
