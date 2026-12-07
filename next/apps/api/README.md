# API — sviluppo iniziale

## Avvio locale

1. Dalla directory `next`, copiare `.env.example` in `.env` e impostare un valore casuale lungo per `API_TOKEN`.
2. Copiare `apps/web/.env.example` in `apps/web/.env.local` e inserire lo stesso `API_TOKEN`.
3. Avviare PostgreSQL con `docker compose -f infra/docker-compose.yml up -d` dalla directory `next`.
4. Applicare lo schema con `psql "postgresql://turni:change-me@localhost:5432/turni_gpg" -f infra/schema.sql`. Per un database già esistente, applicare in ordine le migrazioni in `infra/migrations`.
5. Da `next`, eseguire `npm install`; avviare API e web in due terminali con `npm run dev:api` e `npm run dev:web`.

## Endpoint

- `GET /health`: controllo di disponibilità.
- `POST /api/documents`: caricamento PDF autenticato con Bearer token; campi multipart `document`, `documentType` (`payslip`, `shift_roster`, `other`), `employeeName`, `companyName`, `periodYear`, `periodMonth`.

Limiti iniziali: un PDF per richiesta, massimo 15 MB. Lo storage è selezionabile con `STORAGE_PROVIDER`: `local` usa `STORAGE_DIR` e la copia `BACKUP_STORAGE_DIR`; `supabase` usa un bucket Supabase Storage privato. In entrambi i casi il database conserva la chiave di archiviazione e SHA-256, e il download verifica l'integrità prima di restituire il PDF. Non esiste ancora un'interfaccia di autenticazione utenti: il token è solo un meccanismo provvisorio per sviluppo locale e non deve essere distribuito nel browser né usato come autenticazione di produzione.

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
\n## Storage cloud privato (opzionale)\n\nPer attivare Supabase Storage, creare un bucket **privato** (non pubblico) e impostare nell'ambiente del solo backend `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_STORAGE_BUCKET`. La chiave `service_role` è un segreto server: non inserirla mai in `apps/web`, nel repository o in variabili `NEXT_PUBLIC_*`. Il backend effettua upload, download autenticato e cancellazione tramite API Storage; l'autorizzazione dell'utente viene verificata prima di ogni accesso al documento nel database. Il worker `npm run documents:delete:process` usa lo stesso provider. La modalità `local` resta quella predefinita per sviluppo. La configurazione cloud non è attiva finché non vengono forniti URL, chiave e nome bucket reali.\n