// Memoria documentale locale curata: regole di layout, non dati personali dei dipendenti.
// Non contiene PDF, nominativi, codici fiscali o importi individuali. I documenti originali
// restano sul dispositivo e non vengono copiati in questa memoria.
const CORE={
 payroll:[
  "Prima identifica il modello del cedolino (Zucchetti/Securpol oppure G4); non mescolare layout.",
  "Zucchetti: separa pagina presenze, pagina economica e riepilogo ferie/permessi.",
  "Zucchetti: nella sezione Elementi della retribuzione Paga base e Scatti sono colonne distinte; associare usando intestazioni e coordinate, non posizione testuale casuale.",
  "Non confondere Paga base con Importo base nelle voci variabili, imponibile contributivo, contributo COASCO o totale elementi.",
  "Tabella voci variabili: mantenere distinti codice, descrizione, riferimento, competenze e trattenute. Non usare Residuo come rata corrente.",
  "G4: mantenere separati Retribuzione di fatto, P.B.T.C. e Scatti anzianità; colonne Base, Competenze, Trattenute e Dati statistici sono categorie diverse.",
  "Imponibile previdenziale/fiscale, contributi, trattenute, competenze, netto e residui non sono intercambiabili.",
  "Per F09110/F09130: la rata corrente è la competenza esplicitamente associata; il residuo non è la trattenuta del mese.",
  "Ogni campo estratto deve portare evidenza letterale OCR e, quando disponibile, pagina/coordinate/intestazione. Ambiguità => null/da verificare, mai inferire."
 ],
 shifts:[
  "Ricostruire il prospetto per righe e colonne: data, inizio, fine, tipologia, cliente/postazione, note e ore.",
  "Le righe di continuazione senza data possono ereditare la data solo finché non compare una nuova data esplicita.",
  "Un turno notturno con fine prima dell'inizio attraversa mezzanotte; non invertire gli orari né cambiare il giorno stampato.",
  "Riposo, riposo compensativo, ferie, permesso e malattia sono causali, non turni con orari inventati.",
  "Totali ore stampati sono riepiloghi e non ulteriori turni. Conservare separati postazione, cliente e note.",
  "Per ogni turno richiedere evidenza testuale della data e dei due orari; postazione non leggibile resta vuota."
 ]
};
const KEY="turnigpg_qwen_layout_memory_v1";
function readLearned(){
 try{const x=JSON.parse(localStorage.getItem(KEY)||"{}");return x&&typeof x==="object"?x:{}}catch{return{}}
}
export function getQwenDocumentMemory(kind){
 const domain=kind==="payroll"?"payroll":"shifts",base=CORE[domain],learned=readLearned()[domain]||[];
 return "MEMORIA DI SCHEMI DOCUMENTALI VERIFICATI (regole, non valori personali):\n- "+base.join("\n- ")+(learned.length?"\nCorrezioni layout confermate dall'utente:\n- "+learned.slice(-20).map(x=>x.rule).join("\n- "):"");
}
// Salva esclusivamente regole di associazione generiche, mai OCR, importi, date, nomi,
// codici fiscali o il documento sorgente. Da invocare soltanto dopo conferma esplicita.
export function rememberVerifiedLayout(kind,rule){
 const domain=kind==="payroll"?"payroll":kind==="shifts"?"shifts":null;
 const text=String(rule||"").replace(/\s+/g," ").trim();
 if(!domain||text.length<12||text.length>240)return false;
 if(/\b\d{2,}\b|\d+[,.]\d{2}|€|codice fiscale|\b[A-Z]{6,}\b/i.test(text))return false;
 const all=readLearned(),items=Array.isArray(all[domain])?all[domain]:[];
 if(items.some(x=>x.rule===text))return true;
 items.push({rule:text,at:new Date().toISOString()});all[domain]=items.slice(-30);
 try{localStorage.setItem(KEY,JSON.stringify(all));return true}catch{return false}
}
export function clearQwenLayoutMemory(){try{localStorage.removeItem(KEY);return true}catch{return false}}
