/**
 * Local payroll-document archive. PDFs and extracted evidence stay in IndexedDB.
 * No cloud upload, no silent replacement; SHA-256 deduplication is explicit.
 */
export const PAYROLL_ARCHIVE_DB = "turnigpg-payroll-archive";
export const PAYROLL_ARCHIVE_USER_DB_PREFIX = "turnigpg-payroll-archive-user-";

/** Resolve a private database name from the authenticated Firebase UID. */
export function payrollArchiveDatabaseName(ownerId) {
  const id = String(ownerId || "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new TypeError("Identità account non disponibile: archivio personale bloccato.");
  }
  return PAYROLL_ARCHIVE_USER_DB_PREFIX + id;
}
export const PAYROLL_ARCHIVE_VERSION = 1;
const DOCS = "documents";
const EXTRACTS = "extractions";

function requireBlob(blob) {
  if (!(blob instanceof Blob) || blob.size === 0) throw new TypeError("PDF vuoto o non valido.");
}
const SOURCE_CHANNELS = new Set(["device_file_picker", "android_share", "email_download", "portal_export", "camera_scan", "chat_import", "unknown"]);
export function normalizeArchiveDocumentMeta(meta = {}) {
  const type = String(meta.type || "").trim().toLowerCase();
  if (!["cedolino", "statino", "turni"].includes(type)) throw new TypeError("Tipo documento non valido.");
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(meta.month || "") ? meta.month : null;
  if (!month) throw new TypeError("Competenza richiesta nel formato YYYY-MM.");
  return {
    type, month,
    company: String(meta.company || "non specificata").trim().slice(0,120),
    periodStart: meta.periodStart || null,
    periodEnd: meta.periodEnd || null,
    label: String(meta.label || "").trim().slice(0,160),
    source: normalizeArchiveSource(meta.source)
  };
}
export function normalizeArchiveSource(source = {}) {
  const channel = String(source.channel || "unknown").trim().toLowerCase();
  if (!SOURCE_CHANNELS.has(channel)) throw new TypeError("Provenienza documento non riconosciuta.");
  return { channel, reference: String(source.reference || "").trim().slice(0,160), importedAt: String(source.importedAt || new Date().toISOString()).slice(0,40) };
}
async function sha256(blob) {
  if (!globalThis.crypto?.subtle) throw new Error("SHA-256 non disponibile in questo contesto sicuro.");
  const bytes = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
function request(req) {
  return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
}
function transactionDone(tx) {
  return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error("Transazione annullata"));});
}
export function openPayrollArchive({ownerId,indexedDB=globalThis.indexedDB}={}) {
  let databaseName;
  try { databaseName = payrollArchiveDatabaseName(ownerId); }
  catch (error) { return Promise.reject(error); }
  if (!indexedDB) return Promise.reject(new Error("IndexedDB non disponibile."));
  return new Promise((resolve,reject)=>{
    // Never open the legacy shared database: it is preserved untouched as a recovery source.
    const req=indexedDB.open(databaseName,PAYROLL_ARCHIVE_VERSION);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains(DOCS)){
        const store=db.createObjectStore(DOCS,{keyPath:"id"});
        store.createIndex("hash","hash",{unique:true});
        store.createIndex("month","month",{unique:false});
        store.createIndex("type","type",{unique:false});
        store.createIndex("companyMonth",["company","month"],{unique:false});
      }
      if(!db.objectStoreNames.contains(EXTRACTS)){
        const store=db.createObjectStore(EXTRACTS,{keyPath:"documentId"});
        store.createIndex("month","month",{unique:false});
      }
    };
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(createPayrollArchive(req.result));
  });
}
export function createPayrollArchive(db) {
  async function save({blob,meta,extraction=null,sourceName="",source=null}) {
    requireBlob(blob);
    const normalized=normalizeArchiveDocumentMeta(meta);
    const hash=await sha256(blob);
    const tx=db.transaction([DOCS,EXTRACTS],"readwrite");
    const done=transactionDone(tx);
    const docs=tx.objectStore(DOCS), existing=await request(docs.index("hash").get(hash));
    if(existing){await done;return {status:"duplicate",document:stripBlob(existing)};}
    const id=globalThis.crypto?.randomUUID?.() || hash.slice(0,32);
    const record={id,hash, ...normalized, source: normalizeArchiveSource(source ?? meta?.source ?? {}), sourceName:String(sourceName).slice(0,200),mime:blob.type||"application/pdf",size:blob.size,blob,createdAt:new Date().toISOString(),revision:1};
    docs.add(record);
    if(extraction!==null) tx.objectStore(EXTRACTS).put({documentId:id,month:normalized.month,version:1,updatedAt:record.createdAt,payload:structuredClone(extraction)});
    await done;
    return {status:"saved",document:stripBlob(record)};
  }
  const overlapsMonth=(doc,month)=>{
    if(!month)return true;
    if(doc.month===month)return true;
    const start=month+"-01",end=month+"-31";
    return Boolean(doc.periodStart&&doc.periodEnd&&doc.periodStart<=end&&doc.periodEnd>=start);
  };
  async function list({month=null,type=null,company=null}={}) {
    const tx=db.transaction(DOCS,"readonly"), store=tx.objectStore(DOCS);
    // Use the existing type index to avoid loading unrelated PDFs and metadata.
    // The remaining filters intentionally stay in JS to preserve period-overlap behavior.
    const all=await request(type?store.index("type").getAll(type):store.getAll());
    return all.filter(d=>overlapsMonth(d,month)&&(!type||d.type===type)&&(!company||d.company===company))
      .sort((a,b)=>b.month.localeCompare(a.month)||b.createdAt.localeCompare(a.createdAt)).map(stripBlob);
  }
  async function get(id) {const tx=db.transaction(DOCS,"readonly");return request(tx.objectStore(DOCS).get(id));}
  async function getExtraction(id) {const tx=db.transaction(EXTRACTS,"readonly");return request(tx.objectStore(EXTRACTS).get(id));}
  async function updateExtraction(id,payload) {
    if(!id||!payload||typeof payload!=="object")throw new TypeError("Estrazione documento non valida.");
    const tx=db.transaction([DOCS,EXTRACTS],"readwrite"),done=transactionDone(tx);
    const doc=await request(tx.objectStore(DOCS).get(id));
    if(!doc)throw new Error("Documento originale non presente nell'archivio.");
    const current=await request(tx.objectStore(EXTRACTS).get(id));
    const version=(Number(current?.version)||0)+1;
    tx.objectStore(EXTRACTS).put({documentId:id,month:doc.month,version,updatedAt:new Date().toISOString(),payload:structuredClone(payload)});
    await done;
    return {status:"updated",version};
  }
  async function updateDocumentMonth(id,month) {
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month||"")))throw new TypeError("Competenza non valida.");
    const tx=db.transaction([DOCS,EXTRACTS],"readwrite"),done=transactionDone(tx);
    const docs=tx.objectStore(DOCS),doc=await request(docs.get(id));
    if(!doc)throw new Error("Documento originale non presente nell'archivio.");
    doc.month=month;
    if(doc.periodStart)doc.periodStart=month+"-01";
    if(doc.periodEnd)doc.periodEnd=month+"-"+String(new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate()).padStart(2,"0");
    doc.revision=(Number(doc.revision)||0)+1;
    docs.put(doc);
    const extracts=tx.objectStore(EXTRACTS),extraction=await request(extracts.get(id));
    if(extraction){extraction.month=month;extraction.updatedAt=new Date().toISOString();extracts.put(extraction);}
    await done;
    return {status:"updated",month};
  }
  async function remove(id) {
    const tx=db.transaction([DOCS,EXTRACTS],"readwrite");tx.objectStore(DOCS).delete(id);tx.objectStore(EXTRACTS).delete(id);await transactionDone(tx);return true;
  }
  async function consultantContext({months=[],types=["cedolino","statino","turni"],maxDocuments=24}={}) {
    const docs=await list();
    const selected=docs.filter(d=>(!months.length||months.some(month=>overlapsMonth(d,month)))&&types.includes(d.type)).slice(0,Math.max(1,maxDocuments));
    const evidence=[];
    for(const doc of selected){const ex=await getExtraction(doc.id);evidence.push({document:{id:doc.id,type:doc.type,month:doc.month,company:doc.company,hash:doc.hash},extraction:ex?.payload??null});}
    return {archive:"local",documents:evidence,notice:"Contesto derivato da documenti archiviati localmente. Il PDF originale non viene incluso né caricato automaticamente su Gemini."};
  }
  return {save,list,get,getExtraction,updateExtraction,updateDocumentMonth,remove,consultantContext,close:()=>db.close()};
}
function stripBlob(d){const {blob,...safe}=d;return safe;}
