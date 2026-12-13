# Configurazioni protette — baseline 3.467

Queste copie sono ARCHIVIO DI SICUREZZA e non fanno parte degli asset caricati dall'app.
Non modificarle né eliminarle quando si interviene sul codice operativo.

## Baseline salvata
- Versione app/service worker: 3.467.
- Lettore cedolini: `local-document-reader.js` — SHA blob originale: `b9c78300a9171c8c3c8a64fad9cd2fc0c1ea82c2`.
- Lettore turni: `shift-document-reader.js` — SHA blob originale: `d57e231f49e0c7e7cc862016f291fb287b1f8a4c`.
- Service worker di riferimento: `sw.js` — SHA blob originale: `fb3f4446bb68127734b4909b50e3fa7c0033ec72`.

## Regole obbligatorie per le modifiche future
1. Il lettore turni è congelato: non riscrivere né sostituire la sua logica durante gli interventi sul cedolino.
2. Il lettore cedolini va modificato solo con correzioni circoscritte e test di regressione sul PDF Securpol e sugli altri campioni già archiviati.
3. Ogni modifica deve preservare entrambe le configurazioni e verificare che importazione, date, orari e postazioni dei turni restino invariati.
4. Le copie in questa cartella sono il punto di ripristino esatto della baseline 3.467.
5. Non incrementare o pubblicare una versione se i controlli non sono superati; quando si pubblica, allineare versione app, URL degli script e cache del service worker.

## Riconciliazione Securpol di riferimento
Cedolino settembre 2026: competenze €2.234,43; trattenute €592,00; arrotondamento positivo €0,57; netto €1.643,00.
Verifica: 2.234,43 - 592,00 + 0,57 = 1.643,00.
L'arrotondamento resta una voce separata e non va sommato alle trattenute.
