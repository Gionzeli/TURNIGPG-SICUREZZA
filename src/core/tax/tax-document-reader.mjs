/* Lettura fiscale locale: PDF.js e OCR italiano lavorano sui byte già presenti nel dispositivo.
   Il file viene passato a PDF.js come ArrayBuffer/Blob, mai come URL o richiesta HTTP. */
const PDFJS_VERSION = "4.10.38";
const TESS_VERSION = "5.1.1";
const PDFJS_BASE = "https://cdn.jsdelivr.net/npm/pdfjs-dist@" + PDFJS_VERSION + "/build/";
const TESS_BASE = "https://cdn.jsdelivr.net/npm/tesseract.js@" + TESS_VERSION + "/dist/";
let pdfModulePromise;
async function loadPdfJs() {
  if (!pdfModulePromise) pdfModulePromise = import(PDFJS_BASE + "pdf.min.mjs").then(pdf => {
    pdf.GlobalWorkerOptions.workerSrc = PDFJS_BASE + "pdf.worker.min.mjs";
    return pdf;
  });
  return pdfModulePromise;
}
const FIELD_RULES = [
  ["tax_code","Codice fiscale",/\bCODICE\s+FISCALE\b[^\n]{0,40}?\b([A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]|\d{11})\b/i,["cu","payroll","pension","self_employment","property","financial","expense","payment","foreign","other"]],
  ["tax_year","Anno d’imposta",/\b(?:ANNO|PERIODO)\s+(?:D['’]IMPOSTA|DI\s+IMPOSTA)\b[^\d]{0,20}(20\d{2})/i,["cu","payroll","pension","self_employment","property","financial","expense","payment","foreign","other"]],
  ["gross_income","Reddito complessivo",/\bREDDITO\s+COMPLESSIVO\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["cu","other"]],
  ["employment_income","Redditi da lavoro dipendente",/\b(?:REDDITI?\s+(?:DI|DA)\s+LAVORO\s+DIPENDENTE|LAVORO\s+DIPENDENTE)\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["cu","other"]],
  ["taxable_income","Reddito imponibile",/\b(?:REDDITO\s+)?IMPONIBILE(?:\s+FISCALE)?\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["payroll","pension","cu","other"]],
  ["social_security_base","Imponibile previdenziale",/\bIMPONIBILE\s+PREVIDENZIALE\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["payroll","pension","other"]],
  ["withholding","Ritenute IRPEF",/\b(?:RITENUTE?\s+IRPEF|IRPEF\s+TRATTENUTA)\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["cu","payroll","pension","self_employment","other"]],
  ["gross_tax","Imposta lorda",/\bIMPOSTA\s+LORDA\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["cu","other"]],
  ["net_tax","Imposta netta",/\bIMPOSTA\s+NETTA\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["cu","other"]],
  ["regional_tax","Addizionale regionale",/\bADDIZIONALE\s+REGIONALE\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["cu","payroll","pension","other"]],
  ["municipal_tax","Addizionale comunale",/\bADDIZIONALE\s+COMUNALE\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["cu","payroll","pension","other"]],
  ["payment_amount","Importo versato",/\b(?:TOTALE\s+DA\s+VERSARE|TOTALE\s+VERSAMENTO|IMPORTO\s+A\s+DEBITO)\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["payment","other"]],
  ["foreign_income","Reddito prodotto all’estero",/\b(?:REDDITO\s+(?:PRODOTTO\s+)?ALL['’]ESTERO|REDDITI?\s+ESTERI)\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["foreign","other"]],
  ["foreign_tax","Imposte pagate all’estero",/\b(?:IMPOSTE?\s+PAGATE\s+ALL['’]ESTERO|IMPOSTA\s+ESTERA)\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["foreign","other"]],
  ["gross_fees","Compensi / ricavi",/\b(?:TOTALE\s+COMPENSI|TOTALE\s+RICAVI)\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["self_employment","other"]],
  ["rent_income","Canone / reddito da locazione",/\b(?:CANONE\s+DI\s+LOCAZIONE|REDDITO\s+DA\s+LOCAZIONE)\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["property","other"]],
  ["interest_income","Interessi / proventi finanziari",/\b(?:INTERESSI\s+ATTIVI|PROVENTI\s+FINANZIARI|DIVIDENDI)\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["financial","other"]],
  ["expense_total","Totale spese / oneri",/\b(?:TOTALE\s+SPESE|TOTALE\s+ONERI\s+DEDUCIBILI|TOTALE\s+ONERI\s+DETRAIBILI)\b[^\d€]{0,30}(?:€\s*)?([\d. ]+,\d{2})/i,["expense","self_employment","other"]]
];
const cleanLine = value => String(value || "").replace(/\u00a0/g," ").replace(/[\t ]+/g," ").trim();
export function buildPdfTextLines(items = []) {
  const positioned = (items || []).filter(item => String(item?.str || "").trim()).map((item,index) => ({
    text:String(item.str || "").trim(), x:Number(item.transform?.[4]), y:Number(item.transform?.[5]), index
  }));
  if (!positioned.length) return "";
  if (!positioned.every(item => Number.isFinite(item.x) && Number.isFinite(item.y))) {
    return cleanLine(positioned.map(item => item.text).join(" "));
  }
  // Prima si ordina esclusivamente per coordinata verticale: il vecchio
  // comparatore mescolava l'asse X e Y e non rispettava la transitività di sort,
  // accorpando talvolta importi appartenenti a righe fiscali diverse.
  positioned.sort((a,b) => b.y-a.y || a.x-b.x || a.index-b.index);
  const rows=[];
  for(const item of positioned){
    let row=null;
    let bestDistance=Infinity;
    for(const candidate of rows){
      const distance=Math.abs(candidate.y-item.y);
      if(distance<=2.5 && distance<bestDistance){row=candidate;bestDistance=distance;}
    }
    if(!row){row={y:item.y,items:[]};rows.push(row);}
    row.items.push(item);
    row.y=row.items.reduce((sum,current)=>sum+current.y,0)/row.items.length;
  }
  return rows.sort((a,b)=>b.y-a.y).map(row=>row.items.sort((a,b)=>a.x-b.x || a.index-b.index).map(item=>item.text).join(" ")).map(cleanLine).filter(Boolean).join("\n");
}
const CF_ODD = {0:1,1:0,2:5,3:7,4:9,5:13,6:15,7:17,8:19,9:21,A:1,B:0,C:5,D:7,E:9,F:13,G:15,H:17,I:19,J:21,K:2,L:4,M:18,N:20,O:11,P:3,Q:6,R:8,S:12,T:14,U:16,V:10,W:22,X:25,Y:24,Z:23};
const CF_EVEN = Object.fromEntries("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((char,index)=>[char,index]).concat("0123456789".split("").map(char=>[char,Number(char)])));
function isValidItalianTaxCode(value) {
  const candidate = String(value || "").toUpperCase();
  if (/^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/.test(candidate)) {
    const sum = [...candidate.slice(0,15)].reduce((total,char,index)=>total+(index%2===0?CF_ODD[char]:CF_EVEN[char]),0);
    return candidate[15] === String.fromCharCode(65+(sum%26));
  }
  if (/^\d{11}$/.test(candidate)) {
    const digits = [...candidate].map(Number);
    const sum = digits.slice(0,10).reduce((total,digit,index)=>{
      if(index%2===0) return total+digit;
      const doubled=digit*2;
      return total+Math.floor(doubled/10)+(doubled%10);
    },0);
    return digits[10] === (10-(sum%10))%10;
  }
  return false;
}
export function parseTaxDocumentText(value, { page = 1, confidence = 100, documentType = "", method = "OCR locale" } = {}) {
  const text = String(value || "").slice(0,200000);
  const fields = [];
  const seen = new Set();
  // Alcuni PDF consegnano una pagina come un unico frammento di testo,
  // senza ritorni a capo. Separiamo le etichette fiscali note prima del parsing,
  // così l'evidenza di ogni campo non diventa l'intera pagina e un importo non
  // viene associato all'etichetta precedente per semplice vicinanza testuale.
  const labelBoundary = /(?=\b(?:CODICE\s+FISCALE|ANNO\s+D['’]IMPOSTA|PERIODO\s+(?:D['’]IMPOSTA|DI\s+IMPOSTA)|REDDITO\s+COMPLESSIVO|REDDITI?\s+(?:DI|DA)\s+LAVORO\s+DIPENDENTE|REDDITO\s+IMPONIBILE|(?<!REDDITO\s)IMPONIBILE(?:\s+FISCALE|\s+PREVIDENZIALE)?|RITENUTE?\s+IRPEF|IRPEF\s+TRATTENUTA|IMPOSTA\s+(?:LORDA|NETTA)|ADDIZIONALE\s+(?:REGIONALE|COMUNALE)|TOTALE\s+(?:DA\s+VERSARE|VERSAMENTO|COMPENSI|RICAVI|SPESE|ONERI)|IMPORTO\s+A\s+DEBITO|REDDITO\s+(?:PRODOTTO\s+)?ALL['’]ESTERO|REDDITI?\s+ESTERI|IMPOSTE?\s+PAGATE\s+ALL['’]ESTERO|IMPOSTA\s+ESTERA|CANONE\s+DI\s+LOCAZIONE|REDDITO\s+DA\s+LOCAZIONE|INTERESSI\s+ATTIVI|PROVENTI\s+FINANZIARI|DIVIDENDI)\b)/gi;
  const lines = text.replace(labelBoundary,"\n").split(/\r?\n/).map(cleanLine).filter(Boolean);
  lines.forEach((line,index) => {
    for (const [type,label,pattern,allowedTypes] of FIELD_RULES) {
      if (documentType && !allowedTypes.includes(documentType)) continue;
      const match = pattern.exec(line);
      if (!match) continue;
      if (type === "tax_code" && !isValidItalianTaxCode(match[1])) continue;
      const key = type + ":" + page + ":" + index;
      if (seen.has(key)) continue;
      seen.add(key);
      fields.push({
        id: key, type, label, value: String(match[1] || "").trim(), method: String(method || "lettura locale"),
        evidence: String(match[0] || line).slice(0,500), page,
        confidence: Math.max(0,Math.min(100,Math.round(Number(confidence) || 0))),
        status:"pending", confirmedValue:null
      });
    }
  });
  return fields;
}
function report(status, message) { if (status) status.textContent = message; }
async function makeOcrWorker(status) {
  const { createWorker } = await import(TESS_BASE + "tesseract.esm.min.js");
  return createWorker("ita",1,{
    workerPath:TESS_BASE+"worker.min.js",
    corePath:"https://cdn.jsdelivr.net/npm/tesseract.js-core@"+TESS_VERSION+"/tesseract-core.wasm.js",
    langPath:"https://tessdata.projectnaptha.com/4.0.0",
    logger:message=>{
      if (message?.status==="recognizing text") report(status,"OCR italiano sul dispositivo: "+Math.round((message.progress||0)*100)+"%");
      else if (message?.status==="loading language traineddata") report(status,"Preparazione del riconoscimento italiano…");
    }
  });
}
async function recognizeCanvas(worker, canvas) {
  const result = await worker.recognize(canvas);
  return { text:result.data?.text || "", confidence:Number(result.data?.confidence)||0 };
}
async function readPdf(file,status,limits={},adapters={}) {
  const pdfjs = await (adapters.loadPdfJs || loadPdfJs)();
  const bytes = await file.arrayBuffer();
  const loading = pdfjs.getDocument({data:bytes, isEvalSupported:false, useSystemFonts:true});
  const pdf = await loading.promise;
  const maxPages = Math.max(1,Math.min(40,Number(limits.maxPages)||40));
  const pageCount = pdf.numPages;
  const selectedCount = Math.min(pageCount,maxPages);
  const pages = [];
  let worker = null;
  let ocrPages = 0;
  const createWorker = adapters.makeOcrWorker || makeOcrWorker;
  try {
    for (let number=1;number<=selectedCount;number++) {
      report(status,"Lettura locale PDF: pagina "+number+" di "+selectedCount+"…");
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const pageText = buildPdfTextLines(content.items||[]);
      if (pageText.replace(/\s/g,"").length>=24) {
        pages.push({page:number,text:pageText,confidence:100,method:"testo PDF"});
        continue;
      }
      if (!worker) worker = await createWorker(status);
      const viewport = page.getViewport({scale:Math.min(2,1800/Math.max(page.view[2]-page.view[0],page.view[3]-page.view[1]))});
      const canvas = (adapters.createCanvas || (()=>document.createElement("canvas")))();
      canvas.width=Math.ceil(viewport.width); canvas.height=Math.ceil(viewport.height);
      const context=canvas.getContext("2d",{willReadFrequently:true});
      await page.render({canvasContext:context,viewport}).promise;
      const recognized=await recognizeCanvas(worker,canvas);
      pages.push({page:number,text:recognized.text,confidence:recognized.confidence,method:"OCR locale"});
      ocrPages++;
      canvas.width=canvas.height=1;
    }
  } finally {
    if(worker) await worker.terminate();
    await pdf.destroy();
  }
  return {pages,pageCount,selectedCount,ocrPages,method:ocrPages?"testo PDF + OCR locale":"testo PDF"};
}
export async function readTaxDocument(file,status,options={}) {
  if (!(file instanceof Blob) || !file.size) throw new Error("Documento vuoto o non valido.");
  const name=String(file.name||"").toLowerCase();
  const mime=file.type||"";
  let result;
  const adapters=options.adapters||{};
  if (mime==="application/pdf" || name.endsWith(".pdf")) result=await readPdf(file,status,options,adapters);
  else if (/^(image\/(jpeg|png|webp))$/.test(mime) || /\.(jpe?g|png|webp)$/.test(name)) {
    const worker=await (adapters.makeOcrWorker||makeOcrWorker)(status);
    try {
      const recognized=await worker.recognize(file);
      result={pages:[{page:1,text:recognized.data?.text||"",confidence:Number(recognized.data?.confidence)||0,method:"OCR locale"}],pageCount:1,selectedCount:1,ocrPages:1,method:"OCR locale"};
    } finally { await worker.terminate(); }
  } else throw new Error("Formato non supportato per la lettura locale.");
  const documentType=String(options.documentType||"");
  const fields=result.pages.flatMap(page=>parseTaxDocumentText(page.text,{page:page.page,confidence:page.confidence,documentType,method:page.method}));
  const fullText=result.pages.map(page=>"Pagina "+page.page+"\n"+page.text).join("\n\n").slice(0,200000);
  const warnings=[];
  if(result.selectedCount<result.pageCount) warnings.push("Sono state lette le prime "+result.selectedCount+" pagine su "+result.pageCount+" per contenere l'uso della memoria. Le pagine restanti non sono state analizzate.");
  if(!fullText.trim()) warnings.push("Non è stato riconosciuto testo leggibile. Potrebbe essere necessario consultare l'originale o inserire i dati manualmente.");
  if(!fields.length) warnings.push("Nessun campo fiscale standard riconosciuto per il tipo di documento selezionato. Il testo resta consultabile, ma non sono stati dedotti importi.");
  report(status,"Lettura terminata sul dispositivo. Controlla ogni proposta prima di confermarla.");
  return {schemaVersion:1,documentType,method:result.method,pageCount:result.pageCount,readPages:result.selectedCount,ocrPages:result.ocrPages,text:fullText,fields,warnings,readAt:new Date().toISOString()};
}
export const __test={parseTaxDocumentText,buildPdfTextLines,FIELD_RULES};
