# Turni GPG/sicurezza

App per registrare i turni e stimare la busta paga, per guardie giurate (GPG), sicurezza e portierato.
Si installa sul telefono come una vera app (PWA). Le funzioni locali restano disponibili sul dispositivo; quando Firebase viene configurato e attivato, l'accesso richiede internet e turni/parametri vengono sincronizzati nello spazio privato dell'account.

## Pubblicarla su GitHub Pages (gratis)

Serve un account su https://github.com (gratuito). Si può fare anche dal telefono.

1. **Crea il repository**
   - Su GitHub tocca **+** › **New repository**.
   - Nome, per esempio: `turni-gpg`.
   - Scegli **Public** (con l'account gratuito GitHub Pages funziona solo con repository pubblici).
   - Tocca **Create repository**.

2. **Carica i file**
   - Nella pagina del repository tocca **uploading an existing file** (oppure **Add file › Upload files**).
   - Decomprimi lo zip e seleziona **tutti i file** che trovi dentro (sono 19, nessuna sottocartella): `index.html`, `manifest.webmanifest`, `sw.js`, `updates.json`, `favicon.ico`, `README.md` e le icone `.png` e `.svg`.
   - Su computer puoi trascinarli tutti nella pagina; su telefono usa il selettore dei file e scegli tutti i file.
   - Attendi che siano tutti caricati, poi tocca **Commit changes**.
   - **Importante:** `index.html` deve stare nella pagina principale del repository, non dentro una cartella.

3. **Attiva GitHub Pages**
   - Vai in **Settings › Pages**.
   - In **Source** scegli **Deploy from a branch**.
   - In **Branch** scegli `main` e la cartella `/ (root)`, poi tocca **Save**.
   - Dopo 1-2 minuti in alto compare l'indirizzo dell'app:
     `https://IL-TUO-NOME-UTENTE.github.io/turni-gpg/`

4. **Installa l'app sul telefono**
   - **Android (Chrome):** apri l'indirizzo › menu ⋮ › **Installa app**.
   - **iPhone (Safari):** apri l'indirizzo › Condividi › **Aggiungi a Home**.
   - **Computer (Chrome/Edge):** icona di installazione nella barra dell'indirizzo.

5. **Condividila**
   Nell'app apri **Condividi** (menu in alto): c'è il messaggio già pronto con il link, più WhatsApp,
   Telegram, SMS, email, QR code e il menu del telefono. Se hai l'app con accessi su Claude, scrivi lo stesso
   indirizzo nel campo «Indirizzo dell'app autonoma» della pagina Collaboratori.

## Aggiornarla

Quando viene preparata una nuova versione:
1. Nel repository tocca **Add file › Upload files** e carica i file nuovi con gli stessi nomi (sostituiscono i vecchi).
2. **Commit changes**. Dopo 1-2 minuti l'aggiornamento è online.
3. Gli utenti lo ricevono da soli alla prima apertura con internet: compare «Nuova versione pronta».
4. Le novità mostrate nella pagina Aggiornamenti si scrivono in `updates.json` (titolo `t`, testo `b`, data `d`).

## Assistente fiscale — stato del branch di sviluppo

L'assistente fiscale è sviluppato nel branch dedicato `tax-assistant-design`, tramite la PR [#114](https://github.com/Gionzeli/TURNIGPG-SICUREZZA/pull/114). In questa fase non è integrato in `main` e non è pubblicato nell'app online.

- **Percorso universale dei redditi:** otto categorie non preselezionate, più categorie contemporanee e più fonti ripetibili per categoria; risposte progressive con possibilità di indicare «Non so», «Verifico dopo» e «Non mi riguarda».
- **Fascicoli annuali:** un fascicolo distinto per anno d'imposta, creato o aperto solo su scelta esplicita. Le mappe dei redditi restano separate per annualità.
- **Archivio documenti fiscale locale:** PDF e immagini conservati nel dispositivo, classificazione manuale, collegamento facoltativo a una fonte di reddito, rilevamento locale dei duplicati e conservazione delle versioni rettificate senza sovrascrivere l'originale.
- **Lettura documenti locale:** estrazione del testo PDF con PDF.js e OCR italiano con Tesseract per immagini e pagine scansionate. I file e il testo dei documenti non vengono inviati a servizi OCR o AI remoti. Al primo utilizzo è necessario scaricare dal CDN i moduli e i dati linguistici; la UI segnala questa necessità.
- **Revisione umana obbligatoria:** i campi estratti sono soltanto proposte con pagina, evidenza e indicazione della fonte (testo PDF oppure OCR). Ogni campo deve essere confermato, corretto o ignorato dall'utente; nessun valore passa automaticamente nella mappa dei redditi e non vengono eseguiti calcoli fiscali.
- **Limiti espliciti:** nessun Gemini per l'assistente fiscale, nessun accesso automatico al Cassetto fiscale, nessuna raccolta di credenziali SPID/CIE/CNS, PIN o OTP, nessuna sincronizzazione cloud dei documenti. Le regole, i modelli e le scadenze della dichiarazione 2027 restano da verificare dopo la pubblicazione delle fonti ufficiali.

### Verifiche automatiche effettive

Verifiche ripetute dopo pulizia e riallineamento del branch, sul commit `8f10b6ec83d40f8e77fb8d24651e95bcafb4b74a`:

| Workflow | Esito |
|---|---|
| Tax assistant phase A–C tests — run [51818183873](https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/51818183873) | **Superato** |
| Local document reader checks — run [51818189578](https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/51818189578) | **Superato** |
| GPG document vault tests — run [51818189651](https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/51818189651) | **Superato** |
| Payroll rule catalog tests — run [51818189611](https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/51818189611) | **Non superato**: 316 test superati e 3 falliti su 319. Le tre anomalie riguardano il testo atteso della procedura 6+1+1, un caso di maturazione mensile HV17 e la precedenza delle righe cedolino sul riepilogo archiviato. Sono controlli preesistenti dei moduli paghe, estranei all'assistente fiscale; non sono stati modificati in questa attività. |

I test PDF/OCR dell'assistente fiscale usano adattatori simulati e verificano il comportamento del codice, non l'accuratezza su documenti fiscali reali. Non è ancora stato eseguito un test manuale sulla PWA installata Android o iPhone.

### Stato integrazione

La PR #114 resta aperta e in bozza. Il branch è stato riallineato con l'ultimo aggiornamento di `main`; le pagine HTML di anteprima usate durante lo sviluppo sono state rimosse. Nessun merge e nessun deploy sono stati eseguiti. Prima dell'integrazione servono una nuova esecuzione dei workflow automatici e la verifica pratica su dispositivo con documenti reali.

## Configurazione Firebase

Consulta `FIREBASE_SETUP.md`. Il progetto Firebase deve essere creato nella Console Google del proprietario; questo repository contiene l'interfaccia, il client e le regole, ma non può creare il progetto nell'account Google al suo posto.
