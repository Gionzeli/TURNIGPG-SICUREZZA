const PDFJS_VERSION = "4.10.38";
const PDFJS_CDN = "https://cdn.jsdelivr.net/npm/pdfjs-dist@" + PDFJS_VERSION + "/build/";
let pdfjsPromise;
async function loadPdfJs() {
  if (!pdfjsPromise) pdfjsPromise = import(PDFJS_CDN + "pdf.min.mjs").then(pdf => {
    pdf.GlobalWorkerOptions.workerSrc = PDFJS_CDN + "pdf.worker.min.mjs";
    return pdf;
  });
  return pdfjsPromise;
}

const BARCODE_FORMATS = ["qr_code","aztec","code_128","code_39","code_93","codabar","data_matrix","ean_13","ean_8","itf","pdf417","upc_a","upc_e"];

const PRIVACY_REVIEW_DB = "turnigpg-privacy-review";
const PRIVACY_REVIEW_STORE = "reviews";
const PRIVACY_REVIEW_SCHEMA = 1;

export async function hashPrivacyReviewDocument(file, cryptoImpl = globalThis.crypto) {
  if (!(file instanceof Blob) || !cryptoImpl?.subtle?.digest) throw new Error("Impossibile identificare il PDF in modo sicuro su questo dispositivo.");
  const digest = await cryptoImpl.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
}

function openPrivacyReviewDatabase(indexedDBImpl = globalThis.indexedDB) {
  if (!indexedDBImpl?.open) return Promise.reject(new Error("Memoria locale IndexedDB non disponibile."));
  return new Promise((resolve,reject) => {
    const request = indexedDBImpl.open(PRIVACY_REVIEW_DB, PRIVACY_REVIEW_SCHEMA);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PRIVACY_REVIEW_STORE)) db.createObjectStore(PRIVACY_REVIEW_STORE,{keyPath:"documentHash"});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Apertura archivio privacy non riuscita."));
    request.onblocked = () => reject(new Error("Archivio privacy locale bloccato da un'altra scheda."));
  });
}

function validStoredReview(record, documentHash, pageCount) {
  if (!record || record.schema !== PRIVACY_REVIEW_SCHEMA || record.documentHash !== documentHash ||
      record.pageCount !== pageCount || !Array.isArray(record.confirmedPageNumbers) ||
      !Array.isArray(record.masksByPage)) return null;
  const confirmedPageNumbers = [...new Set(record.confirmedPageNumbers.map(Number))]
    .filter(number => Number.isInteger(number) && number >= 1 && number <= pageCount);
  const masksByPage = [];
  for (const entry of record.masksByPage) {
    const pageNumber = Number(entry?.pageNumber);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pageCount || !Array.isArray(entry?.masks)) continue;
    const masks = entry.masks.filter(mask => {
      const v=[mask?.x0,mask?.y0,mask?.x1,mask?.y1].map(Number);
      return v.every(Number.isFinite) && v[0]>=0 && v[1]>=0 && v[2]<=1 && v[3]<=1 && v[2]>v[0] && v[3]>v[1];
    }).map(mask=>({x0:Number(mask.x0),y0:Number(mask.y0),x1:Number(mask.x1),y1:Number(mask.y1)}));
    if (masks.length) masksByPage.push({pageNumber,masks});
  }
  return {confirmedPageNumbers,masksByPage};
}

export async function loadPrivacyReviewState(documentHash, pageCount, indexedDBImpl = globalThis.indexedDB) {
  const db = await openPrivacyReviewDatabase(indexedDBImpl);
  try {
    const record = await new Promise((resolve,reject) => {
      const request=db.transaction(PRIVACY_REVIEW_STORE,"readonly").objectStore(PRIVACY_REVIEW_STORE).get(documentHash);
      request.onsuccess=()=>resolve(request.result || null);
      request.onerror=()=>reject(request.error || new Error("Lettura revisione privacy non riuscita."));
    });
    return validStoredReview(record,documentHash,pageCount);
  } finally { db.close(); }
}

export async function savePrivacyReviewState({documentHash,pageCount,confirmedPageNumbers,masksByPage}, indexedDBImpl = globalThis.indexedDB) {
  if (!/^[a-f0-9]{64}$/.test(String(documentHash)) || !Number.isInteger(pageCount) || pageCount < 1 ||
      !Array.isArray(confirmedPageNumbers) || !Array.isArray(masksByPage)) throw new TypeError("Revisione privacy non valida per il salvataggio.");
  const normalized=validStoredReview({schema:PRIVACY_REVIEW_SCHEMA,documentHash,pageCount,confirmedPageNumbers,masksByPage},documentHash,pageCount);
  if (!normalized) throw new TypeError("Revisione privacy non valida per il salvataggio.");
  const db=await openPrivacyReviewDatabase(indexedDBImpl);
  try {
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(PRIVACY_REVIEW_STORE,"readwrite");
      tx.objectStore(PRIVACY_REVIEW_STORE).put({schema:PRIVACY_REVIEW_SCHEMA,documentHash,pageCount,
        confirmedPageNumbers:normalized.confirmedPageNumbers,masksByPage:normalized.masksByPage,
        updatedAt:new Date().toISOString()});
      tx.oncomplete=()=>resolve();
      tx.onerror=()=>reject(tx.error || new Error("Salvataggio revisione privacy non riuscito."));
      tx.onabort=()=>reject(tx.error || new Error("Salvataggio revisione privacy annullato."));
    });
  } finally { db.close(); }
}

