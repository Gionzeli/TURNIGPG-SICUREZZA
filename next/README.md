# TURNI GPG — nuova architettura

Questa directory ospita la riscrittura dell'applicazione. La PWA storica, il deployment GitHub Pages e i relativi service worker restano fuori dal nuovo runtime e non vengono importati.

## Struttura prevista

- `apps/web`: frontend Next.js
- `apps/api`: backend Node.js + Express
- `packages/shared`: tipi e schemi condivisi
- `infra/`: configurazione locale e deployment
- `docs/`: decisioni tecniche e verifiche

## Regole di migrazione

1. Non riutilizzare service worker, cache browser, storage locale o parser della PWA come dipendenze runtime.
2. Non copiare dati estratti in precedenza se non verificati.
3. Conservare separati i documenti e le identità dei dipendenti.
4. Ogni dato estratto deve mantenere riferimento al documento e alla pagina/posizione di origine.
5. Le elaborazioni AI sono assistive; i calcoli retributivi restano deterministici.
6. Nessun documento paga viene inviato a servizi AI esterni senza consenso esplicito.
7. La vecchia PWA rimane recuperabile dalla branch `main`; questa branch è dedicata alla nuova architettura.

## Stato

Bootstrap iniziale: solo isolamento architetturale. Nessun parser o calcolo è ancora dichiarato operativo.
