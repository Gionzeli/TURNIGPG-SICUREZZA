// Copia visiva rasterizzata con oscuramento automatico per Gemini. L'originale non lascia mai il dispositivo; l'oscuramento non garantisce anonimato completo.
const MAX_PAGES=6,PDF_WORKER="./vendor/pdfjs/pdf.worker.min.js";
const png=canvas=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Creazione PNG non riuscita.")),"image/png"));
async function renderSource(file,status){
 const name=String(file?.name||"").toLowerCase();
 if(file?.type?.startsWith("image/")||/\.(png|jpe?g|webp|bmp|tiff?)$/.test(name)){
  const bm=await createImageBitmap(file),scale=Math.min(1,2200/Math.max(bm.width,bm.height)),c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(bm.width*scale));c.height=Math.max(1,Math.round(bm.height*scale));const x=c.getContext("2d",{alpha:false});
  if(!x)throw new Error("Canvas non disponibile.");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(bm,0,0,c.width,c.height);bm.close?.();
  const out=await png(c);c.width=1;c.height=1;return[out];
 }
 if(file?.type==="application/pdf"||name.endsWith(".pdf")){
  if(!window.pdfjsLib)throw new Error("PDF.js non disponibile.");
  pdfjsLib.GlobalWorkerOptions.workerSrc=new URL(PDF_WORKER,document.baseURI).href;
  const task=pdfjsLib.getDocument({data:await file.arrayBuffer(),useWorkerFetch:false,isEvalSupported:false});let pdf;
  try{pdf=await task.promise;const count=Number(pdf.numPages)||0;if(!count)throw new Error("PDF senza pagine leggibili.");
   if(count>MAX_PAGES)throw new Error("PDF di "+count+" pagine: limite protetto di "+MAX_PAGES+" pagine. Nessuna importazione parziale eseguita.");
   const pages=[],total=count;
   for(let n=1;n<=total;n++){status.textContent="Preparazione copia protetta: pagina "+n+" di "+total+"…";
    const p=await pdf.getPage(n),base=p.getViewport({scale:1}),v=p.getViewport({scale:Math.min(2,2200/Math.max(base.width,base.height))}),c=document.createElement("canvas");
    c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);const x=c.getContext("2d",{alpha:false});if(!x)throw new Error("Canvas PDF non disponibile.");
    x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);await p.render({canvasContext:x,viewport:v}).promise;pages.push(await png(c));c.width=1;c.height=1;p.cleanup?.();
   }return pages;
  }finally{try{await pdf?.cleanup?.()}catch{}try{await task.destroy?.()}catch{}}
 }
 throw new Error("Per Gemini protetto sono supportati PDF, JPG e PNG. Invio bloccato per questo formato.");
}
export async function prepareGeminiVisualCopy(file,status){
 if(!window.LocalDocAI?.ensureReady||!window.LocalDocAI?.redactPageImage)throw new Error("Motore locale di oscuramento non disponibile.");
 await window.LocalDocAI.ensureReady();const rendered=await renderSource(file,status);
 if(!rendered.length||rendered.length>MAX_PAGES)throw new Error("Numero di pagine non valido.");
 const pages=[],safeTexts=[];for(let i=0;i<rendered.length;i++){status.textContent="Oscuramento e verifica privacy: pagina "+(i+1)+" di "+rendered.length+"…";
  const safe=await window.LocalDocAI.redactPageImage(rendered[i]);
  if(!safe?.blob||safe.verified!==true||safe.mimeType!=="image/png")throw new Error("Oscuramento non verificato a pagina "+(i+1)+": invio Gemini bloccato.");pages.push(safe.blob);safeTexts.push("PAGINA "+(i+1)+":\n"+String(safe.text||""));
 }
 return{pages,ocrText:safeTexts.join("\n\n"),pageCount:pages.length,rasterized:true,metadataRemoved:true,redactionVerified:true};
}
