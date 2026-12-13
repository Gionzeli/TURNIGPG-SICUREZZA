# Motore di calcolo HV17 — fondazione isolata

## Stato
Fondazione tecnica isolata, non ancora collegata ai calcoli della PWA e non utilizzabile per produrre un cedolino definitivo.

## Perimetro
- Codice CNEL di riferimento: HV17.
- Sezioni selezionabili: Vigilanza privata e Servizi di sicurezza.
- GPG: sezione e livello da confermare con decreto e contratto individuale.
- Portierato e sicurezza non armata: non classificati automaticamente dalla sola etichetta della mansione; occorre confermare la sezione contrattuale sul documento individuale.

## Regole già implementate nel modulo isolato
- Lettura orari e turni oltre mezzanotte.
- Saldo del periodo: le carenze dei giorni ordinari compensano il surplus ordinario prima di determinare lo straordinario netto.
- Esempio verificato: 6 ore e 12 ore, a fronte di 7h15 teoriche per giornata, producono 3h30 di surplus netto, non 4h45.
- Lavoro nel riposo settimanale e lavoro festivo sono esclusi dal saldo ordinario e restituiti in contatori separati.
- Ferie/permessi/malattia concorrono al saldo soltanto attraverso minuti di credito espliciti; non vengono dedotti automaticamente.
- Il modulo non assegna percentuali di maggiorazione né importi ai turni festivi o di riposo.

## Riferimenti economici e limiti
- Divisore orario di riferimento: 173, soggetto a verifica sul trattamento applicabile.
- Vigilanza privata: tabella mensile pubblicata con decorrenza 01/12/2026: Q 2.434,74; 1 2.086,89; 2 1.946,09; 3 1.723,31; 4 1.528,88; 5 1.450,44; 6 1.350,44 euro.
- Scatti singoli pubblicati: Q 31,30; 1 26,12; 2 23,83; 3 22,46; 4 21,13; 5 20,52; 6 19,66 euro.
- Servizi di sicurezza: la fonte sindacale consultata riporta una tabella con decorrenza 01/07/2025, mentre la pagina tabellare consultata mostra decorrenza 01/04/2026 e un ulteriore aggiornamento 01/12/2026 come futuro non ancora esposto nei valori. Il motore quindi non incorpora importi 2026 per questa sezione finché non viene verificata la tabella completa applicabile.
- Il costo medio orario ministeriale non viene trattato come paga base.

## Non ancora implementato
- Tabelle complete e storicizzate per tutte le decorrenze e sezioni.
- Regole e percentuali per straordinario feriale, notturno, domenicale, festivo e riposo.
- Regole di cumulabilità/non cumulabilità quando una festività cade di domenica o coincide con riposo.
- Festività retribuite non lavorate e relativi ratei.
- Ferie, ROL, ex festività, permessi, malattia, infortunio e maternità.
- INPS, IRPEF, addizionali territoriali, detrazioni, TFR e netto.
- Confronto automatico turni/cedolino.
- Integrazione UI e persistenza.

## Salvaguardie
- Nessuna modifica a index.html, Service Worker, lettori PDF protetti, archivio documenti o dati esistenti.
- Nessun deploy e nessuna modifica al branch main in questa fase.
- Prima dell'integrazione occorrono test contrattuali per ciascuna casistica e revisione delle fonti.
