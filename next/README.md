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

## Stato implementazione

Disponibili in sviluppo:
- caricamento PDF fino a 15 MB tramite API server-side;
- archiviazione privata del file e SHA-256;
- estrazione testo per pagina con coordinate e riordino visivo delle righe;
- OCR sulle pagine senza testo selezionabile, senza sovrascrivere testo nativo breve;
- candidati lessicali per alcuni campi paga e righe turno, sempre in stato da verificare;
- pagina web per consultare le prove e confermare, correggere o scartare i candidati;
- controllo preliminare della presenza testuale di dipendente e azienda nel PDF, senza dichiarare identità certa;
- accesso web con sessione cookie HttpOnly, SameSite=Lax e scadenza; account provisionati senza registrazione pubblica;
- API documenti protetta da sessione utente, con controllo del proprietario su lettura e verifica;
- test PostgreSQL per isolamento tra account, inclusi dipendenti e aziende con lo stesso nome;
- dipendenti e aziende con proprietario account e vincoli relazionali che impediscono associazioni tra utenti;
- test dedicati per il gate di sicurezza e per la ricerca testuale dell'identità;
- importi estratti con precisione originale fino a cinque decimali, senza arrotondamento automatico;
- test automatici API con PostgreSQL temporaneo, test web e build Next.js.

Non ancora pronto per l'uso con documenti retributivi reali o per la pubblicazione:
- non è stato eseguito un test end-to-end con cedolini Securpol/G4 e turni reali;
- non esistono ancora profili di layout Securpol/G4 verificati;
- l'estrazione è un primo insieme di candidati, non un calcolo retributivo;
- l'identità e il periodo inseriti sono dichiarati dall'operatore; la ricerca testuale è solo un indizio e può fallire con OCR incompleto o nomi impaginati diversamente;
- non sono ancora completati provisioning amministrativo degli account, recupero password, rotazione/revoca centralizzata delle sessioni e revisione indipendente della sicurezza;
- la migrazione 005 lascia intenzionalmente senza proprietario le identità storiche; non viene effettuata alcuna assegnazione automatica;
- non sono pronti confronto cedolino/turni, regole CCNL versionate, report finali, backup e gestione completa della conservazione.

La vecchia PWA resta isolata e invariata nella branch main.
