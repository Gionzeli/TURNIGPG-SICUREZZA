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
 learning:{
  authority:"Gemini Developer API è l'unico motore di lettura; l'app valida e normalizza il JSON restituito.",
  workflow:["L'utente seleziona un PDF o un'immagine e autorizza esplicitamente l'invio a Google.","Gemini legge direttamente il documento originale e restituisce esclusivamente JSON strutturato.","L'app controlla formati, intervalli, duplicati ed evidenze; i valori non verificabili restano vuoti.","L'utente controlla l'anteprima e conferma prima di scrivere i dati nell'app.","Nessun documento, dato personale o importo individuale viene aggiunto a questo archivio di regole."],
  neverLearn:["nomi","codici fiscali","matricole","indirizzi","IBAN","recapiti","firme","QR/barcode","valori individuali di paga"]
 }
});
