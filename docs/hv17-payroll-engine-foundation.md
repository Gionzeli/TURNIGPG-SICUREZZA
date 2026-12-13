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
- Le regole di maggiorazione sono ora archiviate in un modulo HV17 versionato e separate per sezione; i test impediscono di trasferire percentuali tra GPG e Servizi di sicurezza. Il modulo restituisce componenti candidate distinte e non le somma automaticamente.

## Riferimenti economici e limiti
- Divisore orario di riferimento: 173, soggetto a verifica sul trattamento applicabile.
- Vigilanza privata: tabella mensile pubblicata con decorrenza 01/12/2026: Q 2.434,74; 1 2.086,89; 2 1.946,09; 3 1.723,31; 4 1.528,88; 5 1.450,44; 6 1.350,44 euro.
- Scatti singoli pubblicati: Q 31,30; 1 26,12; 2 23,83; 3 22,46; 4 21,13; 5 20,52; 6 19,66 euro.
- Servizi di sicurezza: minimi pubblicati dal 01/12/2026: A 2.032,24; B 1.849,18; C 1.556,29; D 1.300,00; E 1.207,14 euro. Sei scatti triennali per A-D (21, 19, 17, 15 euro); livello E senza scatti e previsto per i primi 9 mesi aziendali. E.D.R. 30 euro salvo imprese in regola con i versamenti al Fondo di assistenza sanitaria integrativa.
- Il costo medio orario ministeriale non viene trattato come paga base.

## Maggiorazioni HV17 registrate (componenti non sommate automaticamente)\n\n### Vigilanza privata / GPG\n- Straordinario feriale: 30%.\n- Straordinario nel giorno di riposo settimanale: 35%.\n- Straordinario festivo: 40%.\n- Lavoro festivo: 35%.\n- Lavoro domenicale: indennità di 0,71 euro per ora.\n- Riposo settimanale lavorato: recupero del riposo e compenso del 30% della retribuzione giornaliera se recuperato entro il settimo giorno, 40% se oltre il settimo.\n- Lavoro notturno: indennità giornaliera di 5,61 euro per zona stradale/trasporto e scorta valori, oppure 4,18 euro per piantonamento fisso/sala conta/centrale operativa.\n\n### Servizi di sicurezza / fiduciari (portierato non GPG se inquadrato in questa sezione)\n- Lavoro festivo: 40% diurno, 50% notturno.\n- Lavoro domenicale: 15% diurno, 20% notturno (decorrenza 01/01/2025).\n- Riposo settimanale lavorato: recupero del riposo e compenso del 10% della retribuzione giornaliera se recuperato entro il settimo giorno, 15% se oltre.\n- Sesto giorno: 10%.\n- Straordinario feriale diurno: 25% fino alla 48ª ora settimanale, 30% dalla 49ª; notturno feriale 35%; festivo/domenicale diurno 50%, notturno 60%.\n\nLe fonti consultate non risolvono in modo sufficiente tutti i casi di cumulo tra festività, domenica, riposo, notte e straordinario. Il motore conserva le componenti distinte e richiede revisione invece di sommarle automaticamente.\n\n## Calendario festività implementato nel modulo isolato\n- Festività nazionali italiane a data fissa e Lunedì dell'Angelo calcolato per anno.\n- Santo Patrono soltanto quando la data locale viene configurata esplicitamente.\n- Il 4 novembre è segnalato separatamente come permesso contrattuale HV17 Vigilanza privata, non come festività nazionale; nel sistema 6+1+1 va verificato l'assorbimento.\n- Domenica e festività restano due attributi distinti: la coincidenza non produce automaticamente una doppia maggiorazione.\n\n## Non ancora implementato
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
\n\n## Fonti contrattuali consultate\n- FISASCAT CISL Roma e Lazio, CCNL Vigilanza Privata (HV17): https://fisascatcislromaelazio.it/contratti/vigilanza-privata\n- FISASCAT CISL Roma e Lazio, CCNL Servizi Fiduciari (HV17): https://fisascatcislromaelazio.it/contratti/servizi-fiduciari\n- Ministero del Lavoro, Decreto Direttoriale n. 50/2024 e tabelle costo medio orario (da non confondere con la paga base): https://www.lavoro.gov.it/temi-e-priorita-rapporti-di-lavoro-e-relazioni-industriali/focus/decreto-direttoriale-n.-50-dell8\n