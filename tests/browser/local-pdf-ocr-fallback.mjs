function makeCanvas(){
 const canvas=document.createElement("canvas");
 canvas.width=900;canvas.height=180;
 const context=canvas.getContext("2d");
 context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);
 context.fillStyle="#000";context.font="bold 64px Arial";context.fillText("LOCAL OCR OK",18,115);
 return canvas;
}
async function run(){
 await import("../../local-reader.js");
 if(typeof window.LocalDocAI?.ocrDocumentImages!=="function")throw new Error("Pipeline OCR per pagina non esposta.");
 const images=[makeCanvas(),makeCanvas()];
 const result=await window.LocalDocAI.ocrDocumentImages(images,()=>{},{withGeometry:false,pageNumbers:[3,5]});
 const text=String(result?.text||"").toUpperCase().replace(/[^A-Z]/g,"");
 if(!text.includes("LOCALOCROK"))throw new Error("Tesseract non ha recuperato il testo dopo il guasto Paddle: "+result?.text);
 if(!result.warnings.some(item=>item.includes("Pagina 3")&&item.includes("Tesseract")))throw new Error("Manca l'avviso di fallback per la pagina 3.");
 if(!result.warnings.some(item=>item.includes("Pagina 5")&&item.includes("Tesseract")))throw new Error("Manca l'avviso di fallback per la pagina 5.");
 const indexResponse=await fetch("/index.html",{cache:"no-store"});
 if(!indexResponse.ok)throw new Error("Impossibile verificare il flusso PDF integrato.");
 const source=await indexResponse.text();
 if(!source.includes('getViewport({scale:1.5})')||source.includes('getViewport({scale:3})'))throw new Error("Scala raster PDF non coerente: deve essere 1,5.");
 if(!source.includes('Pagina "+i+": elaborazione non riuscita'))throw new Error("Manca la gestione isolata degli errori per pagina PDF.");
 if(source.includes('WORK.includes(x?.type)&&x?.type!=="turno_riposo"'))throw new Error("Il riposo lavorato non deve essere esentato dai campi data/orari/postazione.");
 document.querySelector("#result").dataset.result="pass";
 document.querySelector("#result").textContent="PASS — fallback PaddleOCR→Tesseract su ogni pagina, avvisi per pagina e scala PDF 1,5.";
}
run().catch(error=>{
 const output=document.querySelector("#result");
 output.dataset.result="fail";output.textContent=error?.stack||String(error);
});