/**
 * Conserva soltanto formato e riquadro dei codici rilevati. Il payload decodificato
 * non viene letto, memorizzato, mostrato o inviato.
 */

/** True only when a manually drawn opaque mask substantially covers a detected sensitive target. */
export function privacyTargetCoveredByMask(target, masks, threshold = 1.0) {
  const values=[target?.x0,target?.y0,target?.x1,target?.y1,threshold].map(Number);
  if(!values.every(Number.isFinite)||values[2]<=values[0]||values[3]<=values[1]||threshold<=0||threshold>1||!Array.isArray(masks))return false;
  const [x0,y0,x1,y1]=values, area=(x1-x0)*(y1-y0);
  return masks.some(mask=>{
    const m=[mask?.x0,mask?.y0,mask?.x1,mask?.y1].map(Number);
    if(!m.every(Number.isFinite)||m[2]<=m[0]||m[3]<=m[1])return false;
    const overlap=Math.max(0,Math.min(x1,m[2])-Math.max(x0,m[0]))*
      Math.max(0,Math.min(y1,m[3])-Math.max(y0,m[1]));
    return overlap/area>=threshold;
  });
}

export function normalizeBarcodeAuditRecord(status, candidates = []) {
  const allowed = ["detected", "none", "unsupported", "error", "timeout", "unmapped"];
  const safeStatus = allowed.includes(status) ? status : "error";
  const safeCandidates = Array.isArray(candidates) ? candidates : [];
  return {
    status: safeStatus,
    detectedCount: safeStatus === "detected" ? safeCandidates.length : 0,
    categories: safeStatus === "detected"
      ? [...new Set(safeCandidates.map(item => String(item?.category || "")).filter(value => value === "qr_code" || value === "barcode"))]
      : []
  };
}

export function normalizeBarcodeDetections(detections, width, height) {
  const w=Number(width),h=Number(height);
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||!Array.isArray(detections))return [];
  return detections.flatMap(item=>{
    const box=item?.boundingBox;
    const values=[box?.x,box?.y,box?.width,box?.height].map(Number);
    if(!values.every(Number.isFinite)||values[0]<0||values[1]<0||values[2]<=0||values[3]<=0||
       values[0]+values[2]>w||values[1]+values[3]>h)return [];
    const format=String(item?.format||"").toLowerCase();
    if(!BARCODE_FORMATS.includes(format))return [];
    return [{category:format==="qr_code"?"qr_code":"barcode",format,
      bbox:{x0:values[0],y0:values[1],x1:values[0]+values[2],y1:values[1]+values[3]}}];
  });
}

async function detectBarcodesOnCanvas(canvas) {
  if(typeof globalThis.BarcodeDetector!=="function")return {status:"unsupported",candidates:[]};
  try{
    const supported=typeof globalThis.BarcodeDetector.getSupportedFormats==="function"
      ? await globalThis.BarcodeDetector.getSupportedFormats() : BARCODE_FORMATS;
    const formats=BARCODE_FORMATS.filter(format=>supported.includes(format));
    if(!formats.length)return {status:"unsupported",candidates:[]};
    const detector=new globalThis.BarcodeDetector({formats});
    const detections=await detector.detect(canvas);
    const candidates=normalizeBarcodeDetections(detections,canvas.width,canvas.height);
    return {status:!detections.length?"none":candidates.length?"detected":"unmapped",candidates};
  }catch{return {status:"error",candidates:[]};}
}

export function mapPrivacyBoxToViewport(box, sourceWidth, sourceHeight, targetWidth, targetHeight) {
  const values = [box?.x0,box?.y0,box?.x1,box?.y1,sourceWidth,sourceHeight,targetWidth,targetHeight].map(Number);
  if (!values.every(Number.isFinite)) return null;
  const [x0,y0,x1,y1,sw,sh,tw,th] = values;
  if (sw <= 0 || sh <= 0 || tw <= 0 || th <= 0 || x1 <= x0 || y1 <= y0) return null;
  const pixel = value => Math.round(value * 1000) / 1000;
  return { x0:pixel(x0/sw*tw), y0:pixel(y0/sh*th), x1:pixel(x1/sw*tw), y1:pixel(y1/sh*th) };
}

export function scaleNormalizedPrivacyMask(mask, width, height) {
  const values=[mask?.x0,mask?.y0,mask?.x1,mask?.y1,width,height].map(Number);
  if(!values.every(Number.isFinite))return null;
  const [x0,y0,x1,y1,w,h]=values;
  if(w<=0||h<=0||x0<0||y0<0||x1>1||y1>1||x1<=x0||y1<=y0)return null;
  const pixel=value=>Math.round(value*1000)/1000;
  return {x0:pixel(x0*w),y0:pixel(y0*h),x1:pixel(x1*w),y1:pixel(y1*h)};
}

