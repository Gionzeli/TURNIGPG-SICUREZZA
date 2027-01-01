# Continuità progetto Turni GPG

Ultimo aggiornamento: 18 dicembre 2026

Questo documento è il punto di ripartenza del progetto se la conversazione ChatGPT viene cambiata o azzerata. Va letto prima di qualsiasi modifica al codice.

## 1. Repository e versione di riferimento

- Repository: https://github.com/Gionzeli/TURNIGPG-SICUREZZA
- Applicazione pubblicata: https://gionzeli.github.io/TURNIGPG-SICUREZZA/
- Versione di riferimento verificata nel repository: **3.600** (18 dicembre 2026).
- Commit di riferimento su `main`: `c4519e0626c6492e4b778cbf0e03c29b10d01e83`
- PR #53: riconoscimento delle causali 104 e congedi.
- PR #54: correzione cache/anteprima lettore turni, versione 3.471.
- PR #55: anteprima dei turni già presenti e allineamento cache/app alla 3.472.
- Deploy della 3.472: https://github.com/Gionzeli/TURNIGPG-SICUREZZA/actions/runs/49216291780

La versione 3.472 è stata pubblicata con esito deploy positivo. Questo non equivale a una verifica completa su ogni dispositivo o su ogni PDF reale.

## 2. REGOLA FONDAMENTALE: configurazioni protette

**Le configurazioni e i lettori dei TURNI e delle BUSTE PAGA sono da considerare congelati e protetti. Non modificarli, riscriverli, sostituirli, ripulirli o cambiarne le regole durante lo sviluppo della fase 2.**

In particolare:

- preservare il lettore PDF/OCR dei turni e le regole di riconoscimento Securpol e G4;
- preservare la suddivisione di una stessa giornata in più segmenti quando cambiano orario o postazione;
- preservare il riconoscimento di date, intervalli orari, postazioni e causali;
- preservare il lettore cedolini, le configurazioni di lettura e le associazioni delle voci paga già presenti;
- non modificare service worker, cache, versioni, importazione, salvataggio, calendario o archivi come effetto collaterale della fase 2.

Qualsiasi intervento futuro su questi componenti richiede:
1. motivazione e descrizione precisa del problema;
2. copia/confronto con la versione di riferimento;
3. test di regressione dedicati per turni e cedolini;
4. approvazione esplicita dell'utente prima di integrare o pubblicare.

La fase 2 deve essere sviluppata in moduli separati, senza alterare i lettori esistenti. Se una modifica protetta diventa davvero indispensabile, fermarsi e chiedere prima l'autorizzazione.

## 3. Stato della verifica dei turni

Nel test effettuato il 14 dicembre 2026, l'utente ha importato il PDF e ha controllato l'anteprima. Ha riferito che date, orari e postazioni risultavano corretti.

L'anteprima riportava:
- 10 turni da aggiornare;
- 1 turno nuovo;
- 0 già presenti (il testo copiato da Google "Cerca e trova" poteva contenere ripetizioni dovute alla divisione della pagina).

L'utente ha scelto **ANNULLA**, non OK, perché i turni erano già presenti nel calendario e non voleva sovrascriverli o modificarli. Di conseguenza:
- l'anteprima è stata verificata visivamente dall'utente;
- questa importazione non ha confermato alcuna modifica;
- non dichiarare che quei turni siano stati nuovamente salvati da questa prova.

La correzione #55 serve a mostrare l'anteprima anche quando i turni risultano già presenti, senza creare duplicati se non ci sono modifiche da applicare.

## 4. Requisiti del lettore turni da preservare

- Importare soltanto data, orario e postazione, più le causali di assenza/riposo pertinenti.
- Se nello stesso giorno cambia la postazione, dividere il turno in segmenti distinti con i rispettivi orari. Esempio: 06:00–14:00 Ronda; 14:00–18:00 Varco/Pronto Soccorso.
- Non fondere postazioni diverse in un unico turno indistinto.
- Gestire turni notturni che terminano il giorno successivo.
- Evitare duplicati e mostrare chiaramente gli stati NUOVO, CORREZIONE e GIÀ PRESENTE.
- Mantenere compatibilità con PDF Securpol e G4.
- Le causali 104, congedo parentale, congedo straordinario e altre assenze riconosciute dalla PR #53 devono restare distinte da ferie, permessi ordinari e riposi.

## 5. Lettore buste paga: protezione e requisiti

