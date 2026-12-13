# Consulente del lavoro Gemini — fase 2

Pagina autonoma di prova: `consulente.html`; modulo isolato: `src/consultant/gemini-labor-consultant.mjs`.

- Solo chat testuale su lavoro/CCNL HV17, GPG, vigilanza privata, servizi di sicurezza e portierato.
- Le risposte usano Google Search grounding e mostrano le fonti web restituite da Gemini; se non arrivano fonti, la UI avverte di non considerare la risposta una conclusione contrattuale verificata.
- Nessun accesso o import a lettori turni/cedolini, PDF, immagini, storage o dati dell'app.
- API key inserita dall'utente, tenuta solo in memoria della pagina e cancellata alla chiusura/ricarica. Non incorporare chiavi nel repository.
- La domanda testuale viene inviata a Google Gemini; è richiesto consenso esplicito nella pagina. Verificare termini e trattamento dati Google prima dell'uso.
- La chat non è salvata nell'app. La pagina è separata e non è ancora collegata dalla schermata principale PWA.
- Nessuna modifica ai lettori protetti, ai flussi di importazione, al Service Worker o ai dati operativi.

Per test: `node --test tests/consultant/*.test.mjs`.