export function collectPrivacyCandidates(review) {
  const output = [];
  for (const page of Array.isArray(review?.pages) ? review.pages : []) {
    const seen = new Set();
    for (const candidate of Array.isArray(page?.candidates) ? page.candidates : []) {
      const box = candidate?.bbox;
      if (!box || ![box.x0,box.y0,box.x1,box.y1].every(Number.isFinite) ||
          box.x1 <= box.x0 || box.y1 <= box.y0) continue;
      const key = [candidate.category,box.x0,box.y0,box.x1,box.y1].join(":");
      if (seen.has(key)) continue;
      seen.add(key);
      const source = String(candidate.source || "");
      const sourceLayout = (Array.isArray(page.layouts) ? page.layouts : [])
        .find(layout => layout.source === source && Number(layout.width) > 0 && Number(layout.height) > 0)
        || (Array.isArray(page.layouts) ? page.layouts : []).find(layout => Number(layout.width) > 0 && Number(layout.height) > 0);
      output.push({
        pageNumber: Number(page.pageNumber),
        category: String(candidate.category || "dato da verificare"),
        source,
        sourceWidth: Number(sourceLayout?.width || 0) || null,
        sourceHeight: Number(sourceLayout?.height || 0) || null,
        bbox: { ...box }
      });
    }
  }
  return output;
}

export function canConfirmPrivacyPage({ visualInspectionConfirmed, targets = [], masks = [] } = {}) {
  if (visualInspectionConfirmed !== true || !Array.isArray(targets) || !Array.isArray(masks)) return false;
  return targets.every(target => privacyTargetCoveredByMask(target, masks, 1.0));
}

/**
 * Converte i candidati PII geometrici in maschere suggerite, espanse di un
 * piccolo margine. Sono proposte automatiche: non sostituiscono il controllo
 * visivo di firme, timbri, dati non riconosciuti o pagine senza geometria.
 */
export function createSuggestedPrivacyMasks(candidates, sourceWidth, sourceHeight, targetWidth, targetHeight, padding = 0.003) {
  const values = [sourceWidth, sourceHeight, targetWidth, targetHeight, padding].map(Number);
  if (!values.every(Number.isFinite) || values.slice(0, 4).some(value => value <= 0) || padding < 0 || padding > 0.05 || !Array.isArray(candidates)) return [];
  const [sw, sh, tw, th, pad] = values;
  const output = [];
  const seen = new Set();
  for (const candidate of candidates) {
    const box = candidate?.bbox || candidate;
    const mapped = mapPrivacyBoxToViewport(box, sw, sh, tw, th);
    if (!mapped) continue;
    const normalized = {
      x0: Math.max(0, mapped.x0 / tw - pad),
      y0: Math.max(0, mapped.y0 / th - pad),
      x1: Math.min(1, mapped.x1 / tw + pad),
      y1: Math.min(1, mapped.y1 / th + pad)
    };
    // Stabilizza i decimali normalizzati per storage e confronti riproducibili.
    const mask = Object.fromEntries(Object.entries(normalized).map(([key, value]) => [key, Number(value.toFixed(5))]));
    if (mask.x1 <= mask.x0 || mask.y1 <= mask.y0) continue;
    const key = [mask.x0, mask.y0, mask.x1, mask.y1].map(value => value.toFixed(5)).join(":");
    if (!seen.has(key)) { seen.add(key); output.push(mask); }
  }
  return output;
}

const categoryLabel = value => ({
  fiscal_code:"Codice fiscale", iban:"IBAN", email:"Email", phone:"Telefono", signature_label:"Etichetta firma: controllare e oscurare l’area della firma",
  identity_label:"Etichetta nome/intestatario", identity_value:"Nome/cognome",
  employee_id_label:"Etichetta matricola", employee_id_value:"Matricola",
  address_or_residence_label:"Etichetta indirizzo", address_value:"Indirizzo",
  fiscal_code_label:"Etichetta codice fiscale", iban_label:"Etichetta IBAN",
  email_label:"Etichetta email", phone_label:"Etichetta telefono"
}[value] || value.replace(/_/g," "));

/**
 * Revisione visiva locale: mostra il documento originale nel browser e permette
 * di aggiungere rettangoli da oscurare. Non modifica il file originale e non
 * produce un documento condivisibile.
 */
