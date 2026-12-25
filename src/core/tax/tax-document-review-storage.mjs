/* Archivio locale delle letture e delle revisioni umane; non modifica fonti o redditi. */
import { TAX_DATABASE_NAME,TAX_DATABASE_VERSION } from "./income-map-storage.mjs";
const STORE="taxDocumentReads";
const STATUSES=new Set(["pending","confirmed","corrected","ignored"]);
function openDatabase(){
 return new Promise((resolve,reject)=>{
  if(!globalThis.indexedDB)return reject(new Error("Archivio fiscale locale non disponibile."));
  const request=indexedDB.open(TAX_DATABASE_NAME,TAX_DATABASE_VERSION);
  request.onupgradeneeded=()=>{
   const db=request.result;
   for(const name of ["incomeMaps","taxCases","settings","taxDocuments",STORE]) if(!db.objectStoreNames.contains(name)) db.createObjectStore(name,{keyPath:"id"});
  };
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error("Archivio letture non disponibile."));
  request.onblocked=()=>reject(new Error("Chiudi le altre schede dell'app per aggiornare l'archivio fiscale."));
 });
}
const id=()=>globalThis.crypto?.randomUUID?.()||("read-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,9));
function requestValue(req,message){return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error(message));});}
export async function saveTaxDocumentRead({caseId,documentId,result}){
 if(!caseId||!documentId||!result||!Array.isArray(result.fields))throw new TypeError("Lettura documento non valida.");
 const record={id:id(),caseId,documentId,schemaVersion:1,method:String(result.method||""),pageCount:Number(result.pageCount)||0,readPages:Number(result.readPages)||0,ocrPages:Number(result.ocrPages)||0,text:String(result.text||"").slice(0,200000),warnings:Array.isArray(result.warnings)?result.warnings.map(String).slice(0,20):[],fields:result.fields.map(field=>({id:String(field.id),type:String(field.type),label:String(field.label),value:String(field.value??""),method:String(field.method||"lettura locale"),evidence:String(field.evidence??"").slice(0,500),page:Number(field.page)||1,confidence:Number(field.confidence)||0,status:"pending",confirmedValue:null})),readAt:String(result.readAt||new Date().toISOString())};
 const db=await openDatabase();
 try{
  await requestValue(db.transaction(STORE,"readwrite").objectStore(STORE).put(record),"Salvataggio lettura non riuscito.");
  return record;
 }finally{db.close();}
}
export async function listTaxDocumentReads(caseId){
 if(!caseId)return [];
 const db=await openDatabase();
 try{return (await requestValue(db.transaction(STORE,"readonly").objectStore(STORE).getAll(),"Letture non disponibili.")).filter(item=>item.caseId===caseId).sort((a,b)=>String(b.readAt).localeCompare(String(a.readAt)));}
 finally{db.close();}
}
export async function updateTaxDocumentField({caseId,readId,fieldId,status,value}){
 if(!STATUSES.has(status))throw new TypeError("Stato di verifica non valido.");
 const db=await openDatabase();
 try{
  const record=await requestValue(db.transaction(STORE,"readonly").objectStore(STORE).get(readId),"Lettura non disponibile.");
  if(!record||record.caseId!==caseId)throw new Error("Lettura non trovata in questo fascicolo.");
  const field=record.fields.find(item=>item.id===fieldId);
  if(!field)throw new Error("Campo non trovato nella lettura.");
  const clean=String(value??"").trim().slice(0,300);
  if((status==="confirmed"||status==="corrected")&&!clean)throw new TypeError("Inserisci o conferma un valore prima di validarlo.");
  field.status=status;
  field.confirmedValue=status==="confirmed"||status==="corrected"?clean:null;
  field.reviewedAt=new Date().toISOString();
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(STORE,"readwrite");
   tx.objectStore(STORE).put(record);
   tx.oncomplete=resolve;
   tx.onerror=()=>reject(tx.error||new Error("Aggiornamento verifica non riuscito."));
   tx.onabort=()=>reject(tx.error||new Error("Aggiornamento verifica interrotto."));
  });
  return field;
 }finally{db.close();}
}
