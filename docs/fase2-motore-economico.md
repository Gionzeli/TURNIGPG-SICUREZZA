# Fase 2 — catalogo versionato delle regole economiche

## Stato
Fondazione tecnica isolata preparata sul branch `phase2/payroll-rule-catalog`.
Non collegata alla PWA, non modifica lettori PDF/OCR, Service Worker, cache, calendario o persistenza legacy.

## Regola concreta registrata
- Buono pasto GPG: € 5,29 per data di effettivo servizio su postazione.
- Include servizio effettivo svolto in giorno di riposo settimanale o compensativo.
- Massimo un buono per data, anche con più segmenti/postazioni.
- Escluso per Servizi di sicurezza e Portierato.
- Evidenza: istruzione esplicita dell'utente e cedolino Securpol settembre 2026 (13 x € 5,29 = € 68,77).
- Stato epistemico: `user_confirmed`; non equivale a verifica legale di un accordo collettivo o aziendale.

## Regole non ancora attivabili
Le maggiorazioni di straordinario sono marcate `pending_verification`, senza importo applicabile. La stessa impostazione va mantenuta per domenicale, festivo, notturno, riposi lavorati, banca ore, contributi e imposte finché non sono registrati:
1. fonte contrattuale/legale identificabile;
2. articolo/clausola;
3. data di decorrenza e fine;
4. settore/sezione e livello applicabile;
5. territorio, se pertinente;
6. eventuale accordo aziendale;
7. test con un cedolino reale anonimizzato.

## Architettura
`src/core/payroll/rule-catalog.mjs` contiene funzioni pure per validazione e selezione delle regole per sezione e data. Le regole pending non vengono restituite come applicabili. Il modulo non legge né scrive dati personali e non ha dipendenze esterne.

## Test
`tests/payroll-rule-catalog.test.mjs` usa il test runner nativo Node. Copre:
- deduplicazione delle date del buono pasto;
- esclusione sicurezza e portierato;
- mancata applicazione di maggiorazioni non verificate;
- validazione del catalogo;
- rifiuto di date impossibili.

## Passi successivi
1. Aggiungere i dati di retribuzione base/scatti/indennità con decorrenze e livello.
2. Modellare le voci del cedolino come importi distinti (competenza, imponibile, trattenuta, netto) senza duplicazioni.
3. Creare un motore di confronto turni/cedolino che produca differenze spiegate, non correzioni automatiche.
4. Integrare solo dopo test e approvazione, mantenendo intatti i lettori protetti.


## Componenti retributive versionate
Il modulo `src/core/payroll/salary-reference.mjs` gestisce componenti mensili (paga base, scatti, altre indennità fisse e personali) con CCNL, sezione, livello, decorrenza, fonte e stato di verifica.
- Gli importi sono memorizzati in centesimi interi per evitare errori di arrotondamento.
- Le versioni vengono selezionate per data di competenza; tra versioni sovrapposte prevale la decorrenza più recente.
- Una voce `pending_verification` non entra nel totale.
- Una voce letta da un cedolino può sostenere una stima personale, ma non viene presentata come minimo contrattuale.
- Solo una paga base con fonte contrattuale verificata può essere indicata come minimo contrattuale.
- Non sono stati inseriti nel repository gli importi personali del cedolino di esempio.

Il modello è ancora isolato: non modifica il calcolo visibile nell'app e non cambia i parametri già salvati dagli utenti.


## Registro voci e riconciliazione del cedolino
Il modulo `src/core/payroll/payroll-ledger.mjs` normalizza le colonne già riconosciute dal lettore (competenze, trattenute, imponibili, detrazioni, arrotondamenti e benefici) e confronta i totali ufficiali del cedolino.
- Il controllo del netto usa: competenze lorde − trattenute + arrotondamento.
- Le basi imponibili e le detrazioni fiscali restano informative: non vengono aggiunte ai totali.
- I buoni pasto restano separati dal lordo, per evitare duplicazioni.
- Le righe di dettaglio vengono sommate solo quando è esplicitamente dichiarato che non contengono righe di totale.
- Le righe potenzialmente duplicate vengono segnalate, mai cancellate o sommate alla cieca.
- Le differenze sono mostrate come anomalie da verificare; il motore non modifica il netto o le voci importate.

Il modulo non è ancora collegato all'interfaccia o all'importatore esistente: prima serve confermare che il parser fornisca totali ufficiali e distinguere in modo affidabile le righe di dettaglio dalle righe riepilogative.
