// Protezione locale prima di Gemini: PDF rasterizzato, dati riconosciuti oscurati,
// metadati eliminati e revisione visiva obbligatoria prima di autorizzare l'invio.
const PDFJS_VERSION="4.10.38",TESS_VERSION="5.1.1";
const PDFJS_CDN="https://cdn.jsdelivr.net/npm/pdfjs-dist@"+PDFJS_VERSION+"/build/";
const TESS_CDN="https://cdn.jsdelivr.net/npm/tesseract.js@"+TESS_VERSION+"/dist/";
const verifiedPages=new WeakSet();
let pdfjsPromise,tesseractPromise;
const LABEL=/\b(?:nome(?:\s+e\s+cognome)?|cognome|dipendente|lavoratore|matricola|codice\s+fiscale|cod\.?\s*fiscale|iban|indirizzo|residenza|domicilio|telefono|cellulare|e[ -]?mail|pec|firma(?:\s+del\s+dipendente)?|firmato)\b/i;
const VALUE=/\b[A-Z]{6}[0-9]{2}[A-EHLMPR-T][0-9]{2}[A-Z][0-9]{3}[A-Z]\b|\bIT\d{2}[A-Z]\d{10}[0-9A-Z]{12}\b|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|\b(?:\+39[ .-]?)?(?:\d[ .-]?){9,12}\b/i;

