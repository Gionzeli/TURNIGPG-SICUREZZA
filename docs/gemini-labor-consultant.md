# Consulente del lavoro Gemini — fase 2

Modulo isolato: `src/consultant/gemini-labor-consultant.js`.

- Solo chat testuale su lavoro/CCNL HV17, GPG, vigilanza privata, servizi di sicurezza e portierato.
- Nessun accesso o import a lettori turni/cedolini, PDF, immagini, storage o dati dell'app.
- API key passata al momento della chiamata; il modulo non la persiste. Non incorporare chiavi nel repository.
- La domanda viene inviata a Google Gemini API: informare l'utente e verificare termini/retention del servizio prima di attivarlo.
- Il client restituisce una risposta informativa; impone al modello fonti, articolo e decorrenza quando disponibili, con esplicita dichiarazione d'incertezza.
- Non è ancora collegato all'interfaccia PWA e non è attivo in produzione. Nessuna modifica ai lettori protetti.

Per test: `node --test tests/consultant/*.test.mjs`.
