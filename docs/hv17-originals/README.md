# Acquisizione dei testi originali HV17

Questa procedura scarica i PDF pubblicati dalle fonti di settore/istituzionali, li conserva senza modificarli in `docs/hv17-originals/` e registra URL, dimensione, data di acquisizione e SHA-256 in `hv17-acquisition-manifest.json`.

Un documento è considerato acquisito **solo** se il manifest riporta `status: archived`, dimensione e hash SHA-256. Un link, una scheda o un testo estratto dal motore di ricerca non costituiscono una copia archiviata.

La procedura è eseguita da GitHub Actions, che dispone di accesso di rete; il download diretto da questo ambiente di lavoro non è riuscito per un errore DNS esterno. I PDF non vengono ricostruiti da testo OCR o da estratti web.

## Fonti e limiti

Le fonti di download attualmente censite sono le pagine documentali ASSIV e il PDF ministeriale del Decreto Direttoriale 50/2024. Le versioni Filcams/Fisascat/UILTuCS e UGL del rinnovo 2023 sono conservate separatamente: non vanno considerate intercambiabili.

La coda nel manifest elenca ulteriori depositi storici che devono essere recuperati singolarmente dal repertorio CNEL o dalle parti firmatarie. Non usare il testo consolidato redazionale come sostituto dei singoli accordi firmati.

## Regola di integrità

- Conservare il PDF originale byte-per-byte.
- Verificare l'intestazione `%PDF-`.
- Calcolare SHA-256 sul file archiviato.
- Tenere separati PDF originali, OCR e note di interpretazione.
- Non usare tabelle ministeriali di costo del lavoro come se fossero minimi retributivi del singolo lavoratore.
