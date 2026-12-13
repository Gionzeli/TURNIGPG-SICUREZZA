# Motore di calcolo HV17 — fondazione isolata

## Stato
Fondazione tecnica isolata, non ancora collegata ai calcoli della PWA e non utilizzabile per produrre un cedolino definitivo.

## Perimetro
- Codice CNEL di riferimento: HV17.
- Sezioni selezionabili: Vigilanza privata e Servizi di sicurezza.
- GPG: sezione e livello da confermare con decreto e contratto individuale.
- Portierato e sicurezza non armata: non classificati automaticamente dalla sola etichetta della mansione; occorre confermare la sezione contrattuale sul documento individuale.

## Regole già implementate
- Lettura orari e turni oltre mezzanotte.
- Saldo del periodo: le carenze dei giorni ordinari compensano il surplus ordinario prima di determinare lo straordinario netto.
- Esempio verificato: 6 ore e 12 ore, a fronte di 7h15 teoriche per giornata, producono 3h30 di surplus netto, non 4h45.
- Lavoro nel riposo settimanale e lavoro festivo esclusi dal saldo ordinario.
- Profilo contrattuale validato senza inferire la sezione dalla mansione.
- Calendario festività nazionali, Lunedì dell'Angelo e Santo Patrono configurabile.
- Maggiorazioni distinte per sezione; i casi sovrapposti non vengono sommati automaticamente.
- Ferie/permessi/malattia concorrono al saldo ore soltanto attraverso minuti di credito espliciti.

## Ferie e permessi annuali (giorni lavorativi)
### Vigilanza privata / GPG
- Sistema 5+1: 25 giorni ferie; 7 giorni di permesso di conguaglio/ROL; 6 giorni ex festività (5 festività soppresse + Santo Patrono); 1 giornata retribuita per il 4 novembre.
- Sistema 6+1+1: 23 giorni ferie; ROL/conguaglio, 6 giorni ex festività e permesso 4 novembre assorbiti dallo schema orario; non creare saldi aggiuntivi.
- Amministrativi 5+2: 22 giorni ferie; 3 giorni ROL; 6 giorni ex festività (5 festività soppresse + Santo Patrono); 1 giornata retribuita per il 4 novembre.
- Tecnico-operativi a 40 ore senza schema 5+1/6+1+1: 6 giorni ROL e 6 giorni ex festività; conversione in ore e permesso 4 novembre da verificare sulla distribuzione individuale.

### Servizi di sicurezza / fiduciari
- 22 giorni ferie su 5 giorni lavorativi; 26 giorni su 6 giorni lavorativi.
- 5 giorni annui di permessi ex festività.
- La distribuzione su 5 o 6 giorni deve essere dichiarata; il motore non la deduce dal solo monte ore.

### Saldi
Il modulo calcola il saldo soltanto da saldo iniziale, maturato e goduto esplicitamente forniti (es. da cedolino). Non inventa un rateo mensile né applica soglie di mese parziale non ancora validate per la specifica casistica. Il part-time richiede adeguamento secondo la distribuzione effettiva.

## Malattia — riepilogo contrattuale
- Trattamento indicato dalla fonte contrattuale: 100% per i primi 3 giorni di carenza; integrazione al 100% dal 4° al 180° giorno compreso.
- Comporto: fino a 240 giorni per più episodi nell'anno solare; fino a 300 giorni per unico episodio morboso nell'anno solare.
- Il modulo restituisce il riferimento contrattuale e il limite, ma non calcola l'importo netto: servono base giornaliera, indennità INPS, imponibili e storia delle assenze.
- Oltre il 180° giorno il trattamento economico resta in revisione manuale; non viene estrapolato.

## Riferimenti economici e maggiorazioni
- Divisore orario di riferimento: 173; divisore giornaliero da verificare per sezione e schema.
- Vigilanza privata: minimi pubblicati dal 01/12/2026: Q 2.434,74; 1 2.086,89; 2 1.946,09; 3 1.723,31; 4 1.528,88; 5 1.450,44; 6 1.350,44 euro.
- Servizi di sicurezza: minimi dal 01/12/2026: A 2.032,24; B 1.849,18; C 1.556,29; D 1.300,00; E 1.207,14 euro.
- GPG: straordinario feriale 30%, nel riposo 35%, festivo 40%; lavoro festivo 35%; domenicale 0,71 euro/ora; riposo lavorato con recupero e compenso 30%/40%.
- Servizi di sicurezza: festivo 40% diurno/50% notturno; domenicale 15%/20%; riposo lavorato 10%/15%; sesto giorno 10%; straordinario secondo fasce contrattuali.
- Le componenti di maggiorazione restano separate: cumuli e casi non risolti dalle fonti richiedono revisione.

## Fiscalità 2026 — funzioni isolate
- IRPEF lorda progressiva: 23% fino a 28.000 euro; 33% da 28.000 a 50.000; 43% oltre 50.000.
- Addizionale regionale Puglia 2026 aggiornata con D.P.G.R. n. 3 del 28/05/2026: 1,33% fino a 15.000; 2,13% oltre 15.000 e fino a 28.000; 3,23% oltre 28.000 e fino a 50.000; 3,33% oltre 50.000, applicata per scaglioni.
- Agevolazione 2026 del 5% sugli incrementi retributivi da rinnovi contrattuali 2024-2026 per reddito da lavoro dipendente 2025 non superiore a 33.000 euro; le voci agevolabili devono essere identificate dal cedolino.
- Imposta sostitutiva 15% su maggiorazioni/indennità notturne, festive, riposo e turni fino a 1.500 euro, per reddito da lavoro dipendente 2025 non superiore a 40.000 euro e salvo rinuncia scritta.
- INPS lavoratore: funzione disponibile solo se viene fornita l'aliquota corretta e l'eventuale massimale. Nessuna aliquota generica è inventata.
- Addizionale comunale, detrazioni lavoro/familiari e IRPEF netta restano da configurare e validare prima di qualsiasi stima del netto. Il modulo comunale accetta solo aliquota, soglia e modalità di esenzione esplicite; non assume aliquote comunali mancanti.

