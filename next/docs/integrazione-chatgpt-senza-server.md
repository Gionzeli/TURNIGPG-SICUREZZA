# Decisione: integrazione ChatGPT nella PWA senza hosting a pagamento

Stato: vincolo tecnico da rispettare; nessuna modifica alla PWA pubblicata.
Branch: next-architecture-clean.

## Scelta funzionale
ChatGPT è il servizio AI preferito per l'interpretazione assistita dei documenti. L'AI deve restituire esclusivamente candidati strutturati con pagina e citazione testuale; il confronto turni/cedolino e tutti i calcoli restano nel codice deterministico.

## Distinzione fondamentale
- L'app ChatGPT (Free/Plus) è un prodotto interattivo per persone. Una PWA web non può comandare in modo supportato la sua interfaccia, allegare silenziosamente documenti e leggere automaticamente la risposta.
- L'API OpenAI è un'interfaccia software distinta dall'abbonamento ChatGPT. Richiede una chiave segreta e l'utilizzo API può avere costi separati.
- Non si deve mai inserire una chiave API privata nel JavaScript distribuito al browser: sarebbe visibile agli utenti e abusabile.
- L'attuale route `/api/ai-extract` usa l'API OpenAI lato server; non equivale a un collegamento all'app ChatGPT e non funziona su GitHub Pages statico.

## Conseguenze per i vincoli dell'utente
Con tutti questi vincoli contemporanei:
1. nessun hosting/server a pagamento o da gestire;
2. nessuna chiave API esposta nel telefono/browser;
3. PDF originali e archivio solo sul dispositivo;
4. risposta AI importata senza interventi manuali;

non è disponibile un'integrazione diretta e supportata con l'app ChatGPT che garantisca l'automatismo end-to-end.

## Alternative reali, senza confonderle
- **API OpenAI con backend:** automatismo vero; richiede un backend sicuro e budget API separato. Non è la soluzione scelta finché l'utente non autorizza costi/hosting.
- **Passaggio tramite condivisione/apertura ChatGPT:** può evitare il backend, ma l'utente deve confermare l'invio e riportare/importare la risposta. È semi-automatico, non end-to-end automatico; disponibilità di link precompilati e allegati dipende dall'app e dal sistema operativo.
- **Sola elaborazione locale deterministica:** mantiene i documenti sul dispositivo, ma non va presentata come AI generativa e non sostituisce la lettura intelligente richiesta.

## Requisiti di privacy e sicurezza
- Nessun invio automatico: consenso esplicito per ogni documento/operazione.
- Non inviare il PDF originale quando è sufficiente il testo estratto.
- Minimizzare e oscurare identificativi prima dell'invio, senza promettere anonimizzazione perfetta.
- Non salvare PDF, testo o risposta AI su cloud o nei log.
- Le proposte AI non diventano dati confermati senza revisione; conservare pagina ed estratto di origine.
- La PWA deve mostrare chiaramente quali dati saranno trasmessi e a quale servizio.

## Gate prima dell'implementazione
Non dichiarare pronta l'integrazione automatica finché non è stata scelta e finanziata, se necessario, una delle alternative compatibili. Non distribuire né unire questa PR senza autorizzazione esplicita dell'utente.
