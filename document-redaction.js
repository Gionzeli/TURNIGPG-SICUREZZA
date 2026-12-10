// Preparazione locale del file per Gemini. Nessun OCR locale, PaddleOCR o estrazione di dati personali.
const MAX_BYTES=12*1024*1024;
export async function prepareGeminiVisualCopy(file,status){
 if(!(file instanceof Blob)||!file.size)throw new Error("Documento vuoto o non valido.");
 const name=String(file.name||"").toLowerCase();
 let mime=String(file.type||"").toLowerCase();
 if(mime==="application/pdf"||name.endsWith(".pdf"))mime="application/pdf";
 else if(mime==="image/jpeg"||mime==="image/png"||mime==="image/webp"){}
 else if(/\.jpe?g$/.test(name))mime="image/jpeg";
 else if(/\.png$/.test(name))mime="image/png";
 else if(/\.webp$/.test(name))mime="image/webp";
 else throw new Error("Formato non supportato: usa PDF, JPG, PNG o WEBP.");
 if(file.size>MAX_BYTES)throw new Error("Documento troppo grande per Gemini (limite 12 MB).");
 status.textContent=mime==="application/pdf"?"PDF pronto: invio diretto a Gemini, senza conversione PDF.js…":"Immagine pronta per Gemini…";
 const payload=new Blob([file],{type:mime});
 return{pages:[payload],directGemini:true,pageCount:null,rasterized:false,redactionVerified:false,metadataRemoved:false,ocrText:"",mimeType:mime};
}
