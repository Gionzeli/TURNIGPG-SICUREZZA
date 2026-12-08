# API — sviluppo iniziale

## Avvio locale

1. Copiare `next/.env.example` in `next/.env`; il valore `DATABASE_URL` è allineato alla password di sviluppo nel file Docker Compose. Prima di un uso reale, sostituire la password d'esempio.
2. Copiare `next/apps/web/.env.example` in `next/apps/web/.env.local` e verificare `API_BASE_URL=http://localhost:4000`.
3. Avviare PostgreSQL con `docker compose -f infra/docker-compose.yml up -d` dalla directory `next`.
4. Applicare lo schema con `psql "postgresql://turni:change-me-local-only@localhost:5432/turni_gpg" -f infra/schema.sql`; per un database già esistente, applicare in ordine le migrazioni in `infra/migrations`.
5. Da `next`, eseguire `npm install`; avviare API e web in due terminali con `npm run dev:api` e `npm run dev:web`.

## Archiviazione e privacy

L'archiviazione dei PDF è esclusivamente locale sul disco del server che esegue l'API: `STORAGE_DIR` contiene gli originali e `BACKUP_STORAGE_DIR` la copia di sicurezza. Entrambe le directory sono create con permessi restrittivi; i file sono creati con permessi privati. Il download verifica SHA-256 prima di restituire il documento e, se manca la copia principale, prova a ripristinarla dal backup locale.

Non è previsto alcun provider di archiviazione cloud: il codice non carica PDF su Supabase o altri servizi remoti. Il backup deve rimanere su un volume/disco controllato dal gestore dell'installazione. Se il server locale viene spento o il disco si guasta, l'app non può accedere ai documenti finché il server o il backup non vengono ripristinati.

## Endpoint

- `GET /health`: controllo di disponibilità.
- `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/logout-all`: accesso con sessione cookie HttpOnly.
- `POST /api/documents`: caricamento PDF con sessione utente valida; campi multipart `document`, `documentType` (`payslip`, `shift_roster`, `other`), `employeeName`, `companyName`, `periodYear`, `periodMonth`, `aiConsent`.
- `GET /api/documents`, `GET /api/documents/:id`, `PATCH /api/documents/:id/candidates/:candidateId`: archivio e revisione riservati al proprietario.

Limiti iniziali: un PDF per richiesta, massimo 15 MB. I PDF sono locali rispetto al computer/server che esegue l'API, non automaticamente sul telefono dell'operatore. Per un archivio realmente sul dispositivo, API, database e cartelle devono girare sul dispositivo o su un PC controllato dall'utente. Il database conserva la chiave del file e SHA-256, non il contenuto PDF. Gli account non si registrano pubblicamente: un amministratore li crea con `npm run account:create` dalla directory `next`, con `npm run account:create`, fornendo il JSON tramite stdin. Le sessioni sono conservate nel database e il cookie è HttpOnly, SameSite=Lax e con scadenza.

## Verifiche

`npm test` esegue i test unitari e, quando è configurato `TEST_DATABASE_URL`, il test d'integrazione con PostgreSQL che carica un PDF sintetico, salva le prove e verifica la conferma manuale. La CI esegue entrambi con un database temporaneo. Non è ancora una prova su cedolini o turni reali.

## Estrazione testo PDF

Dopo il caricamento l'API prova a estrarre il testo nativo con PDF.js. Riordina gli elementi per posizione visiva (dall'alto in basso e da sinistra a destra) e conserva per ogni pagina testo ed elementi con coordinate. L'OCR viene usato sulle pagine prive di testo selezionabile: il testo nativo, anche se breve, non viene sovrascritto da un risultato OCR potenzialmente meno affidabile. Una scansione con pochi caratteri nativi residui può quindi richiedere un miglioramento dedicato; non viene inventato testo.

## OCR e candidati busta paga

Per le pagine senza testo selezionabile, il motore prova OCR in italiano e inglese. I risultati indicano la pagina e la provenienza (testo PDF oppure OCR), con confidenza OCR quando disponibile. I dati riconosciuti non vengono confermati automaticamente.

Per i documenti classificati come busta paga, un primo parser individua etichette retributive note e registra possibili importi vicini come candidati in stato `pending`. Se trova più importi nel contesto, non ne sceglie uno: salva le alternative e marca il candidato come ambiguo. È un primo filtro lessicale, non un parser completo per i layout Zucchetti/Securpol/G4 e non sostituisce la verifica sul documento originale.

## Turni e revisione manuale

Per i PDF dei turni, il parser produce righe candidate con data, uno o più intervalli orari (anche turni spezzati), durata e riferimento alla pagina. Se l'anno non è presente e non è stato fornito come periodo del documento, la data resta non confermata: non viene dedotta dall'orario o dalla data corrente. I turni che attraversano la mezzanotte calcolano la durata sul giorno successivo.

Le righe dei turni e i campi retributivi vengono conservati come valori estratti in stato `pending`. La consultazione protetta è disponibile con `GET /api/documents/:id`. La revisione può confermare, correggere o rifiutare un candidato con `PATCH /api/documents/:id/candidates/:candidateId`, inviando `verificationStatus` e, per una correzione, `fieldValue`. La conferma umana resta necessaria prima di usare i dati nei conteggi.

## Identità e periodo obbligatori

Per caricare un cedolino o un PDF turni, il client deve inviare anche `employeeName` e `companyName`. Il backend normalizza gli spazi e associa i documenti a identità distinte; per i cedolini richiede anno e mese, per i turni almeno l'anno. Questi metadati sono dichiarati dall'operatore e non sono ancora verificati automaticamente rispetto al testo del PDF. Prima del confronto occorre controllare che dipendente, azienda e periodo coincidano. Il parser non deve unire documenti solo perché hanno lo stesso mese o la stessa azienda.

## Analisi AI facoltativa

L'estrazione AI è attivata soltanto quando l'utente seleziona il consenso specifico per quel documento. L'originale PDF non viene inviato al provider AI: il backend estrae prima il testo, oscura il nome e l'azienda inseriti e alcuni identificativi comuni (codice fiscale, IBAN, email e telefono), quindi invia il solo testo al modello configurato con `OPENAI_API_KEY` e `OPENAI_MODEL`. La redazione non garantisce di rimuovere ogni dato personale: il consenso deve essere informato e separato. Senza consenso il testo non viene inviato all'AI; restano disponibili estrazione locale/OCR e candidati prodotti dai parser tradizionali. I risultati AI sono supplementari, non vengono confermati automaticamente e non effettuano calcoli retributivi.