Il lettore cedolini e le sue configurazioni esistenti sono protetti quanto il lettore turni. La fase 2 non deve modificarli incidentalmente.

Requisiti già raccolti per il futuro verificatore:
- riconoscere in modo affidabile CCNL/CNEL, livello, paga base, scatti e indennità;
- leggere le voci economiche e le trattenute senza duplicare importi;
- distinguere riposi, riposi lavorati, permessi, ferie, malattia e causali tutelate;
- considerare INPS, IRPEF e addizionali regionali/comunali/provinciali come voci separate;
- calcolare lordo/netto e confrontare cedolino e turni con spiegazione delle discrepanze;
- gestire regole storiche per anno, territorio, contratto e accordi applicabili.

Valori emersi in precedenti esempi di cedolino (da trattare come riferimenti di test, non come regole universali): CCNL/CNEL HV17, livello 4, paga base di esempio € 1.468,88, scatti di esempio € 84,52, addizionale regionale Puglia di esempio € 67,49. Verificare sempre periodo, documento e fonte prima di usarli nei calcoli.

## 6. Fase 2: consulente del lavoro per vigilanza e sicurezza

Obiettivo: trasformare Turni GPG in un assistente/verificatore del lavoro per:
- Guardie Particolari Giurate (GPG);
- vigilanza privata;
- servizi di sicurezza;
- portierato.

Riferimento contrattuale iniziale indicato: CCNL Vigilanza Privata e Servizi di Sicurezza, codice CNEL HV17. Le regole devono essere versionate e verificate su fonti ufficiali e accordi applicabili; non codificare importi o percentuali come universali senza data e fonte.

Percorso consigliato:
1. analisi del codice esistente e mappa dei moduli, senza modifiche;
2. definizione di un archivio separato e versionato delle regole contrattuali/fiscali;
3. livelli, paga base, scatti e indennità;
4. maggiorazioni notturne, festive, domenicali e straordinari;
5. riposi, ferie, permessi, malattia e assenze;
6. INPS, IRPEF e addizionali per anno e territorio;
7. verificatore che confronta PDF turni e PDF cedolino e segnala le differenze;
8. test su copie anonime prima di qualunque rilascio.

Non iniziare la fase 2 finché non è stata fatta una ricognizione del repository e confermato che i componenti protetti resteranno invariati.

## 7. Privacy dei documenti e uso di Gemini/servizi cloud

Preferire elaborazione locale quando possibile. Se un servizio cloud/Gemini è realmente necessario:
- creare prima una copia del PDF con layout originale e dati identificativi oscurati localmente;
- oscurare nome/cognome, matricola, codice fiscale, IBAN, indirizzo, contatti, firme, QR/barcode e metadati identificativi;
- verificare che l'oscuramento sia effettivo e non una semplice sovrapposizione rimovibile;
- inviare solo la copia protetta e i dati strettamente necessari;
- mostrare un'informativa chiara e richiedere consenso esplicito;
- bloccare l'invio se la protezione non è verificata;
- non inserire chiavi API o segreti nel codice client della PWA.

Non dichiarare conformità GDPR completa senza una verifica specifica.

## 8. Regole operative per la nuova conversazione

All'avvio della nuova chat, fornire questo documento e chiedere di continuare dal repository indicato.

Prima di intervenire:
- controllare il commit attuale di `main` e le eventuali modifiche successive;
- leggere i file coinvolti e mappare le dipendenze;
- non presumere che i test sintetici equivalgano a test su documenti reali;
- non cambiare i componenti protetti;
- lavorare su branch separato e proporre una PR per le modifiche applicative;
- non fare merge o deploy senza approvazione esplicita dell'utente;
- comunicare separatamente: codice preparato, PR pronta, merge eseguito, deploy completato e testato sul dispositivo.

## 9. Prima attività alla ripartenza

1. Confermare che la baseline 3.472 e le configurazioni protette siano ancora intatte.
2. Fare una ricognizione del lettore turni e del lettore cedolini senza modificarli.
3. Preparare la struttura separata della fase 2 e il modello delle regole contrattuali versionate.
4. Procedere per piccoli passaggi verificabili, senza regressioni sui lettori esistenti.


## 10. Aggiornamento continuità e archivio di conoscenza — 18 dicembre 2026