## Confronto turni/cedolino — adattatore isolato
- `hv17-reader-adapter.js` riceve direttamente le strutture restituite dai lettori protetti v3.467: `shifts` e `payroll_items`.
- I turni spezzati mantengono data, fascia oraria e postazione separati.
- Riposo settimanale classificato soltanto da date esplicitamente fornite; domenica, festività e Santo Patrono sono marcati separatamente.
- Riposo coincidente con festività, turno incompleto e 4 novembre generano avvisi; non si applicano cumuli automatici.
- Ferie, permessi e riposi senza turno restano nel blocco assenze e non diventano ore lavorate.
- Le voci cedolino sono conservate con codice, descrizione, importo ed evidenza originale; le descrizioni note generano soltanto categorie candidate.
- Il campione G4 permette una mappatura circoscritta codice+descrizione: 8002 ordinario in giorni; 8016 straordinario domenicale/festivo (quantità in ore ma categoria cumulativa ambigua); 8034 domenicale in ore; 8019 straordinario notturno in ore; 866 sesto giorno in giorni; 8025 straordinario feriale in ore.
- La mappatura G4 è applicata soltanto se azienda, codice e descrizione coincidono; non viene estesa a Securpol o ad altri layout. Le quantità non vengono dedotte dal solo importo.
- Il lettore protetto non espone sempre quantità e unità in campi separati: quando l'unità non è esplicita, le ore restano nulle e il confronto automatico viene bloccato.
- Le voci non riconosciute restano visibili; non vengono eliminate né trasformate in trattenute o competenze presunte.
- L'adattatore non modifica i lettori, non salva dati e non calcola importi. È ancora isolato: manca il collegamento alla PWA e una mappatura completa verificata per Securpol e G4.

## Non ancora implementato
- Ratei automatici e trattamento delle frazioni di mese per ferie/permessi, per ciascuna tipologia di rapporto.
- Trattamento completo di infortunio, maternità, congedi e assenze protette.
- Calcolo fiscale completo del netto: detrazioni lavoro/familiari, addizionale comunale, ulteriori regole regionali e conguaglio annuale.
- Calcolo TFR completo, rivalutazione e verifica della retribuzione utile.
- Collegamento dell'adattatore alla PWA e mappatura verificata delle quantità/ore per tutti i layout Securpol e G4.
- Confronto degli importi e delle maggiorazioni dopo la verifica della base oraria, aliquote e cumuli.
- Integrazione UI e persistenza.

## Salvaguardie
- Nessuna modifica a index.html, Service Worker, lettori PDF protetti, archivio documenti o dati esistenti.
- Nessun deploy e nessuna modifica al branch main.
- Prima dell'integrazione occorrono test contrattuali per ciascuna casistica e revisione delle fonti.

## Fonti contrattuali consultate
- FISASCAT CISL Roma e Lazio, CCNL Vigilanza Privata (HV17): https://fisascatcislromaelazio.it/contratti/vigilanza-privata
- FISASCAT CISL Roma e Lazio, CCNL Servizi Fiduciari (HV17): https://fisascatcislromaelazio.it/contratti/servizi-fiduciari
- Ministero del Lavoro, Legge di Bilancio 2026 (IRPEF 33%, agevolazioni rinnovi e maggiorazioni): https://www.lavoro.gov.it/notizie/pagine/legge-di-bilancio-2026-le-principali-misure-lavoratori-imprese-e-famiglie
- Regione Emilia-Romagna, aliquote addizionale regionale 2026: https://finanze.regione.emilia-romagna.it/tributi-regionali/imposte/addizionale-irpef/quanto-come-e-quando-si-paga
- Ministero del Lavoro, Decreto Direttoriale n. 50/2024 e tabelle costo medio orario (da non confondere con la paga base): https://www.lavoro.gov.it/temi-e-priorita-rapporti-di-lavoro-e-relazioni-industriali/focus/decreto-direttoriale-n.-50-dell8


## Riconciliazione assenze e saldi — modulo isolato
- `hv17-absence-reconciliation.js` legge il contratto reale del lettore v3.467: `attendance.days`, `leave.ferie`, `leave.permessi` e `shifts`.
- Confronta per data le causali esplicite ferie, permesso/ROL e malattia tra calendario turni e calendario presenze del cedolino.
- Il riposo resta una causale distinta; causali non riconosciute e date non valide generano avvisi e non vengono cancellate.
- Riporta maturato, goduto e residuo ferie/permessi solo se presenti nel risultato del lettore.
- Non ricalcola il saldo perché il lettore non fornisce in modo uniforme il saldo iniziale e l'unità; i null restano null e non vengono trasformati in zero.
- Non converte giorni in ore, non calcola importi e non interpreta l'assenza di una riga come zero ore.
- Il confronto è isolato e non è ancora collegato alla PWA.


## Retribuzione fissa mensile — modulo isolato
- `hv17-fixed-monthly-pay.js` calcola esclusivamente minimo tabellare, scatti di anzianità e, per Servizi di sicurezza, E.D.R. quando la condizione Fondo è esplicitamente verificata.
- Usa il livello, la sezione, la data di anzianità, la data di decorrenza e la percentuale part-time del profilo validato; applica il limite di sei scatti e la maturazione per periodi completi di tre anni.
- Il part-time riproporziona gli importi senza alterare il numero di scatti maturati.
- I confronti con paga base e scatti letti dal cedolino sono distinti; una differenza genera una revisione, non una diagnosi automatica di sotto-paga.
- L'E.D.R. fiduciario non viene incluso se lo stato del Fondo è ignoto.
- Il modulo restituisce lordo fisso mensile e annualizzazione su 14 mensilità; non calcola straordinari, indennità variabili, imponibili, contributi, IRPEF o netto.
- Test GitHub Actions sul commit `bb8a369bc6d4a3a6a223affdf76cab14ad27f070`: 73 test superati, 0 falliti.


## Maggiorazioni economiche — modulo di valorizzazione isolato
- `hv17-premium-pricing.js` valorizza i candidati contrattuali già risolti soltanto quando sono espliciti paga oraria/giornaliera di riferimento e quantità (ore o eventi).
- Per le maggiorazioni percentuali calcola esclusivamente l'incremento, senza duplicare la paga base.
- Supporta percentuali su base oraria, percentuali su paga giornaliera, indennità fisse per ora e importi per presenza.
- Se manca una quantità, una base o una regola verificata, l'importo resta nullo e la voce viene segnalata per revisione.
- Il totale resta nullo se anche una sola voce richiesta non è valorizzabile; i candidati sovrapposti non vengono cumulati automaticamente.
- Non determina autonomamente le ore straordinarie, la fascia notturna, la qualifica del giorno o i cumuli: questi dati devono provenire dal confronto turni/cedolino e dal profilo contrattuale verificato.
- Test GitHub Actions sul commit `df4c88d570d20adb8633c404b1b4322e9db16742`: 80 test superati, 0 falliti.


