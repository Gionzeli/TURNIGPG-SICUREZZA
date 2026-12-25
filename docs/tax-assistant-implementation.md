# Assistente fiscale — prima integrazione tecnica

## Stato
Prototipo integrato soltanto nel branch `tax-assistant-design`. Non è stato eseguito merge su `main`, deploy GitHub Pages o aggiornamento dell'app pubblicata.

## Cosa è stato aggiunto
- `src/ui/tax-assistant-page.js`: modulo autonomo che aggiunge una scheda fiscale alla pagina Consulente, accanto e separata dal Consulente del lavoro.
- `index.html`: caricamento del modulo con script module.
- Selezione informativa SPID, CIE o CNS.
- Collegamento diretto alla pagina ufficiale di accesso alla dichiarazione precompilata: https://infoprecompilata.agenziaentrate.gov.it/portale/accedi-precompilata.
- Percorso progressivo con una domanda per schermata: redditi, familiari, spese, altri dati/pagamenti e controllo finale.
- Quattro risposte per ogni passaggio: controllato, da verificare, non so, non mi riguarda. La risposta mostra un'indicazione contestuale e abilita il passaggio successivo.
- Pulsanti avanti/indietro e indicatore di avanzamento.

## Limiti intenzionali
- SPID, CIE, CNS, password, PIN e OTP non vengono richiesti né gestiti dall'app.
- Il modulo non legge il Cassetto fiscale e non importa automaticamente i dati della precompilata.
- Metodo di accesso, risposte e passaggio corrente vengono salvati in `localStorage` sul solo dispositivo, con chiave versionata `turnigpg.taxAssistant.v1`, per riprendere anche dopo la chiusura dell'app.
- I dati salvati sono esclusivamente stati di avanzamento: non contengono redditi, importi, documenti o credenziali e non vengono trasmessi a server o all'Agenzia.
- Se `localStorage` non è disponibile, la guida resta utilizzabile nella sessione corrente ma non può garantire la ripresa dopo la chiusura.
- Per azzerare il percorso si cancellano i dati del sito dal browser.
- Le modifiche e l'invio restano sul portale ufficiale.
- Nessun archivio fiscale o dato reddituale viene creato in questa prima integrazione.
- Nessuna modifica al motore, agli archivi o alla schermata esistente del Consulente del lavoro.

## Verifiche svolte
- Verificato staticamente che il modulo venga caricato una sola volta e montato dopo `#consultantWorkspace`.
- Verificata la presenza dei tre metodi di accesso e del collegamento ufficiale.
- Verificata la sintassi JavaScript con compilazione del sorgente.
- Verificata la presenza dei cinque passaggi, delle quattro risposte e dei controlli avanti/indietro.
- Aggiunta persistenza locale con validazione dei valori recuperati.
- Nessun test reale su Android o iPhone è stato ancora eseguito.

## Prima del rilascio
1. Verificare il rendering nel browser mobile e il comportamento del collegamento ufficiale.
2. Verificare che la scheda fiscale resti separata dal controllo cedolini.
3. Verificare con l'utente il linguaggio e l'ordine delle domande.
4. Aggiornare in modo coordinato versione app, cache/service worker e informazioni aggiornamento soltanto al momento del rilascio approvato.
5. Eseguire il test sul telefono prima di qualsiasi merge o deploy.