- Versione presente su `main`: **3.600**. Le stringhe di versione/cache-buster in `index.html` e `sw.js` sono state allineate a 3.600; `updates.json` riporta 3.600 come voce più recente.
- Il deploy PWA della 3.600 è stato completato con successo. Il workflow separato dei controlli lettore ha avuto un errore di rete durante il checkout: i test successivi sono stati saltati, quindi non va descritto come un fallimento dei test di logica.
- Il lettore PDF locale resta il lettore primario. Gemini non deve essere introdotto come motore di lettura né richiesto ai collaboratori.
- Il file `document-learning-archive.js` è stato esteso con `knowledgeBase`, schema `turnigpg.hv17.knowledge-base.v1`, registro fonti, regole con decorrenze/condizioni/cautele e lista delle verifiche ancora aperte.
- La knowledge base iniziale registra: pausa retribuita art. 74 e recupero entro 30 giorni; divisori art. 115 (26 e 173); sistema 6+1+1 applicabile solo se effettivamente adottato; minimi distinti GPG e servizi fiduciari dal 1 dicembre 2026; mensilità aggiuntive; distinzione tra diritto contrattuale al buono pasto e relativa esenzione fiscale.
- Fonti catalogate: ASSIV, Filcams CGIL, Fisascat CISL, archivio articoli HV17, Ministero del Lavoro, INPS e Agenzia delle Entrate. Le regole fiscali ancora da verificare su fonte primaria sono marcate come tali e non devono essere trasformate in calcoli automatici definitivi.
- Il Learning Archive contiene esclusivamente regole generali e riferimenti: non deve contenere nomi, codici fiscali, matricole, IBAN, dati personali o importi individuali dei cedolini.
- Le modifiche future devono integrare questo archivio senza ricreare l'archivio documentale locale e senza modificare i lettori Turni/Busta paga protetti.
- Lavoro ancora necessario: acquisire il testo coordinato integrale HV17 e gli accordi aziendali applicabili; verificare puntualmente maggiorazioni, straordinari, riposi, ferie/permessi, retribuzione utile dei ratei, aliquote contributive e calcolo fiscale mensile prima di codificarli.


## 11. Quadro normativo generale per il Consulente — aggiornamento 18 dicembre 2026

Il Learning Archive `document-learning-archive.js` è stato ampliato con `legalFramework` e `payrollConstruction`.

Contenuti registrati:
- **CNEL / codice HV17:** ruolo dell'Archivio nazionale dei contratti collettivi e identificazione del CCNL applicato.
- **TULPS:** R.D. 773/1931, in particolare artt. 133-141; regolamento R.D. 635/1940; D.M. Interno 269/2010 e relativi allegati; ulteriori atti collegati. È esplicitato che queste fonti regolano autorizzazioni e requisiti professionali/organizzativi della vigilanza, non le maggiorazioni retributive.
- **Prospetto paga:** Legge 4/1953 e obbligo di indicare gli elementi retributivi e le trattenute, oltre al CCNL con codice alfanumerico unico secondo il testo aggiornato.
- **Orario e rapporto:** D.Lgs. 66/2003, D.Lgs. 81/2015 e Statuto dei lavoratori.
- **Previdenza e fiscalità:** D.Lgs. 314/1997, Legge 335/1995, nuovo Testo unico delle imposte sui redditi D.Lgs. 117/2026, Legge di Bilancio 2026 e Circolare INPS 6/2026.
- **TFR e INAIL:** Legge 297/1982/art. 2120 c.c.; D.P.R. 1124/1965 e fonti INAIL. È indicato che il premio INAIL è un onere datoriale, non una trattenuta ordinaria del lavoratore.
- **Schema completo della busta paga:** identificazione rapporto, retribuzione fissa, presenze e variabili, ratei, previdenza, fisco, totali/netto e quadratura finale; elencati dati necessari e divieti di inferenza.

Avvertenze:
- Il quadro è un indice strutturato con sintesi operative e collegamenti alle fonti, non la copia integrale di tutti gli atti o contratti. Per la consultazione normativa fa fede il testo vigente su Normattiva/Gazzetta Ufficiale e per il CCNL il testo depositato/accordi firmati.
- Le aliquote INPS effettive e le tariffe INAIL dipendono dai dati del datore e dalla posizione assicurativa; non sono codificate come valori universali.
- Il TULPS non va usato per calcolare retribuzione; serve a identificare il contesto regolamentare della vigilanza.
- Per le regole non ancora validate su fonte primaria, il Consulente deve mostrare “da verificare” e non effettuare calcoli automatici definitivi.