export function groupOcrWordsIntoLines(words=[]){
 const valid=words.filter(w=>String(w?.text||"").trim()&&w?.bbox&&[w.bbox.x0,w.bbox.y0,w.bbox.x1,w.bbox.y1].every(Number.isFinite));
 valid.sort((a,b)=>(a.bbox.y0+a.bbox.y1)/2-(b.bbox.y0+b.bbox.y1)/2);
 const lines=[];
 for(const word of valid){
  const center=(word.bbox.y0+word.bbox.y1)/2;
  let line=lines.find(x=>Math.abs(x.center-center)<=Math.max(8,(word.bbox.y1-word.bbox.y0)*.55));
  if(!line){line={center,words:[]};lines.push(line)}
  line.words.push(word);line.center=line.words.reduce((s,x)=>s+(x.bbox.y0+x.bbox.y1)/2,0)/line.words.length;
 }
 return lines.map(line=>{line.words.sort((a,b)=>a.bbox.x0-b.bbox.x0);return{
  text:line.words.map(w=>String(w.text).trim()).join(" "),words:line.words,
  bbox:{x0:Math.min(...line.words.map(w=>w.bbox.x0)),y0:Math.min(...line.words.map(w=>w.bbox.y0)),x1:Math.max(...line.words.map(w=>w.bbox.x1)),y1:Math.max(...line.words.map(w=>w.bbox.y1))}
 }});
}
export function findSensitiveRedactionRects(words,width,height){
 const lines=groupOcrWordsIntoLines(words),rects=[];
 const add=(b,o={})=>{const x=Math.max(0,Math.floor(b.x0-(o.left??8))),y=Math.max(0,Math.floor(b.y0-(o.top??5))),r=Math.min(width,Math.ceil(b.x1+(o.right??8))),bt=Math.min(height,Math.ceil(b.y1+(o.bottom??5)));if(r>x&&bt>y)rects.push({x,y,width:r-x,height:bt-y,reason:o.reason||"personal-data"})};
 for(let i=0;i<lines.length;i++){
  const line=lines[i],label=LABEL.test(line.text),value=VALUE.test(line.text);
  if(!label&&!value)continue;
  const signature=/\bfirma|firmato\b/i.test(line.text);
  add(line.bbox,{right:signature?width:8,bottom:signature?120:5,reason:signature?"signature-area":label?"sensitive-label-and-value":"sensitive-value"});
  if(label&&!/[:=]/.test(line.text)&&line.words.length<=3&&lines[i+1])add(lines[i+1].bbox,{reason:"value-following-sensitive-label"});
 }
 return rects;
}
async function loadPdfJs(){if(!pdfjsPromise)pdfjsPromise=import(PDFJS_CDN+"pdf.min.mjs").then(pdf=>{pdf.GlobalWorkerOptions.workerSrc=PDFJS_CDN+"pdf.worker.min.mjs";return pdf});return pdfjsPromise}
async function loadTesseract(){if(!tesseractPromise)tesseractPromise=import(TESS_CDN+"tesseract.esm.min.js");return tesseractPromise}
function hasImageOperators(list,OPS){const ops=[OPS.paintImageXObject,OPS.paintJpegXObject,OPS.paintInlineImageXObject,OPS.paintImageMaskXObject].filter(Number.isInteger);return list.fnArray.some(op=>ops.includes(op))}
async function barcodeDetector(){if(typeof globalThis.BarcodeDetector!=="function")return null;try{const formats=await globalThis.BarcodeDetector.getSupportedFormats(),wanted=["qr_code","code_128","code_39","code_93","codabar","ean_13","ean_8","itf","upc_a","upc_e"],supported=wanted.filter(x=>formats.includes(x));return supported.length?new globalThis.BarcodeDetector({formats:supported}):null}catch{return null}}
export function isVerifiedRedactedGeminiPage(blob){return blob instanceof Blob&&verifiedPages.has(blob)}
export async function prepareGeminiInput(file,status){
 if(!(file instanceof Blob)||!file.size)throw new Error("Documento vuoto o non valido.");
 if(file.type!=="application/pdf"&&!String(file.name||"").toLowerCase().endsWith(".pdf"))throw new Error("Per proteggere il documento, in questa fase Gemini accetta solo PDF.");
 if(file.size>12*1024*1024)throw new Error("PDF troppo grande: limite locale 12 MB.");
 const pdfjs=await loadPdfJs(),pdf=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true}).promise;
 if(!pdf.numPages||pdf.numPages>20)throw new Error("Il PDF deve contenere da 1 a 20 pagine.");
 const {createWorker}=await loadTesseract(),worker=await createWorker("ita",1,{workerPath:TESS_CDN+"worker.min.js",corePath:"https://cdn.jsdelivr.net/npm/tesseract.js-core@"+TESS_VERSION+"/tesseract-core.wasm.js",langPath:"https://tessdata.projectnaptha.com/4.0.0",logger:m=>{if(status&&m?.status==="recognizing text")status.textContent="Protezione locale: OCR pagina "+Math.round((m.progress||0)*100)+"%…"}});
 const detector=await barcodeDetector(),pages=[],report={pages:pdf.numPages,textMasks:0,barcodeMasks:0,imagePages:0,metadataRemoved:true,manualVisualReviewRequired:true};
 try{
  for(let n=1;n<=pdf.numPages;n++){
   if(status)status.textContent="Protezione locale: pagina "+n+" di "+pdf.numPages+"…";
   const page=await pdf.getPage(n),viewport=page.getViewport({scale:2}),canvas=document.createElement("canvas");
   canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
   const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw new Error("Canvas non disponibile: invio Gemini bloccato.");
   await page.render({canvasContext:ctx,viewport}).promise;
   const ops=await page.getOperatorList(),hasImages=hasImageOperators(ops,pdfjs.OPS);
   if(hasImages)report.imagePages++;
   if(hasImages&&!detector)throw new Error("Pagina "+n+": QR/barcode non verificabili su questo browser. Documento non inviato.");
   const ocr=await worker.recognize(canvas),words=(ocr.data?.words||[]).filter(w=>Number(w.confidence??0)>=35);
   if(words.length<4)throw new Error("Pagina "+n+": testo insufficiente per verificare l'oscuramento. Documento non inviato.");
   const rects=findSensitiveRedactionRects(words,canvas.width,canvas.height);report.textMasks+=rects.length;
   for(const r of rects){ctx.fillStyle="#000";ctx.fillRect(r.x,r.y,r.width,r.height)}
   if(detector){const codes=await detector.detect(canvas);for(const code of codes){const b=code.boundingBox;if(!b)throw new Error("QR/barcode rilevato ma area non verificabile: invio bloccato.");const x=Math.max(0,Math.floor(b.x-8)),y=Math.max(0,Math.floor(b.y-8)),right=Math.min(canvas.width,Math.ceil(b.x+b.width+8)),bottom=Math.min(canvas.height,Math.ceil(b.y+b.height+8));ctx.fillStyle="#000";ctx.fillRect(x,y,right-x,bottom-y);report.barcodeMasks++}}
   const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Impossibile creare la copia oscurata.")),"image/png"));
   if(blob.size>18*1024*1024)throw new Error("Pagina oscurata troppo grande per Gemini.");
   pages.push(blob);canvas.width=0;canvas.height=0;
  }
 }finally{await worker.terminate()}
 if(!pages.length)throw new Error("Nessuna pagina protetta: invio Gemini bloccato.");
 return Object.freeze({pages,report,reviewRequired:true,source:"local-raster-redaction-v1"});
}
export function confirmGeminiRedactionReview(prepared,confirmed){
 if(!prepared||prepared.source!=="local-raster-redaction-v1"||!Array.isArray(prepared.pages)||!prepared.pages.length)throw new Error("Pacchetto di protezione non valido.");
 if(confirmed!==true)throw new Error("Revisione privacy non confermata: invio Gemini bloccato.");
 for(const page of prepared.pages)verifiedPages.add(page);
 return prepared.pages;
}
