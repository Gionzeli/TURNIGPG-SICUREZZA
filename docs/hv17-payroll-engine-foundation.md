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
- Il trattamento integrativo, le detrazioni familiari, gli oneri personali e il conguaglio restano non calcolati: richiedono dati ulteriori e un modulo dedicato. Non è ancora una simulazione del netto.
- Rafforzato `calculate2026SubstituteTax`: la tassazione al 5% richiede settore privato, reddito da lavoro dipendente 2025 entro 33.000 euro, conferma che l'incremento sia agevolabile e data di rinnovo CCNL compresa tra 2024 e 2026. La tassazione al 15% richiede settore privato, reddito 2025 entro 40.000 euro, assenza di rinuncia scritta e conferma dell'assenza dell'esclusione per trattamento integrativo speciale turistico.
- Fonti normative: Legge 30 dicembre 2024 n. 207, art. 1 commi 4–9 e art. 13 TUIR vigente nel 2026; Legge 30 dicembre 2025 n. 199 per le misure 2026 su rinnovi e maggiorazioni. Riferimenti: https://www.normattiva.it/eli/id/2024/12/31/24G00229/ORIGINAL ; https://www.normattiva.it/atto/caricaDettaglioAtto?atto.articolo.numero=13&atto.articolo.sottoArticolo=1&atto.articolo.tipoArticolo=0&atto.codiceRedazionale=086U0917&atto.dataPubblicazioneGazzetta=1986-12-31 ; https://lavoro.gov.it/notizie/pagine/legge-di-bilancio-2026-le-principali-misure-lavoratori-imprese-e-famiglie
- GitHub Actions sul commit codice `84a691395057ff0e9d6afc2ecd901febab17742a`: 100 test superati, 0 falliti. Il successivo aggiornamento della presente documentazione non modifica il codice testato.


## Trattamento integrativo 2026 e conguaglio annuale
- Nuovo modulo `italian-treatment-integrativo-2026.js`.
- Per reddito complessivo fino a 15.000 euro: riconosce fino a 1.200 euro rapportati ai giorni di lavoro solo se l'imposta lorda sui redditi di lavoro ammessi supera la detrazione da lavoro dipendente ridotta di 75 euro rapportati al periodo.
- Per reddito complessivo oltre 15.000 e fino a 28.000 euro: richiede imposta lorda complessiva e importo delle ulteriori detrazioni ammesse (familiari, lavoro dipendente, oneri e rate specificamente previste dalla norma). Il trattamento è la differenza positiva, entro il massimo annuo di 1.200 euro rapportato ai giorni di lavoro.
- Riconcilia il diritto annuale con il trattamento già erogato: saldo ancora da riconoscere e importo potenzialmente da recuperare sono esposti separatamente. Il recupero non è disposto automaticamente: occorre applicare le regole del sostituto d'imposta e del conguaglio.
- Oltre 28.000 euro non attribuisce il trattamento integrativo ordinario.
- Non deduce la spettanza dal solo livello/CCNL o dalla paga: richiede reddito complessivo fiscale, imponibile da lavoro, giorni, imposta lorda e detrazioni ammesse espliciti.
- Fonte: art. 1 D.L. 5 febbraio 2020 n. 3, convertito dalla L. 2 aprile 2020 n. 21, nel testo vigente dopo le modifiche della L. 30 dicembre 2024 n. 207; Normattiva: https://www.normattiva.it/atto/caricaDettaglioAtto?atto.articolo.numero=0&atto.codiceRedazionale=20G00013&atto.dataPubblicazioneGazzetta=2020-02-05 .
- Il nuovo modulo è isolato e non è ancora collegato al lettore cedolino o alla PWA. La CI del nuovo commit è in esecuzione; il conteggio definitivo dei test verrà registrato dopo il completamento.


- GitHub Actions sul commit codice `f17fed030adbffbc531560979afe71db60ace087`: 108 test superati, 0 falliti (inclusi 8 nuovi test sul trattamento integrativo 2026). Il commit documentale successivo non cambia il codice.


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


## Trattamento integrativo ordinario 2026 — controllo prudenziale
- Aggiunto `treatment-integrativo-2026.js`, separato dal calcolo IRPEF e dal netto.
- Per reddito complessivo rilevante non superiore a €15.000, il modulo confronta l'imposta lorda sui soli redditi di lavoro agevolabili con la detrazione art. 13 ridotta di €75 rapportati ai giorni di lavoro; se la condizione è soddisfatta, calcola il limite annuo di €1.200 rapportato ai giorni.
- Il reddito utile al beneficio deve essere fornito già classificato: include, quando presenti, le quote esenti dei regimi agevolati per docenti/ricercatori e impatriati e i redditi a cedolare secca, ed esclude abitazione principale e pertinenze. Il modulo non costruisce da solo questa base.
- Per la fascia oltre €15.000 e fino a €28.000 il risultato resta intenzionalmente non calcolato: occorre verificare l'intero elenco delle detrazioni tassativamente ammesse e confrontarle con l'imposta lorda complessiva. Nessun importo viene stimato in assenza di tale quadro.
- Oltre €28.000 il trattamento integrativo ordinario è indicato come non spettante; se risulta già erogato, il differenziale è segnalato come possibile recupero, non come debito definitivo.
- Il valore già erogato viene passato separatamente, coerente con il punto 391 della CU. La funzione aggrega solo il dato effettivamente erogato, non quello riconosciuto ma non pagato. In presenza di più CU non conguagliate, i dati vanno sommati; se una CU conguaglia tutte le precedenti, si usano i dati della CU di conguaglio.
- Fonti controllate: art. 1, comma 3, L. 207/2024 che modifica il D.L. 3/2020 (soglia €15.000 e riduzione di €75 della detrazione art. 13); istruzioni Agenzia delle Entrate 730/2026, periodo d'imposta 2025, sezione V e istruzioni per CU multiple. La Legge 199/2025 per il 2026 interviene sul trattamento integrativo speciale per il settore turismo, non modifica in questa sezione il trattamento integrativo ordinario. La regola standard è quindi implementata in modo conservativo, con verifica delle fonti prima del rilascio definitivo.
- Test dedicati per soglia, proporzione giorni, trattamento già pagato, fascia €15.000–€28.000 lasciata in revisione e reddito oltre soglia.
