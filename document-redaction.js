// Rasterizzazione locale per Gemini. Nessun OCR locale, PaddleOCR o analisi dei dati personali.
const MAX_PAGES=6;
let pdfJsPromise=null;
async function ensurePdfJs(){
 if(window.pdfjsLib)return window.pdfjsLib;
 if(!pdfJsPromise)pdfJsPromise=new Promise((resolve,reject)=>{
  const script=document.createElement("script");script.src=new URL("./vendor/pdfjs/pdf.min.js?v=3.395",import.meta.url).href;script.async=true;
  script.onload=()=>window.pdfjsLib?resolve(window.pdfjsLib):reject(new Error("PDF.js non inizializzato."));
  script.onerror=()=>{pdfJsPromise=null;reject(new Error("Caricamento PDF.js non riuscito: "+script.src))};
  document.head.appendChild(script);
 });
 return pdfJsPromise;
}
const png=canvas=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Creazione immagine pagina non riuscita.")),"image/png"));
async function renderSource(file,status){
 const name=String(file?.name||"").toLowerCase();
 if(file?.type?.startsWith("image/")||/\.(png|jpe?g|webp|bmp|tiff?)$/.test(name)){
  const bm=await createImageBitmap(file),scale=Math.min(1,1800/Math.max(bm.width,bm.height)),c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(bm.width*scale));c.height=Math.max(1,Math.round(bm.height*scale));const x=c.getContext("2d",{alpha:false});
  if(!x)throw new Error("Canvas non disponibile.");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(bm,0,0,c.width,c.height);bm.close?.();
  const out=await png(c);c.width=1;c.height=1;if(!out?.size||out.size>4*1024*1024)throw new Error("Immagine pagina troppo grande per Gemini.");return[out];
 }
 if(file?.type==="application/pdf"||name.endsWith(".pdf")){
  await ensurePdfJs();
  pdfjsLib.GlobalWorkerOptions.workerSrc=new URL("./vendor/pdfjs/pdf.worker.min.js",import.meta.url).href;
  const task=pdfjsLib.getDocument({data:await file.arrayBuffer(),useWorkerFetch:false,isEvalSupported:false});let pdf;
  try{pdf=await task.promise;const count=Number(pdf.numPages)||0;if(!count)throw new Error("PDF senza pagine leggibili.");
   if(count>MAX_PAGES)throw new Error("Il PDF contiene "+count+" pagine. Il limite per questa lettura è "+MAX_PAGES+". Nessun dato è stato inviato.");
   const pages=[];
   for(let n=1;n<=count;n++){status.textContent="Preparazione pagina "+n+" di "+count+" per Gemini…";
    const p=await pdf.getPage(n),base=p.getViewport({scale:1}),v=p.getViewport({scale:Math.min(1.5,1800/Math.max(base.width,base.height))}),c=document.createElement("canvas");
    c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);const x=c.getContext("2d",{alpha:false});if(!x)throw new Error("Canvas PDF non disponibile.");
    x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);await p.render({canvasContext:x,viewport:v}).promise;const blob=await png(c);c.width=1;c.height=1;p.cleanup?.();
    if(!blob?.size||blob.size>4*1024*1024)throw new Error("Pagina "+n+" troppo grande per Gemini.");pages.push(blob);
   }return pages;
  }finally{try{await pdf?.cleanup?.()}catch{}try{await task.destroy?.()}catch{}}
 }
 throw new Error("Formato non supportato: usa PDF, JPG o PNG.");
}
export async function prepareGeminiVisualCopy(file,status){
 const pages=await renderSource(file,status);
 if(!pages.length||pages.length>MAX_PAGES)throw new Error("Numero di pagine non valido.");
 const total=pages.reduce((n,b)=>n+b.size,0);if(total>12*1024*1024)throw new Error("Documento troppo grande per Gemini (limite 12 MB).");
 return{pages,directGemini:true,pageCount:pages.length,rasterized:true,redactionVerified:false,metadataRemoved:false,ocrText:""};
}
