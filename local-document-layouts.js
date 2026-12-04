// Modelli di riferimento ricavati dai PDF Securpol forniti.
export const ZUCCHETTI_PAYROLL_LAYOUTS = [
 {id:"zucchetti-securpol-retribuzione",name:"Zucchetti Securpol — testata retributiva e tabella mensile",match:["SECURPOL SPA","PERIODO DI RETRIBUZIONE","VOCI VARIABILI DEL MESE"],pages:{attendance:{markers:["GIORNO","ORE","GIUSTIFICATIVI","TIMBRATURE"],purpose:"riepilogo presenze; non è la tabella delle voci retributive"},payroll:{markers:["ELEMENTI DELLA RETRIBUZIONE","Paga base","Scatti","VOCI VARIABILI DEL MESE"],purpose:"dati retributivi e competenze"},totals:{markers:["TOTALE COMPETENZE","TOTALE TRATTENUTE","NETTO DEL MESE"],purpose:"riepilogo finale del cedolino"}},fixedPay:{labels:{paga_base:["Paga base","Minimo tabellare","Minimo contrattuale"],scatti:["Scatti","Scatti di anzianità","Scatti anzianita"]},association:"header-column-projection",observedValues:{paga_base:1468.88,scatti:84.52,total_fixed_pay:1553.40},rules:["Paga base e Scatti sono due colonne distinte nella sezione Elementi della retribuzione.","Leggere gli importi sotto le rispettive intestazioni usando la coordinata orizzontale della colonna.","Il totale 1.553,40000 è il totale della sezione retributiva e non sostituisce i singoli importi.","Non associare 2.234,00 alla Paga base: nel campione è la base contributiva usata per IVS, FIS e CIGS.","1.468,88 ricompare come importo del contributo COASCO: quell'occorrenza nella tabella delle trattenute non è la Paga base.","Se la colonna non è ricostruibile con certezza, non assegnare un importo."]},variablePayColumns:["Voci variabili del mese","Importo base","Riferimento","Trattenute","Competenze"],leaveColumns:["Residuo AP","Maturato","Goduto","Saldo"],totals:["Totale competenze","Totale trattenute","Arrotondamento","Netto del mese"],rules:["Separare il riepilogo presenze della prima pagina dalle voci retributive delle pagine successive.","Non confondere Importo base della tabella mensile con Paga base della sezione Elementi della retribuzione.","Non confondere imponibile INPS/INAIL/IRPEF, contributi, trattenute, competenze e netto."]},
 {id:"zucchetti-label-value",name:"Zucchetti — voce e importo sulla stessa riga",association:"same-row-adjacent-cell",labels:{paga_base:["paga base","minimo tabellare","minimo contrattuale","retribuzione base","retribuzione tabellare","stipendio base","minimo ccnl"],scatti:["scatti","scatti anzianita","scatti di anzianita"],altre_fisse:["superminimo","elemento distinto","indennita fissa"],ore_mensili:["ore mensili","orario mensile","ore contrattuali"],buono_pasto:["buono pasto","ticket restaurant","ticket"]},rules:["Accoppiare l'etichetta soltanto all'importo nella cella adiacente della stessa riga.","Non confondere competenze, imponibile previdenziale, imponibile fiscale, trattenute e netto."]},
 {id:"zucchetti-column-grid",name:"Zucchetti — intestazioni e valori in colonne",association:"header-to-column-projection",labels:{paga_base:["paga base","minimo tabellare","minimo contrattuale","retribuzione base","retribuzione tabellare","stipendio base","minimo ccnl"],scatti:["scatti","scatti anzianita","scatti di anzianita"],altre_fisse:["superminimo","elemento distinto","indennita fissa"]},rules:["Riconoscere prima le intestazioni e la posizione delle colonne.","Associare gli importi alla colonna corrispondente anche quando il testo OCR è spezzato su righe diverse.","Non presumere l'ordine crescente delle coordinate.","Se più importi sono candidati o le colonne non sono distinguibili, lasciare il campo non riconosciuto."]}
];
export const SHIFT_SHEET_LAYOUT={id:"securpol-v5-service-print",name:"Securpol — stampa servizi V5",match:["SECURPOL PUGLIA","V5 GPG-SECURPOL","STAMPA DEI SERVIZI"],columns:["Data","Orario","Tipologia","Cliente","Obiettivo"],timePattern:"\\b([01]?\\d|2[0-3])\\s*[:,.]\\s*([0-5]\\d)\\b",acceptedSeparators:[":",",","."],continuationRowsInheritDate:true,maxIntervalsPerDay:null,rules:["Ogni riga servizio contiene data (o eredita la data della riga precedente), ora iniziale, ora finale, tipologia, cliente e obiettivo.","Una riga successiva senza data ma con un intervallo orario appartiene allo stesso giorno fino alla successiva data esplicita.","Due intervalli nello stesso giorno restano due servizi distinti e conservano ciascuno il proprio obiettivo.","Un intervallo con fine precedente all'inizio è un turno notturno che attraversa la mezzanotte, non un orario da invertire.","RIPOSO COMPENSATIVO e righe senza due orari completi non generano turni.","Non fondere Tipologia, Cliente e Obiettivo in un testo indistinto se è possibile conservarli separatamente."]};