## TFR — quota corrente e rivalutazione isolate
- `italian-tfr.js` calcola la quota corrente dalla retribuzione utile esplicitamente fornita divisa per 13,5.
- L'eventuale contributo IVS dello 0,50% viene sottratto soltanto se l'applicabilità è confermata e viene fornito il relativo imponibile; non viene applicato automaticamente a tutti.
- I mesi maturati sono un dato esplicito: il modulo non deduce frazioni di mese da date incomplete.
- La rivalutazione usa il coefficiente percentuale ufficiale del periodo passato in input; non inventa un indice ISTAT mancante. La tassazione sostitutiva sulla rivalutazione è separata e predefinita al 17%, ma modificabile solo con input esplicito.
- Il saldo finale considera fondo iniziale, quota maturata, rivalutazione netta, anticipazioni e trasferimenti espliciti.
- Non calcola la tassazione separata finale, non decide la retribuzione utile, non ricostruisce anticipazioni non lette e non presume che il TFR sia rimasto in azienda anziché essere destinato a fondo pensione/Fondo Tesoreria.
- Test GitHub Actions sul commit `be9514478f188ce6383bb97171b6bb3c997e04f9`: 87 test superati, 0 falliti.

### Riferimenti metodologici TFR
- Art. 2120 c.c.: quota annua pari alla retribuzione utile divisa per 13,5; rivalutazione del fondo pregresso con 1,5% fisso più 75% della variazione FOI; frazioni di anno secondo le regole applicabili.
- Art. 3, ultimo comma, L. 297/1982: contributo aggiuntivo 0,50% nei casi previsti.
- Assolombarda, nota tecnica sul calcolo della rivalutazione TFR: https://www.assolombarda.it/servizi/fisco/documenti/la-rivalutazione-del-tfr
- Consulenti del Lavoro Milano, materiale tecnico sull'art. 2120 c.c.: https://consulentidellavoro.mi.it/wp-content/uploads/2023/07/4.-Il-Trattamento-di-Fine-Rapporto.pdf


## Aggiornamento fiscale territoriale 2026
- Corretta la tabella regionale: il profilo 2026 Puglia è ora identificato come tale e non viene più etichettato erroneamente come Emilia-Romagna.
- Aliquote Puglia 2026: 1,33% fino a 15.000 euro; 2,13% oltre 15.000 e fino a 28.000; 3,23% oltre 28.000 e fino a 50.000; 3,33% oltre 50.000.
- Aggiunta `calculateMunicipalAddizionale`: richiede aliquota, soglia e modalità di esenzione esplicite. Distingue esenzione a soglia piena ("cliff") da tassazione della sola eccedenza.
- Per Sannicandro di Bari è stata individuata sul portale istituzionale comunale la delibera di Consiglio n. 5 del 25/03/2026, con oggetto “Conferma aliquota addizionale IRPEF per l'anno 2026”, pubblicata dal 09/04/2026 al 24/04/2026. Il contenuto numerico dell'allegato PDF non è ancora stato verificato direttamente e non viene quindi codificata alcuna aliquota o soglia: la regola comunale resta non configurata fino alla verifica del testo deliberativo e del corrispondente dato MEF.
- Fonti ufficiali: Regione Puglia, aliquote 2026 https://cai.regione.puglia.it/it/web/tributi/addizionale-regionale-irpef/aliquote ; Gazzetta Ufficiale, comunicato 26A02801 https://www.gazzettaufficiale.it/atto/vediMenuHTML?atto.codiceRedazionale=26A02801&atto.dataPubblicazioneGazzetta=2026-06-10&tipoSerie=serie_generale ; MEF, interrogazione addizionale comunale Sannicandro di Bari 2026 https://www1.finanze.gov.it/finanze2/dipartimentopolitichefiscali/fiscalitalocale/nuova_addcomirpef/risultato.htm?cc=I053&lista=1&pagina=puglia.htm&pr=BA&r=1 .
- Test aggiornati: Puglia per scaglioni e modalità comunali esplicite. L'esecuzione CI sul commit aggiornato è ancora da confermare.


- Verifica aggiornata GitHub Actions sul commit `1b865ad436529f941895c31e1613d11aad6f51c0`: 89 test superati, 0 falliti (inclusi TFR, aliquote regionali Puglia e calcolo comunale configurabile).


## Detrazioni lavoro dipendente e agevolazioni fiscali 2026
- Nuovo modulo `italian-employee-tax-reliefs-2026.js`: calcola la detrazione ordinaria per lavoro dipendente, la maggiorazione di 65 euro nella fascia prevista, l'ulteriore detrazione fino a 1.000 euro tra 20.000 e 40.000 euro e la somma non imponibile per redditi complessivi fino a 20.000 euro.
- Le detrazioni ordinarie e ulteriori sono rapportate ai giorni di lavoro effettivi (input annuale 0–365).
- Per reddito complessivo fino a 15.000 euro, il minimo legale della detrazione ordinaria (690 euro per tempo indeterminato, 1.380 euro per tempo determinato) è applicato dopo il riproporzionamento ai giorni lavorati; il minimo non viene riproporzionato una seconda volta. Se non risultano giorni/reddito da lavoro dipendente, il minimo non viene attribuito.
- Test aggiunti per rapporti brevi di 30 giorni: verifica del minimo di 690/1.380 euro dopo il calcolo proporzionale. Fonte: istruzioni ufficiali Redditi PF 2026, sezione detrazione lavoro dipendente. Le percentuali della somma non imponibile sono selezionate usando il reddito da lavoro rapportato all'intero anno, ma applicate al reddito effettivo.
- Il modulo richiede conferma esplicita che la categoria di reddito sia ammessa; non attribuisce benefici a pensioni o categorie escluse.
- Per il periodo d'imposta 2026 resta applicabile il quadro transitorio della L. 207/2024: somma non imponibile fino a 20.000 euro e ulteriore detrazione fino a 1.000 euro tra 20.000 e 40.000 euro. Il Testo unico D.Lgs. 117/2026, art. 13, riordina le detrazioni con decorrenza 01/01/2027; la sua abrogazione/ricollocazione del comma 6 della L. 207/2024 non va anticipata al periodo d'imposta 2026. La maggiorazione di 65 euro resta disciplinata dall'art. 13 TUIR vigente nel 2026 per redditi complessivi oltre 25.000 e fino a 35.000 euro.
- Correzione: se il reddito da lavoro dipendente è zero o i giorni di lavoro sono zero, non viene attribuita alcuna detrazione da lavoro né la maggiorazione di 65 euro, anche se il reddito complessivo ricade in una fascia agevolata. Test di regressione dedicato.
- Il trattamento integrativo ordinario è gestito separatamente dal modulo `italian-treatment-integrativo-2026.js`; il calcolo annuale e il saldo del conguaglio restano distinti dal netto mensile.
- Rafforzato `calculate2026SubstituteTax`: la tassazione al 5% richiede settore privato, reddito da lavoro dipendente 2025 entro 33.000 euro, conferma che l'incremento sia agevolabile e data di rinnovo CCNL compresa tra 2024 e 2026. La tassazione al 15% richiede settore privato, reddito 2025 entro 40.000 euro, assenza di rinuncia scritta e conferma dell'assenza dell'esclusione per trattamento integrativo speciale turistico.
- Fonti normative: Legge 30 dicembre 2024 n. 207, art. 1 commi 4–9 e art. 13 TUIR vigente nel 2026; Legge 30 dicembre 2025 n. 199 per le misure 2026 su rinnovi e maggiorazioni. Riferimenti: https://www.normattiva.it/eli/id/2024/12/31/24G00229/ORIGINAL ; https://www.normattiva.it/atto/caricaDettaglioAtto?atto.articolo.numero=13&atto.articolo.sottoArticolo=1&atto.articolo.tipoArticolo=0&atto.codiceRedazionale=086U0917&atto.dataPubblicazioneGazzetta=1986-12-31 ; https://lavoro.gov.it/notizie/pagine/legge-di-bilancio-2026-le-principali-misure-lavoratori-imprese-e-famiglie
- GitHub Actions sul commit codice `84a691395057ff0e9d6afc2ecd901febab17742a`: 100 test superati, 0 falliti. Il successivo aggiornamento della presente documentazione non modifica il codice testato.


