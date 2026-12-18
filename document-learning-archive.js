// Archivio documentale HV17: solo regole di lettura generiche, mai dati personali o importi individuali.
export const DOCUMENT_LEARNING_ARCHIVE = Object.freeze({
 id:"turnigpg-hv17-reference",version:"1.1.0",updated:"2026-12-08",
 scope:{employers:["G4","Securpol"],services:["GPG","servizi di sicurezza","portierato"]},
 contract:{
  cnel:"HV17",validityThrough:"2026-12-31",
  sources:["https://www.filcams.cgil.it/article/vigilanza_privata/vigilanza_privata_e_servizi_di_sicurezza_-_16_febbraio_2024","https://fisascatcislromaelazio.it/contratti/vigilanza-privata","https://fisascatcislromaelazio.it/contratti/servizi-fiduciari"],
  classification:{
   gpg:"Vigilanza privata armata: livelli Q, 1, 2, 3, 4, 5, 6.",
   security:"Servizi di sicurezza/servizi fiduciari: livelli A, B, C, D, E.",
   portierato:"Categoria operativa richiesta dall'app; non presumere una scala retributiva autonoma. Inquadramento da determinare in base a mansioni effettive e disciplina applicabile."
  },
  guardrails:["Non convertire livelli Q/1-6 in livelli A-E o viceversa.","Il nome del servizio non basta per determinare il livello.","Non trattare portierato come terza scala salariale.","Non usare importi dei campioni come minimi contrattuali.","Verificare sempre accordi, decorrenze e territorio del periodo del cedolino."]
 },
 payroll:{
  securpol_zucchetti:{
   pages:["statino presenze","elementi della retribuzione","voci variabili del mese","totali e ratei"],
   rules:["Separare statino presenze e voci retributive.","Paga base e scatti sono celle distinte sotto le rispettive intestazioni.","Importo base, riferimento, trattenute e competenze sono colonne diverse.","Non confondere imponibile INPS/INAIL/IRPEF con paga base, competenze o netto.","Ferie, permessi e ratei non sono paga base."]
  },
  g4:{
   columns:["CODICE","DESCRIZIONE VOCE","ORE/GIORNI","BASE","COMPETENZE","TRATTENUTE","DATI STATISTICI"],
   rules:["Retribuzione di fatto, P.B.T.C. e scatti anzianità sono distinti.","Associare ogni importo alla propria riga e colonna.","Non confondere BASE, COMPETENZE e DATI STATISTICI.","Contributi, imponibili, IRPEF, trattenute, netto e ratei sono categorie distinte."]
  },
  rules:["Verificare visivamente intestazione, riga e colonna della cella.","Se due importi sono candidati, lasciare il campo non riconosciuto e segnalare il conflitto.","Non dedurre valori o calcolare maggiorazioni in fase di lettura."]
 },
 shifts:{
  g4:{columns:["Giorno","Dalle","Alle","Posto di servizio","Note","Ore"],rules:["Associare giorno, inizio e fine della stessa riga.","La postazione proviene da Posto di servizio, non da Note/Ore.","RIPOSO SEMPLICE non genera un turno.","Fine precedente all'inizio significa attraversamento della mezzanotte.","Totale ore è riepilogo, non un turno."]},
  securpol_v5:{columns:["Data","Orario","Tipologia","Cliente","Obiettivo"],rules:["Una riga senza data può ereditare la data precedente solo se il layout lo conferma.","Più intervalli nello stesso giorno restano servizi distinti.","Separare tipologia, cliente e obiettivo/postazione.","Fine precedente all'inizio significa attraversamento della mezzanotte.","Firma e intestazioni del dipendente non sono dati di turno."]},
  rules:["Non inventare postazioni, date o orari mancanti.","Non trasformare note o riepiloghi in turni.","Conservare la data di servizio stampata."]
 },
 ,
 knowledgeBase:{
  schema:"turnigpg.hv17.knowledge-base.v1",
  purpose:"Base strutturata consultabile dal Consulente. Contiene regole generali, condizioni, decorrenze, fonti e cautele; non contiene documenti o dati personali.",
  updated:"2026-12-18",
  policy:[
   "Ogni regola deve avere fonte, articolo o atto, decorrenza, ambito soggettivo, condizioni, formula e stato di verifica.",
   "Selezionare le regole per sezione contrattuale, livello, mansione effettiva, schema orario, periodo e accordi aziendali.",
   "Non applicare maggiorazioni o soglie solo perché compare una parola nel turno: verificare causale, fascia oraria, giorno e schema di orario.",
   "Separare dato letto, dato calcolato, ipotesi e dato mancante; conservare evidenza e fonte.",
   "In caso di conflitto tra CCNL, accordo integrativo e prassi, segnalare la discordanza senza scegliere automaticamente.",
   "Versionare i valori economici per data di decorrenza e mantenere lo storico.",
   "Questa base di conoscenza non è un parere legale e non sostituisce la verifica dell'accordo aziendale."
  ],
  rules:[
   {id:"HV17-ART74-PAUSA",topic:"pausa retribuita",article:"CCNL HV17 art. 74",scope:"personale del ruolo tecnico-operativo",condition:"orario giornaliero superiore a sei ore consecutive",entitlement:"intervallo retribuito di 10 minuti da fruire sul posto di lavoro",exception:"se esigenze di servizio richiedono l'intervento della GPG, la pausa è interrotta e fruita successivamente nel turno; se non è possibile fruirla durante il turno, riposo compensativo di pari durata entro i 30 giorni successivi",guardrail:"non trasformare automaticamente ogni turno >6 ore in una somma dovuta; verificare fruizione, interruzione, recupero e scadenza",status:"testo articolo riscontrato; applicazione concreta richiede evidenza di turno e recuperi",source:"https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-74"},
   {id:"HV17-ART115-DIVISORI",topic:"quote giornaliere e orarie",article:"CCNL HV17 art. 115",scope:"istituti cui si applica l'articolo",condition:"calcolo contrattuale di quota giornaliera/oraria",formula:{daily:"retribuzione mensile / 26",hourly:"retribuzione mensile / 173"},guardrail:"non confondere il divisore contrattuale con le ore effettivamente lavorate; verificare la specifica sezione, soprattutto servizi fiduciari su 5 o 6 giorni",status:"testo articolo riscontrato; verificare sezione prima dell'uso",source:"https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-115"},
   {id:"HV17-ART68-6-1-1",topic:"schema orario 6+1+1",article:"disciplina HV17 dell'orario tecnico-operativo",scope:"personale tecnico-operativo per cui risulta adottato formalmente tale schema",condition:"sei giornate lavorative seguite da riposo e giornata di permesso secondo la disciplina contrattuale",limit:"orario normale giornaliero di 7 ore e 15 minuti nel sistema 6+1+1",guardrail:"non applicare il limite a ogni GPG o turno senza verificare schema individuale/aziendale, turnazione e accordi; non qualificare automaticamente l'eccedenza come straordinario",status:"da confermare sul testo coordinato applicabile e sulla programmazione aziendale",source:"https://www.fisascatcislromaelazio.it/contratti/vigilanza-privata"},
   {id:"HV17-MINIMI-GPG-2026-12",topic:"minimi retributivi GPG",effectiveFrom:"2026-12-01",scope:"vigilanza privata armata, livello GPG 4, tempo pieno",amount:{currency:"EUR",monthlyGross:1528.88},guardrail:"non usare per servizi fiduciari/portierato con distinta scala A-E; verificare livello, part-time, scatti, elementi individuali e periodo paga",status:"valore coerente tra tabelle di settore; verificare accordo applicato in azienda",sources:["https://www.filcams.cgil.it/page/vigilanza_privata","https://www.assiv.it/ccnl/","https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/minimi"]},
   {id:"HV17-MINIMI-FIDUCIARI-2026-12",topic:"minimi retributivi servizi fiduciari",effectiveFrom:"2026-12-01",scope:"servizi fiduciari, scala livelli A-E",amounts:{A:2032.24,B:1849.18,C:1556.29,D:1300.00,E:1207.14},guardrail:"il portierato può ricadere nella sezione servizi fiduciari solo se mansioni e rapporto rientrano nel campo di applicazione; non equiparare livello D al livello 4 GPG",status:"valori riportati da fonti di settore; validare sulla tabella dell'accordo applicabile",sources:["https://www.ilccnl.it/ccnl/vigilanza-privata/servizi-fiduciari/tabelleretributive","https://www.cglicenziamenti.it/ccnl/hv17-vigilanza-privata-e-servizi-di-sicurezza/"]},
   {id:"HV17-MENSILITA-AGGIUNTIVE",topic:"tredicesima e quattordicesima",scope:"CCNL HV17, secondo sezione e rapporto applicabili",entitlement:"14 mensilità secondo le fonti contrattuali di settore",guardrail:"calcolare ratei in base a mesi utili, assenze rilevanti, data di assunzione/cessazione e retribuzione utile prevista; non stimare la quota giornaliera con un importo fisso universale",status:"da associare all'articolo esatto della sezione e alle regole di maturazione prima di automatizzare",sources:["https://www.fisascatcislromaelazio.it/contratti/vigilanza-privata","https://www.filcams.cgil.it/page/vigilanza_privata"]},
   {id:"HV17-BUONI-PASTO-2026",topic:"buoni pasto e trattamento fiscale",effectiveFrom:"2026-01-01",rule:"una fonte INPS di sintesi 2026 riporta esenzione fino a 10 euro per ticket elettronico; distinguere ticket elettronici e cartacei e verificare la norma fiscale vigente",guardrail:"la soglia fiscale non crea da sola un diritto contrattuale al ticket; diritto e numero dipendono da CCNL, accordi aziendali e condizioni di presenza",status:"dato fiscale di sintesi; non implementare il calcolo definitivo senza verifica della fonte normativa fiscale primaria",source:"https://www.inps.it/it/it/inps-comunica/notizie/dettaglio-news-page.news.2026.02.lavoratori-dipendenti-limite-minimo-di-retribuzione-giornaliera-2026.html"}
  ],
  legalFramework:{
   updatedThrough:"2026-12-18",
   cnel:{
    meaning:"Archivio nazionale dei contratti collettivi. Il codice CNEL identifica il CCNL applicato; per questo progetto il codice è HV17.",
    projectCode:"HV17",
    use:["identificare il CCNL in cedolino e assunzione","verificare parti firmatarie, sezione, decorrenza, scadenza e accordi","non confondere il codice CNEL con una legge o un livello retributivo"],
    source:"https://www.cnel.it/Archivio-Contratti"
   },
   tulps:{
    fullName:"Testo unico delle leggi di pubblica sicurezza",
    primaryAct:"Regio decreto 18 giugno 1931, n. 773",
    executionRegulation:"Regio decreto 6 maggio 1940, n. 635",
    relatedActs:["D.P.R. 4 agosto 2008, n. 153","D.M. 15 settembre 2009, n. 154","D.M. 1 dicembre 2010, n. 269","D.M. 4 giugno 2014, n. 115","D.M. 25 febbraio 2015, n. 56"],
    relevantArticles:["TULPS artt. 133-141: guardie particolari e istituti di vigilanza; art. 134 licenza prefettizia","R.D. 635/1940: regolamento esecutivo e requisiti GPG","D.M. 269/2010 e allegati: requisiti minimi organizzativi, tecnico-professionali e di qualità degli istituti e servizi"],
    payrollBoundary:"TULPS e regolamento disciplinano autorizzazioni, qualificazione e organizzazione della vigilanza: non determinano paga base o maggiorazioni. Servono a classificare il contesto professionale.",
    sources:["https://www.normattiva.it/atto/caricaDettaglioAtto?atto.articolo.numero=134&atto.articolo.tipoArticolo=1&atto.codiceRedazionale=031U0773&atto.dataPubblicazioneGazzetta=1931-06-26","https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=040U0635&atto.dataPubblicazioneGazzetta=1940-06-26&currentPage=1","https://www.gazzettaufficiale.it/atto/vediMenuHTML?atto.codiceRedazionale=011G0036&atto.dataPubblicazioneGazzetta=2011-02-14&tipoSerie=serie_generale&tipoVigenza=originario","https://prefettura.interno.gov.it/it/prefetture/venezia/istituti-vigilanza-privata"]
   },
   employmentAndPayrollLaws:[
    {id:"PAY-L4-1953",act:"Legge 5 gennaio 1953, n. 4",topic:"prospetto paga",rule:"Il datore consegna il prospetto paga con periodo, elementi retributivi e singole trattenute; la disciplina aggiornata richiede anche il CCNL con codice alfanumerico unico.",source:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=053U0004&atto.dataPubblicazioneGazzetta=1953-01-27"},
    {id:"PAY-DLGS66-2003",act:"D.Lgs. 8 aprile 2003, n. 66",topic:"orario, pause, riposi, ferie e lavoro notturno",rule:"Riferimento legale generale: orario normale 40 ore settimanali salvo disciplina collettiva, limiti medi, riposo giornaliero e settimanale, pause, ferie minime e lavoro notturno. Applicare deroghe solo se consentite e documentate.",source:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.articolo.numero=3&atto.codiceRedazionale=003G0091&atto.dataPubblicazioneGazzetta=2003-04-14&dataVigenza=01%2F12%2F2026&tipoDettaglio=singolavigenza"},
    {id:"PAY-DLGS81-2015",act:"D.Lgs. 15 giugno 2015, n. 81",topic:"tipologie contrattuali, part-time, tempo determinato, apprendistato e mansioni",rule:"Usare per individuare il regime del rapporto; integrare con CCNL e accordi applicabili.",source:"https://www.normattiva.it/uri-res/N2Ls?urn%3Anir%3Astato%3Adecreto.legislativo%3A2015-06-15%3B81"},
    {id:"PAY-L300-1970",act:"Legge 20 maggio 1970, n. 300",topic:"Statuto dei lavoratori",rule:"Riferimento generale per diritti e tutele nel rapporto, non tabella di calcolo retributivo.",source:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=070U0300&atto.dataPubblicazioneGazzetta=1970-05-27"},
    {id:"PAY-L297-1982",act:"Legge 29 maggio 1982, n. 297; art. 2120 codice civile",topic:"TFR",rule:"Quota annua ordinaria pari alla retribuzione utile dell’anno divisa per 13,5, con rivalutazione del fondo pregresso; definire retribuzione utile secondo legge e CCNL.",source:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=082U0297&atto.dataPubblicazioneGazzetta=1982-05-31"},
    {id:"PAY-DLGS314-1997",act:"D.Lgs. 2 settembre 1997, n. 314",topic:"imponibile fiscale e previdenziale",rule:"Riferimento per coordinamento tra imponibile fiscale e previdenziale; i due imponibili non vanno presunti sempre identici.",source:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=097G0343&atto.dataPubblicazioneGazzetta=1997-09-19"},
    {id:"PAY-L335-1995",act:"Legge 8 agosto 1995, n. 335",topic:"massimali e sistema previdenziale",rule:"Verificare regime previdenziale e posizione individuale prima di applicare il massimale.",source:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=095G0382&atto.dataPubblicazioneGazzetta=1995-08-16"},
    {id:"PAY-TUIR-2026",act:"D.Lgs. 19 giugno 2026, n. 117, in vigore dal 4 luglio 2026",topic:"IRPEF e redditi di lavoro dipendente",rule:"Art. 11: scaglioni 2026 23% fino a 28.000 euro, 33% oltre 28.000 e fino a 50.000, 43% oltre 50.000. Per la trattenuta mensile servono annualizzazione, detrazioni, giorni e conguaglio; non basta applicare l’aliquota al lordo mensile.",source:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.articolo.numero=11&atto.articolo.tipoArticolo=1&atto.codiceRedazionale=26G00131&atto.dataPubblicazioneGazzetta=2026-07-03&tabID=0.1&title=lbl.dettaglioAtto"},
    {id:"PAY-BILANCIO-2026",act:"Legge 30 dicembre 2025, n. 199",topic:"misure fiscali e del lavoro 2026",rule:"Conservare le misure 2026 con decorrenza e istruzioni attuative; non riutilizzare automaticamente parametri 2025.",source:"https://www.lavoro.gov.it/notizie/pagine/legge-di-bilancio-2026-le-principali-misure-lavoratori-imprese-e-famiglie"},
    {id:"PAY-INPS-2026",act:"Circolare INPS n. 6 del 30 gennaio 2026",topic:"minimali e massimali contributivi 2026",rule:"Fonte per minimale giornaliero 58,13 euro, massimale annuo 122.295 euro e soglia 56.224 euro per aliquota aggiuntiva 1%, applicabili in base alla posizione assicurativa.",source:"https://www.inps.it/it/it/inps-comunica/notizie/dettaglio-news-page.news.2026.02.lavoratori-dipendenti-limite-minimo-di-retribuzione-giornaliera-2026.html"},
    {id:"PAY-INAIL",act:"D.P.R. 30 giugno 1965, n. 1124 e istruzioni INAIL annuali",topic:"assicurazione infortuni",rule:"Premio INAIL è un onere datoriale, non una trattenuta ordinaria da sottrarre automaticamente al netto; dipende da PAT e tariffa.",source:"https://www.inail.it/portale/assicurazione/it/Datore-di-Lavoro/Impresa-con-dipendenti-industria-artigianato-terziario-altre-attivita/pagamento-premio-assicurativo-e-regolarita-impresa-con-dipendenti/autoliquidazione-impresa-con-dipendenti.html"}
   ],
   payrollConstruction:{
    purpose:"Mappa delle componenti e dei passaggi per costruire/verificare una busta paga. Non è un calcolatore completo senza dati del datore, del dipendente e del periodo.",
    stages:[
     {n:1,name:"Identificazione rapporto",inputs:["datore e settore","codice CNEL/CCNL e accordi","sezione GPG o servizi fiduciari","livello e mansione effettiva","data assunzione/cessazione","tempo pieno o part-time","orario e schema turni","territorio fiscale"],checks:["coerenza tra assunzione, cedolino e CCNL","decorrenza delle tabelle nel mese paga"]},
     {n:2,name:"Retribuzione fissa",components:["minimo conglobato","scatti","superminimo/ad personam","EDR e altri elementi","indennità fisse","riproporzionamento part-time"],checks:["distinguere paga base e componenti accessorie","non assumere che il minimo sia base utile di ogni istituto"]},
     {n:3,name:"Presenze e variabili",components:["ore ordinarie","straordinario e supplementare","notturno","domenicale","festivo","lavoro nel riposo","trasferta e rimborsi","indennità di servizio","ferie/permessi/malattia/infortunio/congedi"],checks:["ricostruire da turni e statino con causali e intervalli","evitare doppie maggiorazioni non previste","applicare percentuali solo con articolo/accordo applicabile"]},
     {n:4,name:"Competenze e ratei",components:["tredicesima","quattordicesima se dovuta","ferie e permessi maturati/goduti/residui","TFR","premi e una tantum","buoni pasto e fringe benefit"],checks:["identificare base e mesi utili","separare valore monetario, quantità e saldo","non convertire automaticamente benefit in denaro"]},
     {n:5,name:"Previdenza",components:["imponibile previdenziale","contributi lavoratore per gestione e aliquota effettiva","fondi e contributi contrattuali","eventuale contribuzione aggiuntiva"],checks:["aliquota dipende da datore, CSC, codici autorizzazione, qualifica, fondo e periodo","non usare percentuale universale","separare contributi lavoratore e datore"]},
     {n:6,name:"Fisco",components:["imponibile fiscale","IRPEF lorda","detrazioni spettanti","trattamento integrativo e misure fiscali","addizionale regionale","addizionale comunale","conguaglio"],checks:["usare normativa del periodo d’imposta","distinguere imponibile fiscale e previdenziale","usare comune/regione e aliquote ufficiali","distinguere ritenuta mensile e conguaglio"]},
     {n:7,name:"Totali e netto",components:["totale competenze","totale trattenute","arrotondamenti","netto da pagare"],checks:["associare i totali stampati alla colonna corretta","non ricostruire totali da righe ambigue o basi duplicate","spiegare ogni differenza"]},
     {n:8,name:"Verifica finale",checks:["quadratura con cedolino ufficiale","confronto con turni e statino","confronto con mesi precedenti","tracciabilità a documento, articolo e calcolo","esito verde solo con fonti complete e coerenti"]}
    ],
    neverInfer:["aliquota INPS individuale dalla sola qualifica GPG","aliquota INAIL come trattenuta dipendente","IRPEF definitiva senza reddito annuo, detrazioni e conguaglio","diritto al buono pasto dalla sola soglia fiscale","straordinario da soglia giornaliera generica senza schema orario","riposo non goduto da causale ambigua"],
    requiredEmployerData:["matricola INPS/CSC e codici autorizzazione","PAT e voce tariffa INAIL per analisi datoriale","fondo sanitario/previdenziale e bilateralità","accordi aziendali","parametri paghe dell’anno"],
    requiredWorkerData:["inquadramento, livello, anzianità e orario","giorni detrazioni e reddito presunto","residenza fiscale per addizionali","detrazioni comunicate","posizione previdenziale per massimale","cessioni/deleghe/trattenute autorizzate"]
   }
  },
  sourceRegister:[
   {id:"SRC-CNEL-ARCHIVE",publisher:"CNEL",type:"Archivio nazionale contratti collettivi",url:"https://www.cnel.it/Archivio-Contratti",use:"codice alfanumerico unico, testo e accordi depositati"},
   {id:"SRC-TULPS",publisher:"Normattiva",type:"R.D. 18 giugno 1931, n. 773",url:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.articolo.numero=134&atto.articolo.tipoArticolo=1&atto.codiceRedazionale=031U0773&atto.dataPubblicazioneGazzetta=1931-06-26",use:"TULPS, artt. 133-141, guardie particolari e istituti"},
   {id:"SRC-TULPS-REG",publisher:"Normattiva",type:"R.D. 6 maggio 1940, n. 635",url:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=040U0635&atto.dataPubblicazioneGazzetta=1940-06-26&currentPage=1",use:"regolamento esecutivo TULPS"},
   {id:"SRC-DM269",publisher:"Gazzetta Ufficiale",type:"D.M. Interno 1 dicembre 2010, n. 269",url:"https://www.gazzettaufficiale.it/atto/vediMenuHTML?atto.codiceRedazionale=011G0036&atto.dataPubblicazioneGazzetta=2011-02-14&tipoSerie=serie_generale&tipoVigenza=originario",use:"requisiti minimi degli istituti e servizi di vigilanza"},
   {id:"SRC-L4-1953",publisher:"Normattiva",type:"Legge 5 gennaio 1953, n. 4",url:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=053U0004&atto.dataPubblicazioneGazzetta=1953-01-27",use:"prospetto paga e indicazione CCNL"},
   {id:"SRC-DLGS66",publisher:"Normattiva",type:"D.Lgs. 8 aprile 2003, n. 66",url:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.articolo.numero=3&atto.codiceRedazionale=003G0091&atto.dataPubblicazioneGazzetta=2003-04-14&dataVigenza=01%2F12%2F2026&tipoDettaglio=singolavigenza",use:"orario, pause, riposi, ferie e lavoro notturno"},
   {id:"SRC-DLGS81",publisher:"Normattiva",type:"D.Lgs. 15 giugno 2015, n. 81",url:"https://www.normattiva.it/uri-res/N2Ls?urn%3Anir%3Astato%3Adecreto.legislativo%3A2015-06-15%3B81",use:"tipologie contrattuali e part-time"},
   {id:"SRC-TUIR-2026",publisher:"Normattiva",type:"D.Lgs. 19 giugno 2026, n. 117",url:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.articolo.numero=11&atto.articolo.tipoArticolo=1&atto.codiceRedazionale=26G00131&atto.dataPubblicazioneGazzetta=2026-07-03&tabID=0.1&title=lbl.dettaglioAtto",use:"nuovo Testo unico imposte sui redditi dal 4 luglio 2026"},
   {id:"SRC-DLGS314",publisher:"Normattiva",type:"D.Lgs. 2 settembre 1997, n. 314",url:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=097G0343&atto.dataPubblicazioneGazzetta=1997-09-19",use:"coordinamento imponibile fiscale/previdenziale"},
   {id:"SRC-L335",publisher:"Normattiva",type:"Legge 8 agosto 1995, n. 335",url:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=095G0382&atto.dataPubblicazioneGazzetta=1995-08-16",use:"regole previdenziali e massimali"},
   {id:"SRC-L297",publisher:"Normattiva",type:"Legge 29 maggio 1982, n. 297",url:"https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=082U0297&atto.dataPubblicazioneGazzetta=1982-05-31",use:"TFR e art. 2120 c.c."},
   {id:"SRC-INAIL",publisher:"INAIL",type:"documentazione ufficiale premi assicurativi",url:"https://www.inail.it/portale/assicurazione/it/Datore-di-Lavoro/Impresa-con-dipendenti-industria-artigianato-terziario-altre-attivita/pagamento-premio-assicurativo-e-regolarita-impresa-con-dipendenti/autoliquidazione-impresa-con-dipendenti.html",use:"PAT, tariffa e premio datoriale"}
   {id:"SRC-ASSIV-CCNL",publisher:"ASSIV",type:"raccolta documenti contrattuali e tabelle",url:"https://www.assiv.it/ccnl/",use:"reperire CCNL, accordi integrativi, tabelle e documenti firmati"},
   {id:"SRC-FILCAMS-GPG",publisher:"Filcams CGIL",type:"scheda e tabelle vigilanza privata",url:"https://www.filcams.cgil.it/page/vigilanza_privata",use:"livelli, minimi, divisori e istituti della sezione GPG"},
   {id:"SRC-FISASCAT-GPG",publisher:"Fisascat CISL Roma e Lazio",type:"scheda CCNL e accordi",url:"https://www.fisascatcislromaelazio.it/contratti/vigilanza-privata",use:"validità, parti, mensilità, orari e banca ore"},
   {id:"SRC-CNEL-ART74",publisher:"Osservatorio CCNL, fonte dichiarata archivio CNEL",type:"testo articolo",url:"https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-74",use:"pausa retribuita e recupero"},
   {id:"SRC-CNEL-ART115",publisher:"Osservatorio CCNL, fonte dichiarata archivio CNEL",type:"testo articolo",url:"https://osservatorioccnl.it/ccnl/vigilanza-privata-e-servizi-di-sicurezza/art-115",use:"divisori convenzionali 26 e 173"},
   {id:"SRC-MIN-LAVORO-DD50",publisher:"Ministero del Lavoro",type:"decreto direttoriale n.50 dell'8 agosto 2024",url:"https://www.lavoro.gov.it/temi-e-priorita-rapporti-di-lavoro-e-relazioni-industriali/focus/decreto-direttoriale-n.-50-dell8",use:"tabelle costo medio orario con decorrenze fino a dicembre 2026; non confondere costo aziendale con minimo tabellare"},
   {id:"SRC-INPS-ALIQUOTE",publisher:"INPS",type:"informazione istituzionale",url:"https://www.inps.it/it/it/inps-comunica/diritti-e-obblighi-in-materia-di-sicurezza-sociale-nell-unione-e/per-le-imprese/aliquote-contributive.html",use:"struttura delle aliquote; l'aliquota effettiva dipende da inquadramento aziendale e periodo"},
   {id:"SRC-INPS-2026",publisher:"INPS",type:"circolare 6/2026 e sintesi",url:"https://www.inps.it/it/it/inps-comunica/notizie/dettaglio-news-page.news.2026.02.lavoratori-dipendenti-limite-minimo-di-retribuzione-giornaliera-2026.html",use:"minimali e massimali contributivi 2026; non confondere soglie contributive con minimo contrattuale"},
   {id:"SRC-ADE-730-2026",publisher:"Agenzia delle Entrate",type:"istruzioni ufficiali 730/2026",url:"https://infoprecompilata.agenziaentrate.gov.it/portale/documents/d/guest/730_istruzioni_2026.pdf",use:"trattamento integrativo e detrazioni secondo periodo d'imposta; non usare il 730 come unica fonte per calcolare la busta mensile"}
  ],
  openResearch:[
   "Acquisire e versionare il testo integrale coordinato HV17 e gli accordi integrativi/armonizzazione applicabili.",
   "Verificare il testo letterale e le condizioni degli articoli su maggiorazioni notturne, domenicali, festive, straordinario, riposo settimanale e riposo non goduto.",
   "Determinare per ciascuna sezione la retribuzione utile per tredicesima/quattordicesima, ferie, permessi, malattia e TFR.",
   "Mappare aliquote contributive effettive per matricola/CSC/qualifica e fondi applicabili; evitare aliquote generiche.",
   "Ricostruire IRPEF mensile, conguaglio, detrazioni, trattamento integrativo e addizionali per anno fiscale e comune/regione.",
   "Verificare ticket pasto: diritto contrattuale/aziendale, soglia fiscale, supporto elettronico/cartaceo e giornate spettanti.",
   "Acquisire eventuali accordi aziendali di secondo livello e regole interne di turnazione, senza presumere che siano uguali per tutti."
  ]
 },

 learning:{
  authority:"Lettura primaria locale tramite lettore PDF esistente; il Consulente attinge ai dati estratti e alla knowledgeBase. Nessuna dipendenza da Gemini.",
  workflow:["Il lettore locale esistente estrae i dati dal documento sul dispositivo.","Il Consulente normalizza e riconcilia i dati estratti senza modificare i lettori protetti.","Le regole contrattuali e fiscali vengono consultate dalla knowledgeBase e selezionate per data, sezione, livello e condizioni.","I valori non verificabili restano mancanti o da confermare; non vengono inventati o ricostruiti sommando righe ambigue.","Nessun documento, dato personale o importo individuale viene aggiunto a questo archivio di regole."],
  neverLearn:["nomi","codici fiscali","matricole","indirizzi","IBAN","recapiti","firme","QR/barcode","valori individuali di paga"]
 }
});