export async function openPrivacyReview({ file, review } = {}) {
  if (!(file instanceof Blob)) throw new TypeError("Documento non disponibile per la revisione locale.");
  const candidates = collectPrivacyCandidates(review);
  const overlay = document.createElement("div");
  overlay.style.cssText = "position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;padding:8px;background:rgba(0,0,0,.72)";
  const panel = document.createElement("section");
  panel.setAttribute("role","dialog"); panel.setAttribute("aria-modal","true");
  panel.setAttribute("aria-label","Revisione privacy documento");
  panel.style.cssText = "width:min(980px,100%);height:min(96vh,100%);display:flex;flex-direction:column;gap:8px;padding:12px;background:var(--card,#fff);color:var(--tx,#222);border:1px solid var(--line,#ccc);border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.4)";
  const title=document.createElement("h2"); title.textContent="CONTROLLO PRIVACY LOCALE"; title.style.cssText="font-size:17px;margin:0";
  const warning=document.createElement("p"); warning.textContent="Controlla ogni pagina. “Oscura candidati rilevati” applica maschere nere automatiche ai dati individuati; verifica il risultato e aggiungi rettangoli manuali per dati non rilevati. I riquadri ambra sono soltanto candidati finché non vengono mascherati. Maschere e conferme vengono salvate localmente sul dispositivo se IndexedDB è disponibile; in caso contrario restano solo nella sessione e compare un avviso. Il PDF originale non viene copiato nell'archivio privacy. La copia PDF scaricata non è certificata e non autorizza l'invio a Gemini."; warning.style.cssText="font-size:12px;line-height:1.4;margin:0;color:var(--mu,#666)";
  const nav=document.createElement("div"); nav.style.cssText="display:flex;align-items:center;gap:8px;flex-wrap:wrap";
  const prev=document.createElement("button"); prev.type="button"; prev.textContent="‹ Pagina precedente";
  const next=document.createElement("button"); next.type="button"; next.textContent="Pagina successiva ›";
  const pageLabel=document.createElement("strong"); pageLabel.style.cssText="font-size:13px";
  const autoMask=document.createElement("button"); autoMask.type="button"; autoMask.textContent="Oscura candidati rilevati";
  const draw=document.createElement("button"); draw.type="button"; draw.textContent="Aggiungi area da oscurare";
  const undo=document.createElement("button"); undo.type="button"; undo.textContent="Annulla ultima area";
  const visualCheckRow=document.createElement("label"); visualCheckRow.style.cssText="display:flex;align-items:flex-start;gap:9px;font-size:13px;line-height:1.35;padding:8px;border:1px solid var(--line,#ccc);border-radius:8px";
  const visualCheck=document.createElement("input"); visualCheck.type="checkbox"; visualCheck.style.cssText="width:20px;height:20px;flex:0 0 auto;margin:0";
  const visualCheckText=document.createElement("span"); visualCheckText.textContent="Ho controllato tutta la pagina, comprese firme, timbri, QR/barcode e dati personali nelle immagini; ho oscurato manualmente ogni elemento personale."; visualCheckRow.append(visualCheck,visualCheckText);
  const markReviewed=document.createElement("button"); markReviewed.type="button"; markReviewed.textContent="Segna pagina controllata";
  const canvasWrap=document.createElement("div"); canvasWrap.style.cssText="flex:1;min-height:120px;overflow:auto;text-align:center;border:1px solid var(--line,#ccc);border-radius:9px;background:#777;padding:4px";
  const canvas=document.createElement("canvas"); canvas.style.cssText="display:block;max-width:100%;height:auto;margin:0 auto;touch-action:none;cursor:crosshair";
  const status=document.createElement("p"); status.style.cssText="font-size:12px;line-height:1.4;margin:0;white-space:pre-wrap";
  const footer=document.createElement("div"); footer.style.cssText="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap";
  const count=document.createElement("span"); count.style.cssText="font-size:12px;color:var(--mu,#666)";
  const makeCopy=document.createElement("button"); makeCopy.type="button"; makeCopy.textContent="Crea copia PDF oscurata"; makeCopy.disabled=true;
  const close=document.createElement("button"); close.type="button"; close.className="pri"; close.textContent="Chiudi controllo";
  nav.append(prev,pageLabel,next,autoMask,draw,undo,markReviewed); canvasWrap.append(canvas); footer.append(count,makeCopy,close);
  panel.append(title,warning,visualCheckRow,nav,canvasWrap,status,footer); overlay.append(panel); document.body.append(overlay);

  let pageNumber=1, pageCount=0, drawing=false, drawMode=false, start=null, currentPage=null;
  const manualMasks = new Map();
  const pageSizes = new Map();
  const reviewedPages = new Set(Array.isArray(review?.confirmedPageNumbers) ? review.confirmedPageNumbers.map(Number) : []);
  for (const entry of (Array.isArray(review?.masksByPage) ? review.masksByPage : Array.isArray(review?.manualMasksByPage) ? review.manualMasksByPage : [])) {
    const number=Number(entry?.pageNumber);
    if(!Number.isInteger(number)||number<1||!Array.isArray(entry?.masks))continue;
    const valid=entry.masks.filter(mask=>{
      const values=[mask?.x0,mask?.y0,mask?.x1,mask?.y1].map(Number);
      return values.every(Number.isFinite)&&values[0]>=0&&values[1]>=0&&values[2]<=1&&values[3]<=1&&values[2]>values[0]&&values[3]>values[1];
    }).map(mask=>({x0:Number(mask.x0),y0:Number(mask.y0),x1:Number(mask.x1),y1:Number(mask.y1)}));
    if(valid.length)manualMasks.set(number,valid);
  }
  const candidatesByPage = new Map();
  const privacyTargetsByPage = new Map();
  const barcodeAuditByPage = new Map();
  for (const item of candidates) {
    if (!candidatesByPage.has(item.pageNumber)) candidatesByPage.set(item.pageNumber,[]);
    candidatesByPage.get(item.pageNumber).push(item);
  }
  let pdf=null, imageBitmap=null, settled=false, resolveClosed, documentHash=null, redactedPdfBlob=null, redactionBuild=null, storageStatus="Salvataggio locale non ancora verificato.";
  const closed = new Promise(resolve => { resolveClosed = resolve; });
  const ctx=canvas.getContext("2d",{alpha:false});
  const getMasks=number=>manualMasks.get(number)||[];
  const totalManualMasks=()=>[...manualMasks.values()].reduce((total,list)=>total+list.length,0);
  const canCreateCopy=()=>reviewedPages.size===pageCount&&privacyTargetsByPage.size===pageCount&&totalManualMasks()>0;
  let persistChain=Promise.resolve();
  const persistReview=()=>{
    if(!documentHash)return Promise.resolve(false);
    const snapshot={
      documentHash,pageCount,
      confirmedPageNumbers:[...reviewedPages],
      masksByPage:[...manualMasks.entries()].map(([number,masks])=>({pageNumber:number,masks:masks.map(mask=>({...mask}))}))
    };
    persistChain=persistChain.then(()=>savePrivacyReviewState(snapshot)).then(()=>{
      storageStatus="Revisione salvata sul dispositivo (solo maschere e conferme; PDF originale non copiato nell'archivio privacy).";
      if(!settled&&status.isConnected)status.textContent+="\\n"+storageStatus;
      return true;
    }).catch(error=>{
      storageStatus="ATTENZIONE: salvataggio persistente non disponibile ("+(error?.message||"errore")+"). La revisione resta solo in memoria.";
      if(!settled&&status.isConnected)status.textContent+="\\n"+storageStatus;
      return false;
    });
    return persistChain;
  };
  const closeDialog=async()=>{
    if(settled)return;
    close.dataset.closeState="saving";
    status.textContent="Salvataggio revisione privacy…";
    const saved=await persistReview();
    if(settled)return;
    if(saved===false){
      close.dataset.closeState="save-failed";
      status.textContent="Impossibile salvare la revisione privacy sul dispositivo. Controlla la memoria locale e riprova: il controllo resta aperto.";
      return;
    }
    close.dataset.closeState="waiting-render";
    // Finish queued PDF.js rendering before destroying its worker. Barcode
    // detection is bounded separately, so this wait should be short.
    try{await Promise.race([renderQueue.catch(()=>{}),new Promise(resolve=>setTimeout(resolve,5000))])}catch{}
    close.dataset.closeState="closing";
    settled=true;overlay.remove();
    try{await pdf?.destroy?.()}catch{}
    try{imageBitmap?.close?.()}catch{}
    close.dataset.closeState="closed";
    resolveClosed({
      closed:true,
      manualMaskCount:[...manualMasks.values()].reduce((n,list)=>n+list.length,0),
      reviewedPageCount:pageCount,
      masksByPage:[...manualMasks.entries()].map(([number,masks])=>({pageNumber:number,masks:masks.map(mask=>({...mask}))})),
      pageSizesByPage:[...pageSizes.entries()].map(([number,size])=>({pageNumber:number,...size})),
      confirmedPageNumbers:[...reviewedPages].sort((a,b)=>a-b),
      masksCoordinateSpace:"normalized-page-fraction-0-to-1",
      privacyTargetsByPage:[...privacyTargetsByPage.entries()].map(([number,targets])=>({pageNumber:number,targets:targets.map(target=>({x0:target.x0,y0:target.y0,x1:target.x1,y1:target.y1}))})),
       barcodeAuditByPage:[...barcodeAuditByPage.entries()].sort((a,b)=>a[0]-b[0]).map(([number,audit])=>({pageNumber:number,...audit})),
      shareAuthorized:false,
      redactedPdfBlob,
      redactionBuild
    });
  };
  close.addEventListener("click",closeDialog);
  autoMask.addEventListener("click",()=>{
    const sourceCandidates=candidatesByPage.get(pageNumber)||[];
    const layout=(review?.pages||[]).find(page=>Number(page.pageNumber)===pageNumber);
    const sourceLayout=(layout?.layouts||[]).find(item=>item.width&&item.height);
    const fallbackWidth=Number(sourceLayout?.width||imageBitmap?.width||canvas.width);
    const fallbackHeight=Number(sourceLayout?.height||imageBitmap?.height||canvas.height);
    const suggested=sourceCandidates.flatMap(item=>createSuggestedPrivacyMasks(
      [item],Number(item.sourceWidth||fallbackWidth),Number(item.sourceHeight||fallbackHeight),canvas.width,canvas.height
    ));
    if(!suggested.length){
      status.textContent="Nessun candidato automatico con coordinate affidabili in questa pagina. Controlla a vista e usa “Aggiungi area da oscurare” per firme, timbri, coordinate bancarie o altri dati.";
      return;
    }
    const existing=getMasks(pageNumber);
    const known=new Set(existing.map(mask=>[mask.x0,mask.y0,mask.x1,mask.y1].map(value=>Number(value).toFixed(5)).join(":")));
    const added=suggested.filter(mask=>!known.has([mask.x0,mask.y0,mask.x1,mask.y1].map(value=>Number(value).toFixed(5)).join(":")));
    manualMasks.set(pageNumber,[...existing,...added]);
    reviewedPages.delete(pageNumber);
    void persistReview();
    status.textContent="Applicate "+added.length+" maschere suggerite sui candidati rilevati. Controlla comunque tutta la pagina: firme, timbri, QR/barcode e dati nelle immagini possono richiedere maschere manuali.";
    renderPage();
  });
  makeCopy.addEventListener("click",async()=>{
    if(reviewedPages.size!==pageCount){status.textContent="Controlla e contrassegna tutte le pagine prima di creare la copia.";return}
    if(totalManualMasks()<1){status.textContent="Nessuna area oscurata: aggiungi almeno un rettangolo nero sui dati personali prima di creare la copia.";return}
    makeCopy.disabled=true;makeCopy.textContent="Creazione PDF locale…";
    try{
      const builder=await import("./reviewed-image-only-pdf.mjs");
      const masksByPage=[...manualMasks.entries()].map(([number,masks])=>({pageNumber:number,masks:masks.map(mask=>({...mask}))}));
      const output=await builder.buildReviewedImageOnlyPdf({
        file,confirmedPageNumbers:[...reviewedPages],masksByPage,privacyTargetsByPage:[...privacyTargetsByPage.entries()].map(([number,targets])=>({pageNumber:number,targets:targets.map(target=>({x0:target.x0,y0:target.y0,x1:target.x1,y1:target.y1}))})),scale:1.7,quality:0.92
      });
      const blob=new Blob([output.bytes],{type:"application/pdf"});
      redactedPdfBlob=blob;
      redactionBuild={sourceDocumentHash:documentHash,redactedDocumentHash:await hashPrivacyReviewDocument(blob),pageCount:output.pageCount,maskCount:output.maskCount,pagesRasterized:output.pagesRasterized,allPagesReviewed:output.allPagesReviewed,metadataStatus:output.metadataStatus,structuralVerification:output.structuralVerification,textLayer:output.textLayer,safeToShare:false,shareAuthorized:false,reviewRequired:true,pixelPrivacyAudit:"required"};
      const url=URL.createObjectURL(blob),link=document.createElement("a");
      link.href=url;link.download="documento-oscurato-non-verificato.pdf";
      document.body.appendChild(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      status.textContent="Copia PDF raster creata. Verifica strutturale superata e maschere ricontrollate nei pixel del PDF finale. Pagine: "+output.pagesRasterized+"; aree oscurate: "+output.maskCount+". Il controllo visivo completo di tutti i dati personali resta obbligatorio: NON autorizzata per Gemini.";
    }catch(error){
      status.textContent="Creazione copia non riuscita: "+(error?.message||"errore locale")+". Nessun documento è stato inviato.";
    }finally{
      makeCopy.disabled=!canCreateCopy();
      makeCopy.textContent="Crea copia PDF oscurata";
    }
  });
  overlay.addEventListener("click",event=>{if(event.target===overlay)closeDialog()});
  prev.addEventListener("click",()=>{if(pageNumber>1){pageNumber--;renderPage()}});
  next.addEventListener("click",()=>{if(pageNumber<pageCount){pageNumber++;renderPage()}});
  draw.addEventListener("click",()=>{drawMode=!drawMode;canvas.dataset.drawMode=String(drawMode);draw.textContent=drawMode?"Termina aggiunta aree":"Aggiungi area da oscurare";status.textContent=drawMode?"Trascina sul documento per delimitare un'area.":"Modalità disegno disattivata."});
  undo.addEventListener("click",()=>{const list=getMasks(pageNumber);if(list.length){list.pop();manualMasks.set(pageNumber,list);reviewedPages.delete(pageNumber);void persistReview()}renderPage()});
  visualCheck.addEventListener("change",()=>{
    if(!visualCheck.checked&&reviewedPages.has(pageNumber)){reviewedPages.delete(pageNumber);void persistReview();renderPage();}
  });
  markReviewed.addEventListener("click",()=>{
    if(reviewedPages.has(pageNumber)){reviewedPages.delete(pageNumber);visualCheck.checked=false;void persistReview();renderPage();return;}
    const targets=privacyTargetsByPage.get(pageNumber)||[];
    const masks=getMasks(pageNumber);
    if(!canConfirmPrivacyPage({visualInspectionConfirmed:visualCheck.checked,targets,masks})){
      const uncovered=targets.filter(target=>!privacyTargetCoveredByMask(target,masks,1.0));
      status.textContent=!visualCheck.checked
        ?"Conferma bloccata: prima spunta la conferma di controllo visivo completo, incluse firme, timbri, QR/barcode e dati nelle immagini."
        :"Conferma bloccata: "+uncovered.length+" riquadri automatici (PII/QR/barcode) non sono coperti al 100%. Oscurali e riprova.";
      return;
    }
    reviewedPages.add(pageNumber);void persistReview();renderPage();
  });
  const pointerPoint=event=>{const rect=canvas.getBoundingClientRect();return {x:(event.clientX-rect.left)*canvas.width/rect.width,y:(event.clientY-rect.top)*canvas.height/rect.height}};
  canvas.addEventListener("pointerdown",event=>{if(!drawMode)return;drawing=true;start=pointerPoint(event);canvas.dataset.pointerDown="true";try{canvas.setPointerCapture?.(event.pointerId)}catch{}});
  canvas.addEventListener("pointerup",event=>{
    if(!drawing||!start)return; drawing=false; canvas.dataset.pointerUp="true"; const end=pointerPoint(event);
    const box={x0:Math.min(start.x,end.x),y0:Math.min(start.y,end.y),x1:Math.max(start.x,end.x),y1:Math.max(start.y,end.y)};
    if(box.x1-box.x0>=5&&box.y1-box.y0>=5){
      const list=getMasks(pageNumber);
      list.push({x0:box.x0/canvas.width,y0:box.y0/canvas.height,x1:box.x1/canvas.width,y1:box.y1/canvas.height});
      manualMasks.set(pageNumber,list);reviewedPages.delete(pageNumber);canvas.dataset.lastMask="true";void persistReview()
    }
    start=null;renderPage();
  });
  canvas.addEventListener("pointercancel",()=>{drawing=false;start=null;renderPage()});

  // Serialize PDF.js renders: resizing/reusing the same canvas while a prior
  // render task is active makes PDF.js reject with RenderingCancelledException.
  let renderQueue=Promise.resolve();
  function renderPage(){
    const queued=renderQueue.catch(()=>{}).then(renderPageNow);
    renderQueue=queued;
    return queued;
  }
  async function renderPageNow() {
    canvas.dataset.ready="false";
    status.textContent="Caricamento pagina "+pageNumber+"…";
    prev.disabled=pageNumber<=1; next.disabled=pageNumber>=pageCount;
    pageLabel.textContent="Pagina "+pageNumber+" / "+pageCount;
    markReviewed.textContent=reviewedPages.has(pageNumber)?"Pagina controllata ✓":"Segna pagina controllata";
    visualCheck.checked=reviewedPages.has(pageNumber);
    makeCopy.disabled=!canCreateCopy();
    const sourceCandidates=candidatesByPage.get(pageNumber)||[];
    if(pdf){
      const page=await pdf.getPage(pageNumber), viewport=page.getViewport({scale:1.35});
      canvas.width=Math.ceil(viewport.width); canvas.height=Math.ceil(viewport.height);
      await page.render({canvasContext:ctx,viewport}).promise;
      currentPage={width:viewport.width,height:viewport.height};
    }else{
      const scale=Math.min(1.35,1800/Math.max(imageBitmap.width,imageBitmap.height));
      canvas.width=Math.ceil(imageBitmap.width*scale);canvas.height=Math.ceil(imageBitmap.height*scale);
      ctx.drawImage(imageBitmap,0,0,canvas.width,canvas.height);
      currentPage={width:canvas.width,height:canvas.height};
    }
    // BarcodeDetector is optional and may stall on some mobile/browser builds.
    // It must never hold the PDF render queue open or prevent the user from closing
    // the local privacy review. A timeout is treated as "manual check required".
    const barcodeScan=await Promise.race([
      detectBarcodesOnCanvas(canvas),
      new Promise(resolve=>setTimeout(()=>resolve({status:"timeout",candidates:[]}),2500))
    ]);
    const barcodeAudit=normalizeBarcodeAuditRecord(barcodeScan.status,barcodeScan.candidates);
    barcodeAuditByPage.set(pageNumber,barcodeAudit);
    const privacyTargets=[];
    for(const barcode of barcodeScan.candidates){
      privacyTargets.push({x0:barcode.bbox.x0/canvas.width,y0:barcode.bbox.y0/canvas.height,
        x1:barcode.bbox.x1/canvas.width,y1:barcode.bbox.y1/canvas.height,category:barcode.category});
    }
    canvas.dataset.barcodeScanStatus=barcodeScan.status;
    canvas.dataset.barcodeCount=String(barcodeAudit.detectedCount);
    for(const item of barcodeScan.candidates){
      const box=item.bbox;
      ctx.save();ctx.strokeStyle="#d946ef";ctx.lineWidth=Math.max(3,canvas.width/500);ctx.setLineDash([5,3]);
      ctx.strokeRect(box.x0,box.y0,box.x1-box.x0,box.y1-box.y0);ctx.restore();
    }
    const layout=(review?.pages||[]).find(p=>Number(p.pageNumber)===pageNumber);
    const fallbackLayout=(layout?.layouts||[]).find(x=>x.width&&x.height);
    const fallbackWidth=Number(fallbackLayout?.width||imageBitmap?.width||canvas.width);
    const fallbackHeight=Number(fallbackLayout?.height||imageBitmap?.height||canvas.height);
    for(const item of sourceCandidates){
      const sourceWidth=Number(item.sourceWidth||fallbackWidth);
      const sourceHeight=Number(item.sourceHeight||fallbackHeight);
      const box=mapPrivacyBoxToViewport(item.bbox,sourceWidth,sourceHeight,canvas.width,canvas.height);
      if(!box)continue;
      privacyTargets.push({x0:box.x0/canvas.width,y0:box.y0/canvas.height,
        x1:box.x1/canvas.width,y1:box.y1/canvas.height,category:item.category});
      ctx.save();ctx.strokeStyle="#ffb000";ctx.lineWidth=Math.max(2,canvas.width/650);ctx.setLineDash([7,4]);ctx.strokeRect(box.x0,box.y0,box.x1-box.x0,box.y1-box.y0);ctx.restore();
    }
    privacyTargetsByPage.set(pageNumber,privacyTargets);
    if(reviewedPages.has(pageNumber)&&privacyTargets.some(target=>!privacyTargetCoveredByMask(target,getMasks(pageNumber),1.0))){
      reviewedPages.delete(pageNumber);
      void persistReview();
    }
    pageSizes.set(pageNumber,{width:canvas.width,height:canvas.height});
    for(const normalized of getMasks(pageNumber)){
      const box={x0:normalized.x0*canvas.width,y0:normalized.y0*canvas.height,x1:normalized.x1*canvas.width,y1:normalized.y1*canvas.height};
      ctx.save();ctx.fillStyle="#000";ctx.fillRect(box.x0,box.y0,box.x1-box.x0,box.y1-box.y0);ctx.strokeStyle="#ff4040";ctx.lineWidth=2;ctx.strokeRect(box.x0,box.y0,box.x1-box.x0,box.y1-box.y0);ctx.restore();
    }
    const missing=(review?.missingPageNumbers||[]).includes(pageNumber);
    status.textContent=(missing?"ATTENZIONE: nessuna geometria leggibile rilevata per questa pagina. ":"")+
      sourceCandidates.length+" candidati automatici evidenziati. "+getMasks(pageNumber).length+" aree oscurate (automatiche suggerite o manuali). "+
      "Firma e timbri devono essere controllati a vista. "+
      (barcodeScan.status==="detected"?"Rilevati "+barcodeScan.candidates.length+" possibili QR/barcode: controllali e oscurali manualmente. ":
       barcodeScan.status==="unsupported"?"Rilevamento QR/barcode non supportato da questo browser: controllo visivo obbligatorio. ":
       barcodeScan.status==="error"?"Controllo automatico QR/barcode non riuscito: verifica a vista. ":
       barcodeScan.status==="timeout"?"Rilevamento QR/barcode scaduto: verifica manuale obbligatoria. ":
        barcodeScan.status==="unmapped"?"QR/barcode presenti ma coordinate non utilizzabili: controllo manuale obbligatorio. ":
       "Nessun QR/barcode rilevato automaticamente; il controllo visivo resta obbligatorio. ")+
      (reviewedPages.has(pageNumber)?" Pagina contrassegnata come controllata.":" Pagina non ancora confermata.");
    count.textContent="Pagine controllate: "+reviewedPages.size+"/"+pageCount+". Candidati ricalcolati: "+privacyTargetsByPage.size+"/"+pageCount+". Aree manuali aggiunte: "+[...manualMasks.values()].reduce((n,list)=>n+list.length,0)+". I candidati ambra non sono ancora maschere applicate.";
    canvas.dataset.ready="true";
  }

  try{
    if(file.type==="application/pdf"||/\.pdf$/i.test(file.name||"")){
      const pdfjs=await loadPdfJs();
      pdf=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
      pageCount=pdf.numPages;
    }else{
      imageBitmap=await createImageBitmap(file);pageCount=1;
    }
    if(!pageCount)throw new Error("Documento senza pagine.");
    try {
      documentHash=await hashPrivacyReviewDocument(file);
      const saved=await loadPrivacyReviewState(documentHash,pageCount);
      if(saved){
        manualMasks.clear();
        for(const entry of saved.masksByPage)manualMasks.set(entry.pageNumber,entry.masks.map(mask=>({...mask})));
        reviewedPages.clear();
        for(const number of saved.confirmedPageNumbers)reviewedPages.add(number);
        storageStatus="Revisione precedente ripristinata dal dispositivo: "+reviewedPages.size+"/"+pageCount+" pagine confermate.";
      }else{
        storageStatus="Archivio privacy locale attivo: le maschere e le conferme verranno salvate automaticamente.";
      }
    } catch(error) {
      documentHash=null;
      storageStatus="ATTENZIONE: archivio privacy locale non disponibile ("+(error?.message||"errore")+"). Non chiudere la schermata se vuoi conservare le modifiche correnti.";
    }
    await renderPage();
    status.textContent+="\\n"+storageStatus;
  }catch(error){closeDialog();throw error}
  return await closed;
}