## Trattamento integrativo 2026 e conguaglio annuale
- Nuovo modulo `italian-treatment-integrativo-2026.js`.
- Per reddito complessivo fino a 15.000 euro: riconosce fino a 1.200 euro rapportati ai giorni di lavoro solo se l'imposta lorda sui redditi di lavoro ammessi supera la detrazione da lavoro dipendente ridotta di 75 euro rapportati al periodo.
- Per reddito complessivo oltre 15.000 e fino a 28.000 euro: richiede prima anche la capienza dell'imposta lorda sui redditi di lavoro agevolabili rispetto alla detrazione art. 13 ridotta di 75 euro rapportati ai giorni; solo dopo verifica l'imposta lorda complessiva e ogni categoria di detrazione ammessa separata, con importo esplicito anche quando pari a zero: familiari, interessi su prestiti/mutui ammessi, rate di recupero edilizio/energetico e altre rate residue ammesse dalla norma. Il trattamento è la differenza positiva tra detrazioni ammesse e imposta lorda, entro il massimo di 1.200 euro rapportato ai giorni.
- Riconcilia il diritto annuale con il trattamento già erogato: saldo ancora da riconoscere e importo potenzialmente da recuperare sono esposti separatamente. Il recupero non è disposto automaticamente: occorre applicare le regole del sostituto d'imposta e del conguaglio.
- Oltre 28.000 euro non attribuisce il trattamento integrativo ordinario.
- Non deduce la spettanza dal solo livello/CCNL o dalla paga: richiede una base reddituale specifica per il trattamento integrativo, già verificata e comprensiva delle quote esenti docenti/ricercatori e impatriati e dei redditi a cedolare secca, al netto dell'abitazione principale; richiede inoltre imponibile da lavoro, giorni, imposta lorda e detrazioni ammesse espliciti.
- Fonte: art. 1 D.L. 5 febbraio 2020 n. 3, convertito dalla L. 2 aprile 2020 n. 21, nel testo vigente dopo le modifiche della L. 30 dicembre 2024 n. 207; circolare Agenzia delle Entrate 4/E del 16 maggio 2025, par. 1.1 e nota 9; istruzioni ufficiali 730/2026, sezione V. Normattiva: https://www.normattiva.it/atto/caricaDettaglioAtto?atto.articolo.numero=0&atto.codiceRedazionale=20G00013&atto.dataPubblicazioneGazzetta=2020-02-05 .
- Il modulo è isolato e non è collegato al lettore cedolino o alla PWA. L'importo già pagato deve provenire dalla somma dei soli valori effettivamente erogati (punto 391 CU) delle CU non conguagliate; se una CU conguaglia tutte le precedenti, si utilizza soltanto la CU di conguaglio. I giorni sono quelli distinti, senza doppio conteggio dei rapporti contemporanei.
- Nuovo ponte `cu-treatment-integrativo-bridge-2026.js`: riceve il risultato dell'aggregatore CU e trasferisce automaticamente al calcolo TI soltanto reddito da lavoro aggregato, giorni distinti e trattamento effettivamente pagato. Reddito fiscale per il beneficio, imposta lorda e detrazioni restano input separati e verificati; il ponte rifiuta aggregazioni incomplete.


- Verifica GitHub Actions sul commit codice `257f9a938f59778f050b5d4bf77f073c6ea53f33`: 166 test payroll superati, 0 falliti; 5 test consulente superati, 0 falliti. Il successivo aggiornamento della documentazione non modifica il codice.


## Riconciliazione fiscale e previdenziale annuale
- Nuovo modulo `annual-tax-reconciliation-2026.js`: confronta imposta lorda IRPEF, detrazioni lavoro, ulteriori crediti espliciti, addizionali regionale/comunale, contributi lavoratore e imposte sostitutive con le trattenute annuali effettivamente lette dai cedolini/CU.
- Il trattamento integrativo maturato è riconciliato separatamente e sottratto dal saldo complessivo ancora da versare.
- Il modulo non decide aliquote, basi imponibili o detrazioni: tutti gli importi attesi devono provenire da calcoli verificati o documenti. Se manca un dato obbligatorio, il calcolo si ferma.
- Non restituisce un netto finale: è una riconciliazione annuale, non una busta paga simulata. Evita di sommare due volte trattenute già incluse in altri totali.
- Test GitHub Actions sul commit codice da confermare dopo completamento della CI.


- GitHub Actions sul commit codice `f643c3f242080c79c9c0793e984151c6cfba6510`: 116 test superati, 0 falliti. Il commit documentale successivo non modifica il codice.


## Aggiornamento adattatore cedolino — 13/12/2026

- Gli importi del lettore sono normalizzati senza confondere il formato italiano (es. `1.234,56`), il formato decimale con punto (`1234.56`) e i valori numerici già forniti dal lettore.
- Un importo non interpretabile resta `null` con stato `unparsed`: non viene trasformato in zero.
- I codici quantità G4 restano subordinati a società, codice e descrizione esatta. Un codice G4 non viene riutilizzato per Securpol o per una descrizione discordante.
- Le voci Securpol senza una mappatura documentata restano in revisione manuale; nessun codice è stato inventato.
- Test CI: 118 superati, 0 falliti (workflow GitHub Actions run 150).


## Mappatura campione Securpol / Zucchetti — 13/12/2026

La mappatura è basata sul cedolino Securpol Zucchetti presente nell'archivio, periodo settembre 2026. Si attiva soltanto con azienda `SECURPOL SPA` e corrispondenza esatta codice + descrizione; le varianti OCR non verificate restano manuali.

