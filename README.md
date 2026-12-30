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

## Assistente fiscale integrato

L'assistente fiscale è caricato dall'app principale tramite `src/ui/tax-assistant-page.js`. È una guida alla consultazione della dichiarazione precompilata: non accede al Cassetto fiscale e non raccoglie credenziali SPID/CIE/CNS, PIN o OTP.

- I fascicoli e i documenti fiscali sono gestiti localmente sul dispositivo e restano separati per profilo e annualità.
- La lettura PDF/OCR prepara proposte da controllare: i dati estratti non vengono confermati automaticamente.
- L'accesso al portale dell'Agenzia delle Entrate avviene tramite il sito ufficiale e le credenziali gestite direttamente dall'utente.
- Non è integrato un agente Gemini/AI per la lettura o la compilazione fiscale.
- Regole, modelli e scadenze di ogni annualità devono essere verificati sulle fonti ufficiali prima dell'uso.
- Le verifiche automatiche non sostituiscono una prova pratica con documenti reali sul dispositivo.

## Promemoria documenti

Le scadenze sono personali. Il preavviso di consegna all'azienda non viene più presunto come regola generale: per ogni documento è possibile impostare facoltativamente un numero di giorni, soltanto se previsto dall'azienda o dall'ente. Se il campo resta vuoto, non viene creato alcun promemoria di consegna aziendale.


## Configurazione Firebase

Consulta `FIREBASE_SETUP.md`. Il progetto Firebase deve essere creato nella Console Google del proprietario; questo repository contiene l'interfaccia, il client e le regole, ma non può creare il progetto nell'account Google al suo posto.