export const G4_PAYROLL_LAYOUT = {
 id:"g4-vigilanza-payroll",
 name:"G4 Vigilanza S.p.A. — cedolino mensile",
 match:["G4 VIGILANZA S.P.A.","MESE RETRIBUITO","CODICE","DESCRIZIONE VOCE","NETTO BUSTA"],
 identityFields:["Ditta","Mese retribuito","Dipendente","Codice fiscale","Data assunzione"],
 fixedPayFields:["Retribuzione di fatto","P.B.T.C.","Scatti anzianità"],
 itemColumns:["Codice","Descrizione voce","Ore/Giorni","Base","Competenze","Trattenute","Dati statistici"],
 totals:["Totale lordo","Imponibile contributivo","Totale contributi sociali","Totale trattenute IRPEF","Totale trattenute","Netto busta"],
 leaveColumns:["Ferie A.P.","Ferie mat.","Ferie god.","Ferie res.","Permessi A.P.","Permessi mat.","Permessi god.","Permessi res.","ROL A.P.","ROL mat.","ROL god.","ROL res."],
 rules:[
  "Non confondere Retribuzione di fatto, P.B.T.C. e Scatti anzianità: sono campi distinti del blocco retributivo.",
  "La colonna Base non è la colonna Competenze e non è il Netto busta.",
  "Ogni importo della tabella voci va associato alla propria riga e alla propria intestazione di colonna.",
  "Le righe con codici voce 8002, 8016, 8034, 8019, 866 e 8025 sono competenze/elementi retributivi; non sommare automaticamente i valori Base e Competenze.",
  "Le voci di imponibile, contributi, trattenute, dati statistici e netto devono restare categorie separate.",
  "I valori numerici del singolo dipendente sono esempi del documento, non valori standard da riutilizzare su altri cedolini.",
  "Se la geometria della tabella non consente di identificare la colonna, lasciare il campo non assegnato."
 ]
};
export const G4_SHIFT_LAYOUT = {
 id:"g4-vigilanza-service-order",
 name:"G4 Vigilanza S.p.A. — Programma ordine di servizio",
 match:["AZIENDA: G4 VIGILANZA S.P.A.","PROGRAMMA ORDINE DI SERVIZIO","POSTO DI SERVIZIO"],
 columns:["Giorno","Dalle","Alle","Posto di servizio","Note","Ore"],
 periodPattern:"DAL dd/mm/yyyy AL dd/mm/yyyy",
 rowPattern:"giorno-settimana + ora-inizio + ora-fine + posto-di-servizio + note + ore",
 rules:[
  "Usare l'intervallo DAL/AL per ricavare mese e anno delle righe con giorno numerico e giorno settimana.",
  "Associare Dalle e Alle come coppia dello stesso giorno.",
  "La colonna Posto di servizio identifica la postazione; Note e Ore non devono essere incorporate nella postazione.",
  "RIPOSO SEMPLICE non è un turno e non deve generare un intervallo orario.",
  "Gli orari 22:00–06:00 attraversano la mezzanotte: conservare il giorno di servizio stampato e marcare il turno come notturno.",
  "Conservare distinti posto di servizio e note; non inferire una postazione da testo adiacente fuori colonna.",
  "Le ore totali del prospetto sono un riepilogo, non un ulteriore turno."
 ]
};
