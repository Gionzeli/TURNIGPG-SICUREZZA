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
`src/core/payroll/rule-catalog.js` contiene funzioni pure per validazione e selezione delle regole per sezione e data. Le regole pending non vengono restituite come applicabili. Il modulo non legge né scrive dati personali e non ha dipendenze esterne.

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