- Quantità e unità: `Z00001` retribuzione (giorni); `Z00250` ferie godute (giorni); `Z40030` straordinario 30% (ore); `000293` indennità lavoro domenicale (ore); `001226` buoni pasto (giorni); `001367` riposi non goduti 40% (giorni); `004095` piantonamento fisso diurno (giorni); `004096` indennità lavoro notturno SNPF (giorni); `004101` contributo COASCO figurativo (mese).
- Trattenute/altre voci: `400033` cessione salari; `ZPS000` trattenuta sindacale; `ZP9960` arrotondamento mese precedente.
- Contributi: `Z00000` IVS; `Z00055` FIS; `Z00071` CIGS; `000097` COASCO. La ripartizione non certa resta esplicitamente in revisione.
- Fondo sanitario `000729` è marcato come contributo a carico ditta, non trattenuta del lavoratore.
- Fiscalità: `F02000` imponibile IRPEF; `F02010` IRPEF lorda; `F02500` detrazioni lavoro dipendente; `F02801` ulteriore detrazione; `F03020` ritenute IRPEF; `F03321` imponibile sostitutiva; `F03326` imposta sostitutiva; `F09110` addizionale regionale; `F09130` addizionale comunale.
- Il parser legge la quantità immediatamente associata all'unità esplicita `ORE`, `GG` o `MESE`, anche quando il documento stampa cinque decimali (es. `40,50000 ORE`). Non scambia la base di calcolo per la quantità.
- Le ore straordinarie sono esposte come ruolo separato e non sommate alle ore ordinarie nel confronto grezzo; importi, aliquote e cumuli non sono ancora convalidati automaticamente.

Test CI aggiornati: 120 superati, 0 falliti (workflow run 159).


## Protezione confronto turni–cedolino — 13/12/2026

- Una voce senza quantità oraria esplicita resta `null`; non viene convertita in zero.
- La categoria interessata viene marcata `incomplete-payroll-data`, con differenza non calcolata e dettaglio della voce incompleta.
- Le righe retributive, fiscali e contributive fisse non bloccano da sole la verifica delle ore: il gate considera soltanto righe con categoria temporale.
- Le categorie non mappate restano fuori dal confronto e vengono elencate per revisione.
- Test CI aggiornati: 123 superati, 0 falliti (workflow run 174).


## Segni contabili e importi — 13/12/2026

- Gli importi tra parentesi vengono interpretati come negativi (es. `(64,00)` → `-64,00`), preservando i valori già negativi.
- La conversione non trasforma in importo numerico stringhe non riconosciute: restano `null` e `amountParseStatus: unparsed`.
- Importo, quantità, base e aliquota restano campi distinti. La base imponibile non viene sommata alle competenze o alle trattenute.
- Non viene prodotto un totale netto o lordo aggregato: le righe contabili non sono ancora riconciliate per periodo e per segno economico.
- Ultima verifica CI: 125 test superati, 0 falliti (workflow run 49120651001).


## Registro contabile strutturato — 13/12/2026

- Il risultato dell'adattatore espone `payrollLedger`, mantenendo ogni riga originale normalizzata con codice, descrizione, categoria contabile, ruolo, quantità/unità, base, aliquota, importo e stato di lettura.
- Competenze, benefit, trattenute, contributi dipendente, contributi azienda, contributi da verificare, imponibili, imposte, detrazioni, arrotondamenti e voci informative restano in gruppi distinti.
- I totali usano soltanto importi numerici letti esplicitamente; quantità, basi e aliquote non vengono mai convertite in importi.
- Le righe identiche per codice, descrizione, tipo importo e valore sono segnalate come possibili duplicati ed escluse dai totali automatici fino a verifica.
- I valori non letti restano null. Il registro non calcola netto o lordo finale e non sostituisce la riconciliazione fiscale.


- Chiarimento contabile: nel registro `amountKind` identifica la categoria economica effettiva (ad esempio `tax`), mentre `amountSourceField` conserva il campo tecnico da cui il lettore ha estratto il numero (ad esempio `competence`). Un'imposta non viene quindi presentata come competenza solo perché il lettore l'ha memorizzata in quel campo.
- Verifica CI successiva: 131 test superati, 0 falliti (workflow run 49121614971).


## Verifica separazione INPS e addizionali — 13/12/2026

- Nel campione Securpol, IVS dipendente resta nel gruppo contributi dipendente; non viene sommato alle trattenute fiscali.
- Le addizionali regionale e comunale restano trattenute distinte e non vengono confuse con gli imponibili IRPEF.
- I contributi non ancora attribuibili con certezza a dipendente o azienda rimangono in revisione; il contributo al fondo sanitario aziendale non entra nelle trattenute del lavoratore.
- Aggiunti test di regressione sui subtotali letti nel campione: trattenute €361,69; IVS €205,31; contributo aziendale €10,00; imposte €461,97; detrazioni €222,87; imponibili €2.016,45. Sono subtotali per categoria, non un calcolo del netto.


### Subtotali per singola voce contabile

Il registro espone anche `totalsByRole`: subtotali distinti per ruolo contabile, oltre ai totali per categoria. Nel campione Securpol questo mantiene separati IVS dipendente, IRPEF trattenuta, imposta sostitutiva, addizionale regionale e addizionale comunale. Le addizionali sono importi trattenuti nel cedolino e non vengono sommate all'imponibile IRPEF; l'eventuale residuo stampato nella descrizione non viene interpretato come importo mensile né come debito residuo calcolato. I ruoli senza importo numerico leggibile restano senza totale.


### Addizionale comunale: aliquota unica o scaglioni

Il calcolatore comunale accetta ora, in alternativa all'aliquota unica, una tabella esplicita di scaglioni progressivi. La soglia di esenzione e la relativa modalità (esenzione totale sotto soglia, tassazione dell'intera base al superamento oppure sola eccedenza) restano parametri obbligatori/espliciti: non vengono dedotti dal nome del Comune. Ogni configurazione deve essere verificata per Comune e anno d'imposta.

### INPS 2026: contributo aggiuntivo dell'1%

È stata aggiunta una funzione separata per il contributo aggiuntivo IVS dell'1% sulla quota annua che supera €56.224 nel 2026. Non si applica automaticamente a ogni dipendente: richiede una conferma esplicita di applicabilità basata sulla posizione assicurativa e riceve il progressivo annuo già utilizzato. Il massimale annuo, quando applicabile, deve essere passato in modo esplicito; €122.295 è il valore 2026 per le posizioni cui si applica quel massimale, non un valore universale per ogni lavoratore. La funzione calcola soltanto la quota incrementale del periodo e non modifica il contributo IVS ordinario. Riferimento: circolare INPS n. 6 del 30 gennaio 2026 e relativa comunicazione INPS sui valori contributivi 2026.

### Fonti normative controllate per le aliquote 2026

