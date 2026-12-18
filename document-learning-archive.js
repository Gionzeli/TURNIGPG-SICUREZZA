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
  sourceRegister:[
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