- IRPEF nazionale: art. 11 TUIR in vigore dal 1° gennaio 2026, aliquote 23% / 33% / 43%.
- Addizionale regionale Puglia 2026: D.P.G.R. n. 3 del 28 maggio 2026; aliquote effettive 1,33% / 2,13% / 3,23% / 3,33%. Non usare per il 2026 la tabella precedente 1,33% / 1,43% / 1,63% / 1,85%.
- Aliquota IVS dipendente: non viene codificata una percentuale universale per il CCNL HV17. La percentuale effettiva dipende dalla classificazione previdenziale dell'azienda e del lavoratore; il valore del cedolino campione resta un riscontro documentale, non una regola generale.
- Nel cedolino Securpol campione la voce `Z00000` riporta imponibile contributivo €2.234,00, aliquota stampata 9,19000% e trattenuta €205,31. Il motore ora può ricavare il 9,19% come diagnostica del singolo cedolino (`observed-payslip`), marcandolo esplicitamente come non riutilizzabile quale aliquota legale o predefinita. Per G4 non viene trasferita questa aliquota. Il reader adapter recupera anche base e aliquota stampate solo se coincidono azienda esatta `SECURPOL SPA`, codice `Z00000`, descrizione `CONTRIBUTO IVS` e importo trattenuto con la sequenza esplicita nell'evidenza Zucchetti (`base aliquota% importo`). La provenienza è marcata `SECURPOL-ZUCCHETTI-IVS-explicit-evidence-v1`; se un controllo non coincide, base e aliquota restano null. Questo parsing non trasforma il 9,19% in default e non viene applicato a G4.
- L'INPS chiarisce che l'aliquota dipende da attività/settore, dimensione aziendale, forma giuridica, qualifica e posizione del lavoratore; per identificare la classificazione servono CSC e Codici di Autorizzazione della posizione aziendale. Quindi una percentuale non si deduce dal solo CCNL o dal nome dell'azienda.
- Addizionale comunale Sannicandro di Bari: il portale comunale conferma l'esistenza della delibera di Consiglio n. 5 del 25/03/2026 (“Conferma aliquota addizionale IRPEF per l'anno 2026”), pubblicata dal 09/04/2026 al 24/04/2026. L'allegato PDF non è stato ancora letto/verificato nel contenuto numerico; aliquota e soglia non sono quindi hardcoded. Il motore richiede ancora parametri espliciti fino alla verifica del testo e del dato MEF.


## Più datori di lavoro e più CU — aggregazione preliminare 2026
- Nuovo modulo isolato `multiple-employer-cu-aggregation-2026.js`: somma importi esplicitamente mappati da più CU, mantenendo separati reddito da lavoro, altri redditi imponibili, IRPEF lorda e ritenute, addizionali, contributi, imposte sostitutive e trattamento integrativo già pagato.
- I periodi di lavoro sono uniti come intervalli di date: rapporti contemporanei non duplicano i giorni utili per le detrazioni. Il conteggio resta limitato a 365 giorni per il 2026.
- Una CU annuale conguagliata può sostituire CU periodiche dello stesso sostituto d'imposta (`supersedes`) e può includere CU periodiche di precedenti sostituti (`consolidates`), ma solo se gli identificativi sono dichiarati esplicitamente. Le CU incluse vengono escluse dai totali per evitare il doppio conteggio. Se il precedente sostituto ha già una CU annuale attiva, il caso viene bloccato per revisione.
- Se una CU annuale attiva coesiste con una CU periodica dello stesso sostituto non elencata tra quelle sostituite, oppure se la CU di un precedente datore è già coperta da una sua CU annuale, l'aggregazione viene bloccata per revisione.
- Identificativi duplicati, sostituti incoerenti, più CU annuali attive, importi mancanti e periodi non validi generano errori: zero deve essere indicato esplicitamente.
- L'IRPEF lorda riportata nelle CU è mantenuta come dato dichiarato per certificato, non trattata come imposta annuale ricalcolata. Il reddito complessivo utile a detrazioni e agevolazioni resta `null` finché non è completata la classificazione delle categorie reddituali.
- Il modulo non interpreta direttamente i quadri della CU, non decide le agevolazioni, non calcola IRPEF o netto e non stabilisce se una CU sia giuridicamente conguagliata: la classificazione e la mappatura restano conferme necessarie.
- Test dedicati per due datori, giorni sovrapposti, CU annuali che sostituiscono o consolidano altre CU, doppio conteggio, importi mancanti e casi ambigui.



## Detrazioni lavoro dipendente 2026: coerenza normativa e arrotondamenti — 13/12/2026

- Corretto il calcolo art. 13 TUIR: il rapporto dei giorni e i rapporti delle fasce di reddito sono troncati alle prime quattro cifre decimali.
- Il minimo effettivo di €690 (tempo indeterminato) o €1.380 (tempo determinato) viene applicato dopo la proporzione per il periodo di lavoro, non prima. Il precedente calcolo che moltiplicava il minimo per i giorni è stato eliminato.
- La detrazione aggiuntiva di €65 per redditi oltre €25.000 e fino a €35.000 resta distinta dalla detrazione ordinaria ed è rapportata ai giorni.
- L'ulteriore detrazione L. 207/2024 (fino a €1.000, con riduzione tra €32.000 e €40.000) è esposta separatamente: non viene confusa con la detrazione art. 13. Anche la somma non imponibile per redditi fino a €20.000 resta separata e non entra nel totale delle detrazioni IRPEF.
- Per evitare classificazioni arbitrarie, la funzione richiede il reddito da lavoro dipendente separatamente dal reddito complessivo utile alle detrazioni. Se il reddito da lavoro è zero, non attribuisce detrazioni da lavoro.
- Fonti: art. 13 TUIR, testo vigente al 13/12/2026; L. 207/2024, art. 1, commi 4-9. Il calcolo resta preliminare e richiede basi reddituali classificate e verificate.

## Conguaglio annuale collegato alle CU aggregate — 13/12/2026

- Aggiunto `annual-tax-reconciliation-cu-bridge-2026.js`: il conguaglio riceve le ritenute effettive dal risultato delle CU dopo esclusione delle certificazioni sostituite o consolidate.
- Il bridge verifica che il trattamento integrativo sia stato calcolato sugli stessi importi CU effettivamente pagati (punto 391), sullo stesso reddito da lavoro e sugli stessi giorni distinti. Se uno dei valori non coincide, blocca la riconciliazione.
- Il punto 392 (trattamento riconosciuto ma non erogato) non viene sommato al pagato.
- IRPEF, addizionali regionale/comunale, contributi lavoratore e imposte sostitutive restano voci separate. Le imposte attese e le basi di calcolo devono essere fornite esplicitamente; il bridge non deduce aliquote o imponibili dai totali CU.
- L'IRPEF lorda dichiarata nelle CU è mostrata come riferimento, non viene trattata automaticamente come IRPEF attesa.
- Il trattamento integrativo non viene descritto come debito fiscale: un saldo positivo è credito ancora da erogare al lavoratore; un saldo negativo è solo un importo potenzialmente da recuperare, subordinato alle verifiche e alle regole di recupero.
- Test dedicati per coerenza tra CU, trattamento integrativo, giorni distinti e blocco dei dati discordanti.


### Trattamento integrativo e CU di precedenti datori: punti 391, 398 e 400

La mappatura del trattamento integrativo nelle CU conguagliate ora distingue:
- punto 391: trattamento erogato dal sostituto che rilascia la CU, al netto dei recuperi e degli importi da recuperare indicati nelle istruzioni;
- punto 398: trattamento erogato dai precedenti sostituti, riportato nella CU finale;
- punto 400: trattamento dei precedenti sostituti recuperato in sede di conguaglio.

Per le CU attive, l'importo effettivamente pagato usato dal bridge è calcolato come somma del punto 391 più il punto 398 meno il punto 400. Le CU precedenti incluse nel conguaglio vengono comunque escluse dai totali generali: il loro trattamento è recuperato dai campi di dettaglio della CU finale, senza sommare di nuovo la vecchia CU. Il punto 392 (riconosciuto ma non erogato) non entra nel pagato. Se il recupero del punto 400 supera il precedente erogato del punto 398, il dato viene bloccato.
Fonte: istruzioni Agenzia delle Entrate CU 2026, punti 390-400 (modello riferito al periodo d'imposta 2025). La struttura dei campi è usata qui come schema di mappatura; per il conguaglio definitivo dell'anno d'imposta 2026 andranno verificate le istruzioni CU 2027 e le eventuali modifiche. La documentazione applicativa paghe conferma la distinzione tra punti 391, 398 e 400.


## Addizionale comunale: separazione acconto/saldo e anno di competenza — 13/12/2026

Il totale comunale non viene più trattato come un unico importo indistinto. L'aggregazione richiede tre campi semantici separati:
- `withheldMunicipalAddizionaleTaxYearAdvance`: acconto riferito all'anno d'imposta oggetto del conguaglio;
- `withheldMunicipalAddizionaleTaxYearBalance`: saldo riferito allo stesso anno d'imposta;
- `withheldMunicipalAddizionaleFollowingYearAdvance`: acconto relativo all'anno successivo.

Il conguaglio annuale somma solo acconto e saldo dell'anno corrente; l'acconto dell'anno successivo resta esposto separatamente e non viene sottratto dall'imposta dell'anno precedente. Tutti e tre gli importi sono obbligatori, anche se pari a zero: il mapping deve essere verificato sul modello CU effettivamente applicabile all'anno. Non si presume che i numeri dei punti CU restino invariati tra annualità.

La distinzione è coerente con le istruzioni 730/2026, che separano le ritenute di acconto comunale, saldo e acconto dell'anno successivo (C11, C12 e C13; dati CU 26, 27 e 29). Queste istruzioni riguardano il periodo d'imposta 2025: prima di mappare le CU relative al 2026 occorrerà verificare il modello e le istruzioni CU 2027.
Fonti: Agenzia delle Entrate, Quadro C 730/2026 e istruzioni Redditi PF 2026; Dipartimento delle Finanze, archivio aliquote comunali per anno.


## Addizionali regionali e comunali 2026: regole con fonte verificata

- Aggiunta una funzione regionale con aliquote Puglia 2026 ricavate dal DPGR n. 3 del 28 maggio 2026: 1,33%, 2,13%, 3,23%, 3,33% per i quattro scaglioni. Fonte primaria: Regione Puglia e BURP.
- Per le altre Regioni non è impostata un'aliquota predefinita: servono scaglioni ufficiali 2026, fonte e conferma esplicita.
- Aggiunto un wrapper comunale rigoroso: richiede codice e denominazione del Comune, anno 2026, regola aliquota/scaglioni, soglia e modalità di esenzione, fonte della delibera e conferma della verifica. Il semplice valore di aliquota non basta.
- In entrambi i casi resta da controllare il domicilio fiscale alla data prevista dalla legge. Non si presume che il Comune del luogo di lavoro coincida con quello fiscalmente competente.
- Il Dipartimento delle Finanze pubblica elenchi comunali distinti per annualità e aggiornati con le delibere; l'aliquota va quindi letta per Comune e anno, non copiata da un anno precedente.


### Detrazioni lavoro: controllo reddito effettivo

L'ulteriore detrazione da lavoro dipendente (fasce oltre 20.000 e fino a 40.000 euro) non viene riconosciuta se il reddito da lavoro dipendente è zero o se non risultano giorni di lavoro. La sola presenza di redditi complessivi in quella fascia non è sufficiente. Test di regressione aggiunto per il caso di redditi non da lavoro pari a 30.000 euro e nessun reddito da lavoro dipendente.


## Aggiornamento INAIL e completezza del costo aziendale — 13/12/2026

- Nuovo modulo isolato `inail-premium-engine-2026.js`: calcola il premio soltanto dalla retribuzione imponibile INAIL del periodo e dal tasso applicato per mille comunicato per la PAT.
- Richiede riferimento PAT, gestione tariffaria, voce, decorrenza del tasso, fonte e conferma separata della verifica di imponibile e aliquota.
- Non deduce il tasso dal CCNL, dal settore GPG o dal nome dell'azienda; non confonde tasso medio nazionale, tasso applicabile e tasso effettivamente applicato.
- Non applica automaticamente minimali, oscillazioni, sconti o agevolazioni. Il tasso da inserire deve essere quello applicato per la PAT e il periodo, dopo le rettifiche/agevolazioni già riconosciute dall'INAIL. Il premio restituito diventa una voce `inail` utilizzabile nel prospetto mensile.
- Il costo mensile segnala come incompleto il prospetto se manca una voce TFR o INAIL. Un importo zero deve essere indicato esplicitamente con fonte e verifica: non equivale a una voce mancante.
- L'aggregazione annuale distingue anno calendario completo da copertura completa delle componenti. Dodici mesi presenti non bastano a dichiarare il costo annuale completo se anche un solo mese è privo delle componenti obbligatorie.
- Il TFR corrente e la rivalutazione del fondo pregresso restano righe distinte; le agevolazioni INPS già sottratte dai contributi aziendali netti vengono esposte per controllo ma non sottratte una seconda volta.
- Test GitHub Actions sul commit `0987135bac09751c5c723cfef920f4917fe0edb7`: 231 test motore payroll superati, 0 falliti; 5 test consulente superati, 0 falliti.

### Decorrenza del tariffario contrattuale HV17

- La tabella economica attualmente codificata è uno snapshot con decorrenza 1° dicembre 2026 e fine validità 31 dicembre 2026.
- Il motore rifiuta date precedenti al 1° dicembre 2026 e date successive al 31 dicembre 2026: non applica i minimi di dicembre retroattivamente e non li proietta automaticamente nel 2027.
- Per il periodo successivo al 31 dicembre 2026 servirà acquisire e verificare il rinnovo o l'eventuale accordo di proroga prima di creare una nuova versione delle regole.
- Fonti: Archivio nazionale CNEL (fonte ufficiale per i testi contrattuali e codice HV17); accordo economico 16 febbraio 2024 e tabelle retributive con decorrenza 1° dicembre 2026 pubblicate da Filcams CGIL.
- Fonti INAIL: circolare n. 25 del 28 maggio 2026 sui limiti minimi di retribuzione imponibile; comunicazione del tasso applicabile della PAT 2026; decreto ministeriale 2 aprile 2026 e circolare INAIL n. 28 del 12 giugno 2026 sulle oscillazioni tariffarie.


## Benchmark ministeriale del costo del lavoro — dicembre 2026

Aggiunto il modulo isolato `ministerial-labor-cost-benchmark-2026.js`, basato sulle tabelle del D.D. Ministero del Lavoro n. 50/2024 aggiornate con decorrenza dicembre 2026.

Valori di riferimento per i livelli più utili al confronto:

| Sezione / profilo | Livello | Costo annuo ministeriale | Costo orario |
|---|---:|---:|---:|
| Vigilanza, tecnico-operativo diurno | IV | € 33.950,74 | € 21,52 |
| Vigilanza, tecnico-operativo notturno | IV | € 35.378,23 | € 22,42 |
| Vigilanza, antirapina | IV | € 34.781,35 | € 22,04 |
| Servizi di sicurezza | D | € 27.695,57 | € 17,27 |

- La tabella memorizza anche i livelli restanti pubblicati dal Ministero per i tre profili della vigilanza e per i servizi di sicurezza.
- Ore mediamente lavorate riportate dalle tabelle: 1.578 per i profili della vigilanza; 1.604 per i servizi di sicurezza.
- Il benchmark è disponibile esclusivamente per dicembre 2026: il motore non lo proietta su altri mesi o anni.
- È stato aggiunto un confronto matematico fra costo effettivo annuo diviso per le ore annue effettivamente lavorate e costo orario ministeriale.
- Il confronto non costituisce giudizio di conformità, parere di congruità o certificazione del costo. Il decreto ministeriale specifica che i valori possono oscillare per benefici di legge, gestione aziendale, accordi di secondo livello e obblighi di sicurezza; gli integrativi territoriali possono aggiungersi.
- Il benchmark ministeriale è un riferimento medio nazionale e non sostituisce il calcolo individuale basato su posizione INPS, PAT/tasso INAIL, TFR, fondi, turnazione e costi effettivi dell'impresa.

Fonte primaria: Ministero del Lavoro e delle Politiche Sociali, D.D. n. 50/2024, tabelle di costo medio orario con decorrenza dicembre 2026. Il decreto determina i valori nazionali e ne precisa le possibili oscillazioni (artt. 1–2).


- Il benchmark accetta i livelli numerici dell'app per la vigilanza (ad esempio `4`) e li associa all'etichetta ministeriale romana corrispondente (`IV`); conserva anche il livello originariamente inserito per tracciabilità.


### Salvaguardia del confronto con il benchmark ministeriale

- Il confronto richiede sezione contrattuale, livello, tipologia di servizio e data del costo effettivo, e blocca il calcolo se non coincidono con il profilo e la decorrenza della tabella ministeriale.
- Il livello numerico vigilanza `4` viene normalizzato in `IV`; la sezione servizi di sicurezza usa livelli letterali da `E` ad `A`.
- Portierato e sicurezza non armata non vengono convertiti automaticamente nel benchmark servizi di sicurezza: prima va verificato che il contratto individuale e l'inquadramento ricadano effettivamente nella sezione HV17 servizi di sicurezza.
- Il confronto è matematico e non formula giudizi di legittimità, congruità o correttezza dell'inquadramento.


### Indennità giornaliera per servizio notturno GPG

- Il resolver HV17 ora propone la voce separata prevista dall'art. 110 soltanto per la sezione vigilanza privata e soltanto quando il servizio notturno è dichiarato.
- La tipologia di servizio deve essere indicata esplicitamente: zona stradale/trasporto-scorta valori (€ 5,61 per presenza) oppure piantonamento fisso/sala conta/centrale operativa (€ 4,18 per presenza).
- Se la tipologia non è dichiarata, la voce resta in revisione manuale; non viene scelta in base alla sola postazione o alla mansione generica.
- Il pricing richiede una quantità esplicita di presenze, non converte le ore notturne in presenze automaticamente.
- Il resolver segnala la revisione del cumulo quando questa indennità coesiste con altre maggiorazioni. Non presume che sia sempre cumulabile con domenicale, festivo, riposo o straordinario.
- Non è applicata ai servizi di sicurezza/portierato non armato: la relativa sezione ha regole distinte.


### Indennità giornaliera di rischio GPG

- Aggiunta come voce distinta prevista dall'art. 110: € 3,12 per presenza in zona stradale/trasporto-scorta valori/antirapina e € 0,65 per presenza in piantonamento fisso/sala conta/centrale operativa.
- La tipologia di servizio deve essere fornita esplicitamente; il motore non la deduce dal turno o dalla postazione.
- L'importo viene valorizzato per presenza effettiva dichiarata, non per ora.
- Se coesiste con l'indennità notturna o altre maggiorazioni, il totale rimane sospeso fino alla verifica del cumulo. Il motore mostra le singole voci senza sommarle automaticamente.
- Queste indennità appartengono alla sezione Vigilanza privata e non vengono trasferite ai servizi di sicurezza/portierato.
- Riferimento testuale: CCNL HV17, art. 110; tabella economica Filcams CGIL vigilanza privata, accordo 16 febbraio 2024, con importi giornalieri dei servizi prestati.


### Distinzione guidata tra portierato e vigilanza privata

- Aggiunta `suggestHv17SectionForActivity`: propone una sezione soltanto dopo aver raccolto due informazioni esplicite, cioè se il servizio richiede decreto GPG e se presenta speciali esigenze di sicurezza.
- Portierato, reception e controllo accessi senza decreto GPG e senza speciali esigenze possono essere candidati alla sezione Servizi di sicurezza; il suggerimento non sostituisce la verifica del contratto individuale e delle attività effettive.
- Se il decreto GPG è richiesto, viene proposto come candidato Vigilanza privata, sempre con conferma contrattuale.
- Dati mancanti, incoerenti o attività non riconosciute producono revisione manuale; nessuna sezione viene assegnata automaticamente.
- La distinzione è coerente con la sfera applicativa HV17 che ricomprende il controllo accessi e i servizi di portierato/reception tra i servizi di sicurezza quando non ricorrono le condizioni che richiedono l'impiego di GPG. Fonti: testo consolidato HV17, sfera applicativa; FISASCAT CISL, CCNL Servizi Fiduciari, campo di applicazione.
