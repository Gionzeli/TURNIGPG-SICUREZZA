import { DOCUMENT_LEARNING_ARCHIVE } from "./document-learning-archive.js?v=3.383";
import { createLocalLearning } from "./local-learning.js";
import { createLocalDocumentPipeline } from "./local-document-pipeline.js";
import { ZUCCHETTI_PAYROLL_LAYOUTS, G4_PAYROLL_LAYOUT, SHIFT_SHEET_LAYOUT } from "./local-document-layouts.js";

const ocrLearning = createLocalLearning();
const OCR_REFERENCE_ARCHIVE = DOCUMENT_LEARNING_ARCHIVE;
let ocrLearningAvailable = true;
try { await ocrLearning.ready; } catch { ocrLearningAvailable = false; }
// I runtime AI vengono inizializzati al primo documento, non durante l'avvio
// dell'app. Il caricamento del solo motore PaddleOCR avviene al primo documento.
let localAIReadyPromise = null;
async function ensureLocalAIReady() {
 if (window.LocalAIAssets?.ready) return window.LocalAIAssets;
 if (!localAIReadyPromise) {
  localAIReadyPromise = import("./local-ai-bootstrap.js?v=3.383").then(() => {
   if (!window.LocalAIAssets?.ready) throw new Error(window.LocalAIAssets?.reason || "Pacchetto AI locale non pronto.");
   return window.LocalAIAssets;
  }).catch(error => { localAIReadyPromise = null; throw error; });
 }
 return localAIReadyPromise;
}
// Lettore locale: PDF.js e PaddleOCR operano sul dispositivo. Nessun upload dei documenti.
let _ocrModule=null;
function rowsFromWords(words,withGeometry=false){
 const clean=(words||[]).filter(w=>String(w.text||"").trim()&&w.bbox),hs=clean.map(w=>Math.max(1,w.bbox.y1-w.bbox.y0)).sort((a,b)=>a-b),tol=Math.max(2.5,(hs[Math.floor(hs.length/2)]||14)*.34),rows=[];
 clean.sort((a,b)=>((a.bbox.y0+a.bbox.y1)/2)-((b.bbox.y0+b.bbox.y1)/2)||a.bbox.x0-b.bbox.x0);
 // Raggruppa rispetto alla coordinata della prima parola, non alla media:
 // la media mobile poteva trascinare parole di righe vicine nello stesso turno.
 for(const w of clean){const y=(w.bbox.y0+w.bbox.y1)/2;let r=rows.find(x=>Math.abs(x.anchor-y)<=tol);if(!r){r={anchor:y,y,words:[]};rows.push(r)}r.words.push(w)}
 return rows.sort((a,b)=>a.y-b.y).map((r,i)=>"RIGA "+(i+1)+": "+r.words.sort((a,b)=>a.bbox.x0-b.bbox.x0).map(w=>(withGeometry?"@"+Math.round(w.bbox.x0)+":":"")+String(w.text).trim()).join(" | ")).join("\n");
}
async function ocrImages(images,onProgress,options={}){ return ocrPayslipImages(images,onProgress,options); }

let _paddleCtor=null,_paddleInstance=null;
async function loadPaddleOCR(onProgress){
 // PaddleOCR è l'unico motore OCR, eseguito interamente sul dispositivo.
 // Il bundle e i modelli restano same-origin e senza risoluzione remota.
 await ensureLocalAIReady();
 if(!window.LocalPaddleOCR) await import("./vendor/paddle/paddleocr.bundle.js");
 if(!_paddleCtor){
  _paddleCtor=Promise.resolve(window.LocalPaddleOCR||null).then(m=>{
   if(!m||typeof m.createOffline!=="function")throw new Error("Motore OCR locale non disponibile.");
   return m;
  }).catch(e=>{_paddleCtor=null;throw e});
 }
 const PaddleOCR=await _paddleCtor;
 if(!_paddleInstance){
  onProgress?.({phase:"paddle",detail:"Preparazione del riconoscimento del testo…"});
  _paddleInstance=PaddleOCR.createOffline({lang:"it",ocrVersion:"PP-OCRv6",backend:"wasm"})
   .catch(e=>{_paddleInstance=null;throw e});
 }
 return await _paddleInstance;
}
function rowsFromPaddle(items,withGeometry=false){
 const clean=(items||[]).filter(x=>String(x?.text||"").trim()).map((x,i)=>{
  const pts=(Array.isArray(x.poly)?x.poly:[]).map(p=>Array.isArray(p)?{x:Number(p[0]),y:Number(p[1])}:{x:Number(p?.x),y:Number(p?.y)}).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
  const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
  const x0=xs.length?Math.min(...xs):i,x1=xs.length?Math.max(...xs):i+String(x.text).length;
  const y0=ys.length?Math.min(...ys):i,y1=ys.length?Math.max(...ys):i+14;
  return{text:String(x.text).trim(),x0,x1,y0,y1,y:(y0+y1)/2,h:Math.max(3,y1-y0),hasGeometry:pts.length>=2};
 });
 if(!clean.length)return "";
 const hs=clean.map(x=>x.h).sort((a,b)=>a-b),medH=hs[Math.floor(hs.length/2)]||14,tol=Math.max(2,medH*.42),rows=[];
 clean.sort((a,b)=>a.y-b.y||a.x0-b.x0);
 // Ricostruzione stabile delle righe: ogni parola viene confrontata con
 // l'ancora e il riquadro ORIGINALE della riga, mai con il riquadro allargato
 // dalle parole già aggiunte. In questo modo una sequenza di box parzialmente
 // sovrapposti non trascina più righe contigue dentro un'unica riga.
 for(const item of clean){
  let best=null,bestDistance=Infinity;
  for(const candidate of rows){
   const overlap=Math.max(0,Math.min(candidate.anchorY1,item.y1)-Math.max(candidate.anchorY0,item.y0));
   const minHeight=Math.min(candidate.anchorY1-candidate.anchorY0,item.h);
   const distance=Math.abs(candidate.anchor-item.y);
   if(distance<=tol||(minHeight>0&&overlap>=minHeight*.5)){
    if(distance<bestDistance){best=candidate;bestDistance=distance}
   }
  }
  let row=best;
  if(!row){row={anchor:item.y,anchorY0:item.y0,anchorY1:item.y1,y0:item.y0,y1:item.y1,items:[]};rows.push(row)}
  row.items.push(item);row.y0=Math.min(row.y0,item.y0);row.y1=Math.max(row.y1,item.y1);
 }
 rows.sort((a,b)=>a.anchor-b.anchor);
 const labelRules=[
  {re:/\b(?:paga\s*base|minimo\s*tabellare|minimo\s*contrattuale|retribuzione\s*base|retribuzione\s*tabellare|stipendio\s*base|minimo\s*ccnl)\b/i,name:"Paga base"},
  {re:/\bscatti(?:\s+(?:(?:di\s+)?anz(?:ianita)?))?\b/i,name:"Scatti"}
 ];
 const otherLabelRe=/\b(?:paga\s*base|minimo\s*tabellare|minimo\s*contrattuale|retribuzione\s*base|retribuzione\s*tabellare|stipendio\s*base|minimo\s*ccnl|scatti|superminimo|elemento\s+distinto|indennita|ore\s+mensili|ore\s+contrattuali|straordinario|notturno|piantonamento|domenicale|buono\s+pasto|aliquota|trattenute)\b/i;
 const amountRe=/^\s*[€]?\s*[-+]?(?:[0-9OIl]{1,3}(?:[.\s][0-9OIl]{3})+|[0-9OIl]+)[,.][0-9OIl]{2,5}\s*[€]?\s*$/;
 const hints=[];
 for(const row of rows){
  const it=row.items.sort((a,b)=>a.x0-b.x0);
  const labelPositions=[];
  for(let j=0;j<it.length;j++)for(const rule of labelRules){
   if(rule.re.test(it[j].text))labelPositions.push({index:j,name:rule.name});
   else if(j+1<it.length&&rule.re.test(it[j].text+" "+it[j+1].text))labelPositions.push({index:j+1,name:rule.name});
  }
  const firstAmountIndex=it.findIndex(x=>amountRe.test(x.text));
  const labelsBefore=firstAmountIndex<0?[]:labelPositions.filter(x=>x.index<firstAmountIndex);
  const labelTypesBefore=new Set(labelsBefore.map(x=>x.name));
  // Se entrambe le etichette precedono la prima cifra, la riga non consente
  // un abbinamento sicuro: non associare nessuno dei due importi per posizione.
  if(labelTypesBefore.size>1)continue;
  for(const rule of labelRules)for(let i=0;i<it.length;i++){
   let labelEnd=i,labelText=it[i].text,labelX1=it[i].x1;
   if(!rule.re.test(labelText)&&i+1<it.length&&rule.re.test(labelText+" "+it[i+1].text)){
    labelEnd=i+1;labelText+=" "+it[i+1].text;labelX1=it[i+1].x1;
   }
   if(!rule.re.test(labelText))continue;
   const inline=labelText.match(rule.re);
   if(inline){
    const tail=labelText.slice(inline.index+inline[0].length);
    const stop=otherLabelRe.exec(tail);
    const part=stop?tail.slice(0,stop.index):tail;
    const m=part.match(/[-+]?(?:[0-9OIl]{1,3}(?:[.\s][0-9OIl]{3})+|[0-9OIl]+)[,.][0-9OIl]{2,5}/);
    if(m){hints.push(rule.name+": "+m[0]);continue}
   }
   const nextLabel=it.slice(labelEnd+1).find(x=>otherLabelRe.test(x.text));
   const boundary=nextLabel?nextLabel.x0:Infinity;
   const sameRow=it.slice(labelEnd+1).filter(x=>x.x0>=labelX1-2&&x.x0<boundary&&amountRe.test(x.text));
   if(sameRow.length===1){hints.push(rule.name+": "+sameRow[0].text.trim().replace(/€|\s/g,""));continue;}
   if(sameRow.length>1)continue;
   // Importo nella riga sottostante della stessa tabella: ricerca limitata
   // alla stessa fascia orizzontale e alle righe immediatamente vicine.
   const maxGap=Math.max(18,(hs[Math.floor(hs.length/2)]||14)*3.2);
   for(let ri=rows.indexOf(row)+1;ri<rows.length;ri++){
    const rr=rows[ri];if(rr.anchor-row.anchor>maxGap)break;
    const cells=rr.items.slice().sort((a,b)=>a.x0-b.x0);
    if(cells.some(x=>otherLabelRe.test(x.text)))break;
    // Nei cedolini l'etichetta è spesso nella colonna sinistra e l'importo
    // nella colonna destra: non limitare l'associazione alla larghezza della label.
    // Accetta la riga successiva solo se contiene un unico importo e nessun'altra voce.
    const nums=cells.filter(x=>amountRe.test(x.text));
    if(nums.length===1){hints.push(rule.name+": "+nums[0].text.trim().replace(/€|\s/g,""));break;}
    if(nums.length>1)break;
   }
  }
 } // Se Paga base e Scatti sono sulla stessa riga come intestazioni di due
 // colonne, abbina la prima riga numerica sottostante solo se contiene
 // esattamente due importi e nessun altro testo.
 const medianHeight=hs[Math.floor(hs.length/2)]||14;
 for(const row of rows){
  const labels=[],cells=row.items.slice().sort((a,b)=>a.x0-b.x0);
  for(let i=0;i<cells.length;i++)for(const rule of labelRules){
   let txt=cells[i].text,x0=cells[i].x0;
   if(!rule.re.test(txt)&&i+1<cells.length&&rule.re.test(txt+" "+cells[i+1].text)){txt+=" "+cells[i+1].text;x0=Math.min(x0,cells[i+1].x0)}
   if(rule.re.test(txt)&&!labels.some(x=>x.name===rule.name))labels.push({name:rule.name,x0});
  }
  if(labels.length!==2||new Set(labels.map(x=>x.name)).size!==2)continue;
  labels.sort((a,b)=>a.x0-b.x0);
  const rowIndex=rows.indexOf(row),maxGap=Math.max(45,medianHeight*7);
  for(let ri=rowIndex+1;ri<rows.length;ri++){
   const candidate=rows[ri];if(candidate.anchor-row.anchor>maxGap)break;
   const nextCells=candidate.items.slice().sort((a,b)=>a.x0-b.x0);
   if(nextCells.some(x=>otherLabelRe.test(x.text)))break;
   const amounts=nextCells.filter(x=>amountRe.test(x.text));
   if(!amounts.length)continue;
   if(amounts.length!==2||nextCells.some(x=>!amountRe.test(x.text)))break;
   labels.forEach((label,index)=>hints.push(label.name+": "+amounts[index].text.trim().replace(/€|\s/g,"")));
   break;
  }
 }
 const lines=[];
 // Le associazioni basate sulle coordinate vengono prima del testo lineare:
 // il parser può così preferirle senza indebolire i controlli sulle etichette.
 for(const h of new Set(hints))lines.push("ASSOCIAZIONE OCR POSIZIONALE: "+h);
 rows.forEach((r,i)=>lines.push("RIGA "+(i+1)+": "+r.items.map(x=>(withGeometry&&x.hasGeometry?"@"+Math.round(x.x0)+":":"")+x.text).join(" | ")));
 return lines.join("\n");
}
async function ocrPayslipImages(images,onProgress,options={}){
 if(!images?.length)return "";
 // PaddleOCR è il motore unico; i risultati includono le coordinate delle parole.
 const ocr=await loadPaddleOCR(onProgress),pages=[];
 for(let i=0;i<images.length;i++){
  onProgress?.({phase:"paddle-page",page:i+1,total:images.length});
  const results=await ocr.predict(images[i]),result=results?.[0],text=rowsFromPaddle(result?.items,options?.withGeometry===true);
  if(text)pages.push("PAGINA "+(i+1)+":\n"+text);
 }
 if(!pages.length)throw new Error("Il riconoscimento del testo non ha restituito risultati.");
 return pages.join("\n\n").slice(0,60000);
}

async function ocrDocumentImages(images,onProgress,options={}){
 if(!images?.length)return{text:"",warnings:[]};
 const pages=[],warnings=[];
 let paddle;
 try{paddle=await loadPaddleOCR(onProgress)}
 catch(error){return{text:"",warnings:["OCR locale non disponibile: "+String(error?.message||error).replace(/[<>]/g,"").slice(0,160)]}}
 for(let i=0;i<images.length;i++){
  const rawPageIndex=Number(options.pageNumbers?.[i]);
  const pageNumber=Number.isInteger(rawPageIndex)&&rawPageIndex>=0?rawPageIndex+1:i+1;
  try{
   onProgress?.({phase:"paddle-page",page:pageNumber,total:images.length});
   const result=(await paddle.predict(images[i]))?.[0];
   const pageText=rowsFromPaddle(result?.items,options.withGeometry===true);
   if(pageText.trim())pages.push("PAGINA "+pageNumber+":\n"+pageText);
   else warnings.push("Pagina "+pageNumber+": Il riconoscimento non ha trovato testo sufficiente.");
  }catch(error){warnings.push("Pagina "+pageNumber+": lettura OCR non riuscita ("+String(error?.message||error).replace(/[<>]/g,"").slice(0,150)+").")}
 }
 return{text:pages.join("\n\n").slice(0,60000),warnings};
}

const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();
function italianNumber(s){let t=String(s||"").replace(/[Oo]/g,"0").replace(/[Il]/g,"1").replace(/\s+/g,"").replace(/[^0-9,.-]/g,"");if(t.includes(","))t=t.replace(/\./g,"").replace(",",".");else if((t.match(/\./g)||[]).length>1)t=t.replace(/\./g,"");if(/^\d{1,3}\.\d{3}$/.test(t))t=t.replace(".","");const n=Number(t);return Number.isFinite(n)?n:null}
function labeledValue(lines,aliases,requireCents=false,detail=null,allowZero=false){
 const keys=aliases.map(norm).sort((a,b)=>b.length-a.length);
 // Paga base e Scatti devono avere i centesimi: non accettare cifre isolate o "1,2".
 const number=requireCents
  ? /[-+]?(?:[0-9OIl]{1,3}(?:(?:\s*\.\s*|\s+)[0-9OIl]{3})+|[0-9OIl]+)(?:\s*,\s*[0-9OIl]{2,5}|\s*\.\s*[0-9OIl]{2})(?![0-9OIl])/
  : /[-+]?(?:[0-9OIl]{1,3}(?:(?:\s*\.\s*|\s+)[0-9OIl]{3})+|[0-9OIl]+)(?:\s*,\s*[0-9OIl]{2,5}|\s*\.\s*[0-9OIl]{2})?/;
 const stop=/\b(?:data assunzione|assunzione|matricola|codice fiscale|periodo paga|paga base|minimo tabellare|minimo contrattuale|retribuzione base|retribuzione tabellare|stipendio base|minimo ccnl|scatti|superminimo|elemento distinto|indennita fissa|ore mensili|orario mensile|ore contrattuali|ore turno|durata turno|maggiorazione straordinario|straordinario|indennita notturna|piantonamento|maggiorazione domenicale|riposo non goduto|buono pasto|aliquota inps|aliquota irpef|sindacato|cessione del quinto|altre trattenute|ferie maturate|ferie godute|ferie residue|residuo ferie|permessi maturati|permessi goduti|permessi usufruiti|permessi utilizzati|permessi residui|residuo permessi)\b/i;
 const rows=lines.map(x=>norm(String(x||"").replace(/^\s*(?:PAGINA|PAG\.)\s*\d+\s*:?\s*/i,"").replace(/^\s*RIGA\s*\d+\s*:?\s*/i,"").replace(/\u00a0/g," ").replace(/\s*\|\s*/g," ")));
 const valueOf=s=>{const m=String(s||"").match(number);if(!m)return null;const n=italianNumber(m[0]);return n!==null&&(allowZero?n>=0:n>0)?n:null};
 for(const alias of keys){
  const safeAlias=alias.replace(/[.*+?^${}()|[\]]/g,"\\$&");const label=new RegExp("(^|[^a-z])"+safeAlias.split(/\s+/).join("\\s+")+"(?=$|[^a-z])","i");
  for(let i=0;i<rows.length;i++){
   const hit=label.exec(rows[i]);if(!hit)continue;
   // Quando più etichette precedono tutti gli importi nella stessa riga,
   // il testo lineare non permette di sapere quale cifra appartenga a quale voce.
   // In tal caso si accettano soltanto eventuali associazioni posizionali certe.
   const pLabel=rows[i].search(/\bpaga\s*base\b/i),sLabel=rows[i].search(/\bscatti\b/i),firstAmount=rows[i].search(number);
   if(pLabel>=0&&sLabel>=0&&firstAmount>=0&&Math.max(pLabel,sLabel)<firstAmount)continue;
   let tail=rows[i].slice(hit.index+hit[0].length).replace(/^[\s|:;=€]+/,"");
   const sameRowBoundary=stop.exec(tail);
   if(sameRowBoundary)tail=tail.slice(0,sameRowBoundary.index);
   // Accetta solo un importo immediatamente dopo l'etichetta:
   // se OCR ha inserito parole (Giorni, Residuo AP, INPS, ecc.)
   // il numero successivo può appartenere a un'altra colonna/voce.
   const immediate=/^[-+]?(?:[0-9OIl]{1,3}(?:(?:\s*\.\s*|\s+)[0-9OIl]{3})+|[0-9OIl]+)(?:\s*,\s*[0-9OIl]{2,5}|\s*\.\s*[0-9OIl]{2})(?![0-9OIl])/.test(tail);
   let value=immediate?valueOf(tail):null;
   // La UI esprime questo campo in giorni: oltre 100 giorni goduti è un’associazione OCR non credibile.
   // Non tentare di recuperare una cifra successiva dalla stessa riga, che potrebbe essere un altro campo.
   if(value!==null&&/^ferie godute$/.test(alias)&&value>100)continue;
   if(value!==null){if(detail)Object.assign(detail,{matchedAlias:alias,source:lines[i],value});return value;}
   if(sameRowBoundary)continue;
   // Accetta la riga immediatamente successiva solo se contiene esclusivamente
   // un importo: evita di confondere Paga base con Scatti o altre voci.
   const next=rows[i+1]||"";
   if(next&&!/[a-z]/i.test(next)){
    const nextValue=valueOf(next);
    if(nextValue!==null){if(detail)Object.assign(detail,{matchedAlias:alias,source:lines[i]+" / "+next,value:nextValue});return nextValue;}
   }
   // Non cercare importi più lontani: potrebbero appartenere a un'altra voce.
  }
 }
 return null;
}
function parseContractProfile(text){
 const raw=String(text||""),n=norm(raw),profile={};
 // Il codice CNEL o la denominazione contrattuale completa hanno priorità:
 // la sola mansione "portiere" non determina il CCNL applicato.
 if(/\bhv17\b/.test(n)||/ccnl\s+vigilanza privata\b/.test(n)||/vigilanza privata e servizi di sicurezza/.test(n)||/vigilanza privata e servizi fiduciari/.test(n))profile.ccnl="HV17";
 if(profile.ccnl==="HV17"){
  if(/guardia particolare giurata|guardia\s+part\.?\s*giur\.?|\bguardia giurata\b|\bgpg\b|vigilanza privata armata|servizi di vigilanza armata/.test(n))profile.section="vigilanza_armata";
  else if(/servizi fiduciari|portierato|vigilanza non armata/.test(n))profile.section="servizi_fiduciari";
  else if(/servizi di sicurezza/.test(n))profile.section="servizi_sicurezza";
 }
 const level=raw.match(/\b(?:livello|inquadramento)\s*(?:contrattuale)?\s*[:\-]?\s*(Q|[1-6]|[A-E])\b/i);
 if(level)profile.level=level[1].toUpperCase();
 const role=raw.match(/^\s*(?:mansione|qualifica|profilo professionale)\s*[:\-]\s*([^\r\n|]{2,90})/im);
 if(role)profile.role=role[1].trim().replace(/\s+/g," ").slice(0,90);
 else{
  if(/\b(?:GUARDIA\s+PART\.?\s*GIUR\.?|GUARDIA\s+PARTICOLARE\s+GIURATA|GUARDIA\s+GIURATA)\b/i.test(raw))profile.role="Guardia particolare giurata";
  else if(/\bPORTIERE(?:\s+PRIVATO)?\b/i.test(raw))profile.role="Portiere privato";
 }
 return profile;
}
function findPayrollLabelCandidates(text,customAliases){
 const known=["paga base","minimo tabellare","minimo contrattuale","retribuzione base","retribuzione tabellare","stipendio base","minimo ccnl","scatti","superminimo","elemento distinto","indennita fissa","ore mensili","orario mensile","ore contrattuali","ore turno","durata turno","maggiorazione straordinario","straordinario","indennita notturna","notturno","piantonamento","maggiorazione domenicale","lavoro domenicale","riposo non goduto","buono pasto","ticket restaurant","aliquota inps","inps","aliquota irpef","irpef","sindacato","cessione del quinto","altre trattenute","retribuzione","lavoro ordinario","totale competenze","totale trattenute","imponibile","contributi","irpef lorda","netto in busta","totale netto","ferie godute","permessi","tfr","data assunzione","matricola","codice fiscale","periodo paga","ore lavorate"];
 Object.values(customAliases||{}).forEach(a=>{if(Array.isArray(a))known.push(...a)});
 const normLabel=s=>norm(s).replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
 const isAmount=s=>/^\s*[€]?\s*[-+]?(?:[0-9OIl]{1,3}(?:[.\s][0-9OIl]{3})+|[0-9OIl]+)(?:[,.][0-9OIl]{2,5})\s*[€]?\s*$/.test(s);
 const raw=String(text||"").split(/\r?\n/).map(x=>x.replace(/^\s*(?:PAGINA|PAG\.)\s*\d+\s*:?\s*/i,"").replace(/^\s*RIGA\s*\d+\s*:?\s*/i,"").replace(/\s*\|\s*/g," ").trim()).filter(Boolean);
 const out=[],seen=new Set();
 const add=s=>{const label=String(s||"").replace(/[€£$]/g," ").replace(/[-+]?(?:\d{1,3}(?:[. ]\d{3})+|\d+)(?:[,.]\d+)?/g," ").replace(/[:;=|]+/g," ").replace(/\s+/g," ").trim().replace(/^[^a-zà-ÿ]+|[^a-zà-ÿ]+$/gi,"").slice(0,55);const n=normLabel(label);if(label.length<3||label.length>55||!/[a-zà-ÿ]{3}/i.test(label)||known.some(k=>{const q=normLabel(k);return q&&(" "+n+" ").includes(" "+q+" ")} )||seen.has(n))return;seen.add(n);out.push(label)};
 for(let i=0;i<raw.length;i++){const line=raw[i],letters=(line.match(/[a-zà-ÿ]/gi)||[]).length;if(letters<3||letters>55)continue;if(isAmount(line)){if(i>0)add(raw[i-1]);continue}if(/\d/.test(line)){const stripped=line.replace(/[-+]?(?:\d{1,3}(?:[. ]\d{3})+|\d+)(?:[,.]\d+)?/g," ");if(stripped!==line)add(stripped);continue}if(i+1<raw.length&&isAmount(raw[i+1]))add(line)}
 return out.slice(0,12);
}
function parseLeaveTableColumns(text,out){
 const rows=String(text||"").split(/\r?\n/).map((line,index)=>({
  index,
  cells:String(line).replace(/^\s*(?:PAGINA|PAG\.)\s*\d+\s*:?\s*/i,"").replace(/^\s*RIGA\s*\d+\s*:?\s*/i,"").split("|").map(cell=>cell.replace(/^\s*@-?\d+\s*:\s*/,"").trim())
 })).filter(row=>row.cells.length>=2);
 const amountCell=/^\s*[€]?\s*[-+]?(?:[0-9OIl]{1,3}(?:[.\s][0-9OIl]{3})+|[0-9OIl]+)(?:[,.][0-9OIl]{1,5})?\s*[€]?\s*$/;
 const kindOf=value=>{
  const v=norm(value);
  if(/\b(?:maturat[oaie]?|maturazione|accrual)\b/.test(v))return "maturate";
  if(/\b(?:godut[oaie]?|utilizzat[oaie]?|usufruit[oaie]?)\b/.test(v))return "godute";
  if(/\b(?:residu[oaie]?|saldo|rimanenz[ae]?)\b/.test(v))return "residue";
  return null;
 };
 for(let i=0;i<rows.length;i++){
  const headerRows=rows.slice(Math.max(0,i-2),i+1);
  const header=rows[i],labels=header.cells.map((cell,col)=>{
   const combined=headerRows.map(row=>row.cells[col]||"").join(" ");
   return {col,kind:kindOf(combined),text:norm(combined)};
  });
  let useful=labels.filter(x=>x.kind);
  // Evita falsi positivi da righe PDF.js/OCR appiattite: "ferie godute 1"
  // nella stessa cella non è una tabella con colonne. Servono almeno due
  // colonne distinte con intestazioni riconoscibili e separatori conservati.
  if(!useful.length||new Set(useful.map(x=>x.col)).size<2)continue;
  const headerText=headerRows.flatMap(row=>row.cells).map(norm).join(" ");
  const hasFerie=/\bferie\b/.test(headerText),hasPermessi=/\b(?:permessi|permesso|rol|ex festivita)\b/.test(headerText);
  if(!hasFerie&&!hasPermessi)continue;
  let groupByCol={};
  if(hasFerie&&hasPermessi){
   const sectionCells=headerRows.flatMap(row=>row.cells).map(norm);
   const ferieAt=sectionCells.findIndex(x=>/\bferie\b/.test(x));
   const permAt=sectionCells.findIndex(x=>/\b(?:permessi|permesso|rol|ex festivita)\b/.test(x));
   const split=useful.length>=6?3:Math.ceil(useful.length/2);
   useful.forEach((x,index)=>groupByCol[x.col]=index<split?"ferie":"permessi");
   if(ferieAt>=0&&permAt>=0&&ferieAt>permAt)useful.forEach((x,index)=>groupByCol[x.col]=index<split?"permessi":"ferie");
  }else useful.forEach(x=>groupByCol[x.col]=hasFerie?"ferie":"permessi");
  for(let j=i+1;j<Math.min(rows.length,i+4);j++){
   const data=rows[j].cells;
   if(data.length<header.cells.length)continue;
   let mapped=0;
   for(const item of useful){
    const raw=data[item.col];
    if(!amountCell.test(raw||""))continue;
    const value=italianNumber(raw);
    if(value===null||value<0)continue;
    const group=groupByCol[item.col],kind=item.kind;
    if(!group||!kind)continue;
    // Un valore oltre 100 giorni per ferie godute non è affidabile: spesso è un codice OCR o una virgola decimale persa.
    // Lasciare il campo vuoto è più sicuro che importare un saldo/numero di un’altra colonna.
    if(group==="ferie"&&kind==="godute"&&value>100)continue;
    const current=out.leave[group][kind];
    if(current===null||current===undefined){
     out.leave[group][kind]=value;
     out.details["leave_"+group+"_"+kind]={matchedAlias:"tabella "+group+" "+kind,source:rows[j].cells.join(" | "),value,method:"associazione per intestazioni di colonna"};
     mapped++;
    }
   }
   if(mapped)break;
  }
 }
}

function normalizeZucchettiTaxItem(item){
 const rawCode=String(item.code||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
 if(/^Z[O0]{2}001$/.test(rawCode))item.code="ZO0001";
 const label=norm(item.label);
 let code=rawCode;
 if(/^F[O0]9110$/.test(rawCode))code="F09110";
 else if(/^F[O0]913[O0]$/.test(rawCode))code="F09130";
 const regional=code==="F09110"||/\baddizionale regionale\b/.test(label);
 const municipal=code==="F09130"||/\baddizionale comunale\b/.test(label);
 // Conserva i valori originali delle colonne: residuo/riferimento, trattenute
 // e competenze non sono intercambiabili. La regola contabile si applica dopo,
 // quando il significato della voce e del periodo è stato verificato.
 if(regional||municipal)item.code=regional?"F09110":"F09130";
 else if(code!==rawCode)item.code=code;
 return item;
}

function extractZucchettiPayrollItems(text){
 const rows=String(text||"").split(/\r?\n/).map((line,index)=>({index,source:line.trim(),cells:line.replace(/^\s*(?:PAGINA|PAG\.)\s*\d+\s*:?\s*/i,"").replace(/^\s*RIGA\s*\d+\s*:?\s*/i,"").split("|").map(cell=>cell.replace(/^\s*@-?\d+(?:\.\d+)?\s*:\s*/,"").trim())})).filter(row=>row.cells.length>1);
 const clean=s=>norm(s).replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
 const money=/^\s*[€]?\s*[-+]?(?:[0-9OIl]{1,3}(?:[.\s][0-9OIl]{3})+|[0-9OIl]+)[,.][0-9OIl]{2,5}\s*[€]?\s*$/;
 const result=[],seen=new Set();
 for(let i=0;i<rows.length;i++){
  const headers=rows.slice(Math.max(0,i-2),i+1),count=Math.max(...headers.map(r=>r.cells.length)),at={};
  for(let col=0;col<count;col++){const h=clean(headers.map(r=>r.cells[col]||"").join(" "));if(at.withholding===undefined&&/\btrattenute\b/.test(h))at.withholding=col;if(at.competence===undefined&&/\bcompetenze\b/.test(h))at.competence=col}
  if(at.withholding===undefined||at.competence===undefined||at.withholding===at.competence)continue;
  const firstValue=Math.min(at.withholding,at.competence),lastValue=Math.max(at.withholding,at.competence);
  for(let j=i+1;j<Math.min(rows.length,i+55);j++){
   const row=rows[j],cells=row.cells;
   if(cells.some(c=>/\b(?:totale\s+competenze|totale\s+trattenute|netto\s+(?:del\s+)?mese|fine\s+cedolino)\b/i.test(clean(c))))break;
   if(cells.length<=lastValue)continue;
   const description=cells.slice(0,firstValue).filter(c=>c&&!money.test(c)&&/[a-zà-ÿ]{3}/i.test(c)).join(" ").replace(/\s+/g," ").trim();
   if(description.length<3)continue;
   const withholding=money.test(cells[at.withholding]||"")?italianNumber(cells[at.withholding]):null;
   const competence=money.test(cells[at.competence]||"")?italianNumber(cells[at.competence]):null;
   if((withholding===null||withholding===0)&&(competence===null||competence===0))continue;
   if((withholding!==null&&withholding<0)||(competence!==null&&competence<0))continue;
   const codeMatch=description.match(/\b[A-Z]{1,3}\d{3,6}\b/i),label=description.replace(/\b[A-Z]{1,3}\d{3,6}\b/i,"").replace(/\s+/g," ").trim();
   if(!label)continue;
   const item={code:codeMatch?codeMatch[0].toUpperCase():"",label:label.slice(0,120),withholding,competence,source:row.source.slice(0,300)};
   // Le addizionali F09110/F09130 sono trattenute fiscali: una cifra
   // finita nella colonna Competenze per disallineamento OCR viene riclassificata
   // come trattenuta; il residuo non viene importato come importo della rata.
   normalizeZucchettiTaxItem(item);
   const key=[item.code,item.label,item.withholding,item.competence].join("|");if(!seen.has(key)){seen.add(key);result.push(item)}
  }
 }
 // Fallback PDF.js: ricostruisce le due colonne usando le coordinate
 // già conservate nelle celle @x. Non deduce la natura di un importo dal
 // solo testo: richiede intestazioni esplicite Competenze e Trattenute.
 {
  const geoRows=[];let page=0;
  for(const rawLine of String(text||"").split(/\r?\n/)){
   const pageMatch=rawLine.match(/^\s*PAGINA\s+(\d+)/i);if(pageMatch){page=Number(pageMatch[1]);continue}
   // pdfToImgs numera le pagine da uno: PAGINA 2 è la seconda pagina stampata,
   // dove il modello Securpol colloca il prospetto retributivo.
   if(page!==2)continue;
   const line=rawLine.replace(/^\s*PAGINA\s+\d+\s*:\s*/i,"").replace(/^\s*RIGA\s*\d+\s*:\s*/i,"");
   const cells=line.split("|").map(raw=>{
    const m=raw.trim().match(/^@(-?\d+(?:\.\d+)?):\s*(.*)$/);
    return m?{x:Number(m[1]),text:m[2].trim()}:{x:null,text:raw.trim()};
   }).filter(c=>c.text);
   if(cells.length)geoRows.push({source:rawLine,cells});
  }
  const header={};
  for(let i=0;i<geoRows.length;i++){
   for(const cell of geoRows[i].cells){
    if(!Number.isFinite(cell.x))continue;
    const h=clean(cell.text);
    if(header.competence===undefined&&/\bcompetenze\b/.test(h))header.competence={x:cell.x,row:i};
    if(header.withholding===undefined&&/\btrattenute\b/.test(h))header.withholding={x:cell.x,row:i};
   }
   if(header.competence&&header.withholding)break;
  }
  if(header.competence&&header.withholding&&Math.abs(header.competence.x-header.withholding.x)>=35){
   const left=Math.min(header.competence.x,header.withholding.x),right=Math.max(header.competence.x,header.withholding.x),boundary=(left+right)/2;
   const competenceSide=header.competence.x<boundary?"left":"right";
   for(let i=Math.max(header.competence.row,header.withholding.row)+1;i<Math.min(geoRows.length,Math.max(header.competence.row,header.withholding.row)+90);i++){
    const row=geoRows[i],normalized=clean(row.cells.map(c=>c.text).join(" "));
    if(/\b(?:fine cedolino|netto del mese|netto a pagare)\b/.test(normalized))break;
    if(/\b(?:totale competenze|totale trattenute)\b/.test(normalized))continue;
    const amounts=row.cells.filter(c=>Number.isFinite(c.x)&&money.test(c.text)).map(c=>({...c,value:italianNumber(c.text)})).filter(c=>c.value!==null&&c.value>=0);
    if(!amounts.length)continue;
    const competenceValues=amounts.filter(c=>(c.x<boundary)===(competenceSide==="left"));
    const withholdingValues=amounts.filter(c=>(c.x<boundary)!==(competenceSide==="left"));
    if(competenceValues.length>1||withholdingValues.length>1)continue;
    const firstAmountX=Math.min(...amounts.map(c=>c.x));
    let description=row.cells.filter(c=>c.x!==null&&c.x<firstAmountX&&!money.test(c.text))
      .map(c=>c.text).filter(c=>/[a-zà-ÿ]{3}/i.test(c)&&!/\b(?:competenze|trattenute|codice|voce)\b/i.test(clean(c)))
      .join(" ").replace(/\s+/g," ").trim();
    // PaddleOCR può separare la descrizione/codice dalla riga degli importi:
    // recupera al massimo le due righe testuali immediatamente precedenti,
    // solo se non contengono importi né una nuova intestazione/voce.
    if(description.length<3){
     for(let back=1;back<=2&&i-back>=0;back++){
      const prior=geoRows[i-back];
      if(prior.cells.some(c=>Number.isFinite(c.x)&&money.test(c.text)))break;
      const priorText=prior.cells.filter(c=>c.x!==null&&c.x<firstAmountX&&!money.test(c.text))
       .map(c=>c.text).filter(c=>/[a-zà-ÿ]{3}/i.test(c)&&!/\b(?:competenze|trattenute|codice|voce|importo|riferimento|residuo|totale)\b/i.test(clean(c)))
       .join(" ").replace(/\s+/g," ").trim();
      if(priorText.length>=3){description=priorText;break;}
     }
    }
    if(description.length<3)continue;
    if(/\b(?:totale|imponibile|netto|lordo|contributi totali)\b/i.test(clean(description)))continue;
    const competence=competenceValues.length?competenceValues[0].value:null;
    const withholding=withholdingValues.length?withholdingValues[0].value:null;
    if(competence===null&&withholding===null)continue;
    const codeMatch=description.match(/\b[A-Z]{1,3}\d{3,6}\b/i),label=description.replace(/\b[A-Z]{1,3}\d{3,6}\b/i,"").replace(/\s+/g," ").trim();
    if(!label)continue;
    const item={code:codeMatch?codeMatch[0].toUpperCase():"",label:label.slice(0,120),withholding,competence,source:row.source.slice(0,300)};
   // Le addizionali F09110/F09130 sono trattenute fiscali: una cifra
   // finita nella colonna Competenze per disallineamento OCR viene riclassificata
   // come trattenuta; il residuo non viene importato come importo della rata.
   normalizeZucchettiTaxItem(item);
    const key=[item.code,item.label,item.withholding,item.competence].join("|");
    if(!seen.has(key)){seen.add(key);result.push(item)}
   }
  }
 }
 return result.filter(item=>!((item.code==="F09110"||item.code==="F09130")&&item.withholding===null&&item.competence===null)).slice(0,100);
}

function parsePayslip(text,fields,customAliases){
 const g4PayrollSignature=/G4\s+VIGILANZA\s+S\.?\s*P\.?\s*A\.?/i.test(String(text||""))&&(/MESE\s+RETRIBUITO/i.test(String(text||""))||/DESCRIZIONE\s+VOCE/i.test(String(text||"")));
 if(ocrLearningAvailable&&ocrLearning.applyEnabled){
  text=ocrLearning.applyAliases(text,"payroll");
  const merged={...(customAliases||{})};
  for(const rule of ocrLearning.list("payroll"))(merged[rule.field]||(merged[rule.field]=[])).push(rule.alias);
  customAliases=merged;
 }
 const lines=String(text||"").split(/\r?\n/).map(x=>x.replace(/^RIGA \d+:\s*/i,"").replace(/^Riga \d+:\s*/i,"").replace(/\s*\|\s*/g," ").trim()).filter(Boolean),aliases={
 paga_base:["paga base","minimo tabellare","minimo contrattuale","retribuzione base","retribuzione tabellare","stipendio base","minimo ccnl","minimo contrattuale mensile"],scatti:["scatti","scatti anzianita","scatti di anzianita"],altre_fisse:["superminimo","elemento distinto","indennita fissa","altre voci fisse"],ore_mensili:["ore mensili","orario mensile","ore contrattuali"],ore_turno:["ore turno","durata turno","ore giornaliere"],straordinario_perc:["maggiorazione straordinario","straordinario %","maggiorazione straord"],straordinario_ora:["straordinario euro ora","straordinario orario","compenso straordinario"],notturno_turno:["indennita notturna","maggiorazione notturno","notturno turno"],piantonato_turno:["piantonamento","indennita piantonamento"],domenica_ora:["maggiorazione domenicale","lavoro domenicale","domenica ora"],riposo_non_goduto:["riposo non goduto","riposo lavorato","festivita non goduta"],buono_pasto:["buono pasto","ticket restaurant","ticket"],inps_rate:["aliquota inps","inps %"],irpef_rate:["aliquota irpef","irpef %"],sindacato:["trattenuta sindacale","sindacato"],cessione:["cessione quinto","cessione del quinto"],addizionale_regionale:["addizionale regionale","trattenuta addizionale regionale","addizionale irpef regionale"],addizionale_comunale:["addizionale comunale","trattenuta addizionale comunale","addizionale provinciale","addizionale irpef comunale"],altre_trattenute:["altre trattenute"]};
 // Il P.B.T.C. G4 identifica la paga base tabellare; "Retribuzione di fatto"
 // resta distinta perché può includere altre componenti fisse.
 if(g4PayrollSignature){
  aliases.paga_base=[...new Set([...(aliases.paga_base||[]),"P.B.T.C.","P B T C","PBTC","paga base tabellare conglobata"])];
  aliases.scatti=[...new Set([...(aliases.scatti||[]),"Scatti anzianità","Scatti anzianita","Scatti anz","Scatti di anz"])];
 }
 // Schemi di riferimento: variante a celle adiacenti e variante a colonne.
 for(const layout of ZUCCHETTI_PAYROLL_LAYOUTS)for(const [key,names] of Object.entries(layout.labels||{}))aliases[key]=[...new Set([...(aliases[key]||[]),...names])];
 // Alcuni PDF/OCR spezzano anche le etichette su righe consecutive
 // (ad esempio "Paga" / "base" / "1.468,88000"). Aggiunge finestre
 // di righe adiacenti senza cambiare l'ordine del testo originale.
 const scanLines=lines.slice();
 for(let width=2;width<=4;width++)for(let i=0;i+width<=lines.length;i++)scanLines.push(lines.slice(i,i+width).join(" "));
 const out={};
 out.details={};
 out.leave={ferie:{maturate:null,godute:null,residue:null},permessi:{maturate:null,godute:null,residue:null}};
 const leaveLabels={ferie:{maturate:['ferie maturate','ferie maturato','maturazione ferie','maturato ferie','maturazione'],godute:['ferie godute','ferie goduto','godimento ferie','goduto ferie'],residue:['ferie residue','ferie residuo','saldo ferie','residuo ferie','saldo']},permessi:{maturate:['permessi maturati','maturazione permessi','maturato permessi'],godute:['permessi goduti','godimento permessi','permessi usufruiti','permessi utilizzati'],residue:['permessi residui','residuo permessi','saldo permessi']}};
 // Le quantità "godute" non vengono importate da una semplice etichetta seguita
 // da un numero: nei PDF Zucchetti l'OCR può leggere codici, colonne adiacenti
 // o numeri di maturazione come giorni goduti. Per questi due campi accettiamo
 // soltanto l'associazione esplicita per intestazioni di colonna in
 // parseLeaveTableColumns(), che conserva la posizione della cella.
 for(const [group,items] of Object.entries(leaveLabels))for(const [kind,names] of Object.entries(items)){
  if(kind==="godute")continue;
  const detail={};const value=labeledValue(scanLines,names,false,detail,true);
  if(value!==null){out.leave[group][kind]=value;out.details['leave_'+group+'_'+kind]=detail}
 }
 parseLeaveTableColumns(text,out);
 const cellRows=String(text||"").split(/\r?\n/).map((line,index)=>({line:line.trim(),index,cells:String(line).replace(/^\s*RIGA\s*\d+\s*:\s*/i,"").split("|").map(x=>x.trim()).filter(Boolean)})).filter(x=>x.line);
 const amountCell=s=>/^\s*[€]?\s*[-+]?(?:[0-9OIl]{1,3}(?:[.\s][0-9OIl]{3})+|[0-9OIl]+)[,.][0-9OIl]{2,5}\s*[€]?\s*$/.test(String(s||""));
 const isBaseLabel=s=>/\bpaga\s+base\b/.test(norm(s))||(g4PayrollSignature&&/\bp\s*\.?\s*b\s*\.?\s*t\s*\.?\s*c\s*\.?\b/i.test(String(s||"")));
 const headerPositions=row=>{const found={},cells=row.cells;for(let i=0;i<cells.length;i++){const one=norm(cells[i]),two=norm(cells[i]+" "+(cells[i+1]||""));if(found.paga_base===undefined&&(isBaseLabel(one)||isBaseLabel(two)))found.paga_base=i;if(found.scatti===undefined&&/\bscatti(?:\s+(?:(?:di\s+)?anz(?:ianita)?))?\b/.test(one))found.scatti=i}return found};
 // Prima modalità tabellare: etichetta e importo sono celle adiacenti
 // sulla stessa riga OCR. Se entrambe le intestazioni precedono tutti gli
 // importi, si tratta di una riga-intestazione: usa la logica per righe sotto.
 const tableLabelAt=(cells,i)=>{
  const one=norm(cells[i]||""),two=norm((cells[i]||"")+" "+(cells[i+1]||""));
  if(isBaseLabel(one))return {key:"paga_base",end:i};
  if(isBaseLabel(two))return {key:"paga_base",end:i+1};
  if(/\bscatti(?:\s+(?:(?:di\s+)?anz(?:ianita)?))?\b/.test(one))return {key:"scatti",end:i};
  return null;
 };
 for(const row of cellRows){
  const cells=row.cells,labelPositions=[];
  for(let i=0;i<cells.length;i++){const label=tableLabelAt(cells,i);if(label)labelPositions.push(label)}
  const firstAmountIndex=cells.findIndex(amountCell);
  const headerOnly=labelPositions.some(x=>x.key==="paga_base")&&labelPositions.some(x=>x.key==="scatti")&&firstAmountIndex>=0&&labelPositions.every(x=>x.end<firstAmountIndex);
  if(headerOnly)continue;
  for(let i=0;i<cells.length;i++){
   const label=tableLabelAt(cells,i);if(!label||out[label.key]!==undefined)continue;
   const valueCell=cells[label.end+1];if(!amountCell(valueCell))continue;
   const value=italianNumber(valueCell);if(value===null||value<=0)continue;
   out[label.key]=value;
   out.details[label.key]={matchedAlias:label.key==="paga_base"?"Paga base":"Scatti",source:row.line,value,method:"celle adiacenti sulla stessa riga"};
  }
 }
 for(let i=0;i<cellRows.length;i++){const row=cellRows[i],heads=headerPositions(row);if(heads.paga_base===undefined||heads.scatti===undefined||heads.paga_base===heads.scatti)continue;for(let j=i+1;j<Math.min(cellRows.length,i+5);j++){const candidate=cellRows[j],cells=candidate.cells;if(cells.some(c=>/\b(?:data\s+assunzione|assunzione|matricola|codice\s+fiscale|periodo\s+paga)\b/i.test(norm(c))))break;if(cells.some(c=>/\b(?:superminimo|indennita|straordinario|notturno|piantonamento|domenicale|buono\s+pasto|trattenute|retribuzione|ferie|permessi|totale)\b/i.test(norm(c))))break;const amounts=cells.filter(amountCell);if(amounts.length!==2)continue;const values=amounts.map(italianNumber);if(values.some(v=>v===null||v<=0))continue;const pairs=heads.paga_base<heads.scatti?{paga_base:values[0],scatti:values[1]}:{paga_base:values[1],scatti:values[0]};Object.entries(pairs).forEach(([key,value])=>{if(out[key]===undefined){out[key]=value;out.details[key]={matchedAlias:key==="paga_base"?"Paga base":"Scatti",source:row.line+" / "+candidate.line,value,method:"associazione per colonne"}}});break}}

 // Usa le coordinate PaddleOCR per associare le colonne Paga base/Scatti.
 // Il solo ordine lineare perde questa informazione quando l'OCR riordina le celle.
 const geometryRows=String(text||"").split(/\r?\n/).map(line=>{
  const cells=String(line).replace(/^\s*RIGA\s*\d+\s*:\s*/i,"").split("|").map(raw=>{
   const match=raw.trim().match(/^@(-?\d+(?:\.\d+)?):\s*(.*)$/);
   return match?{x:Number(match[1]),text:match[2].trim()}:{x:null,text:raw.trim()};
  }).filter(cell=>cell.text);
  return cells.length?cells:null;
 }).filter(Boolean);
 const geoAmount=cell=>/^\s*[€]?\s*[-+]?(?:[0-9OIl]{1,3}(?:[.\s][0-9OIl]{3})+|[0-9OIl]+)[,.][0-9OIl]{2,5}\s*[€]?\s*$/.test(cell.text);
 // Zucchetti: RETRZONE contiene paga base, scatti e totale retributivo.
 // Accetta l'associazione solo se le prime due cifre monetarie in ordine
 // orizzontale sommano esattamente al totale: evita codici/date e valori
 // spostati in colonne adiacenti.
 for(const row of geometryRows){
  const rowText=norm(row.map(c=>c.text).join(" "));
  if(!/\bretrzone\b/.test(rowText))continue;
  const amounts=row.filter(c=>Number.isFinite(c.x)&&geoAmount(c))
   .map(c=>({x:c.x,value:italianNumber(c.text),text:c.text}))
   .filter(c=>c.value!==null&&c.value>0)
   .sort((a,b)=>a.x-b.x);
  if(amounts.length<3)continue;
  const base=amounts[0],scatti=amounts[1],total=amounts[amounts.length-1];
  if(Math.abs((base.value+scatti.value)-total.value)>0.02)continue;
  out.paga_base=base.value;out.scatti=scatti.value;
  out.details.paga_base={matchedAlias:"RETRZONE / paga base",source:row.map(c=>c.text).join(" | "),value:base.value,method:"coordinate Zucchetti e quadratura base + scatti = retribuzione"};
  out.details.scatti={matchedAlias:"RETRZONE / scatti",source:row.map(c=>c.text).join(" | "),value:scatti.value,method:"coordinate Zucchetti e quadratura base + scatti = retribuzione"};
  break;
 }
 for(let i=0;i<geometryRows.length;i++){
  const cells=geometryRows[i],headers=[];
  for(let j=0;j<cells.length;j++){
   const one=norm(cells[j].text),two=norm(cells[j].text+" "+(cells[j+1]?.text||""));
   if(out.paga_base===undefined&&(isBaseLabel(one)||isBaseLabel(two))&&Number.isFinite(cells[j].x))headers.push({key:"paga_base",x:cells[j].x});
   if(out.scatti===undefined&&(/\bscatti(?:\s+(?:(?:di\s+)?anz(?:ianita)?))?\b/.test(one)||/\bscatti(?:\s+(?:(?:di\s+)?anz(?:ianita)?))?\b/.test(two))&&Number.isFinite(cells[j].x))headers.push({key:"scatti",x:cells[j].x});
  }
  // Cedolini con la sola colonna Paga base: associa l'importo tramite
  // coordinate OCR senza richiedere che sia presente anche la colonna Scatti.
  if(out.paga_base===undefined){
   let baseHeader=null;
   for(let j=0;j<cells.length;j++){
    const one=norm(cells[j].text),two=norm(cells[j].text+" "+(cells[j+1]?.text||""));
    if((isBaseLabel(one)||isBaseLabel(two))&&Number.isFinite(cells[j].x)){
     baseHeader={x:cells[j].x,end:j+(isBaseLabel(one)?0:1)};break;
    }
   }
   if(baseHeader){
    const otherLabels=cells.filter((c,j)=>j!==baseHeader.end&&/\b(?:scatti|superminimo|indennita|straordinario|notturno|piantonamento|domenicale|buono\s+pasto|trattenute|totale|imponibile|netto)\b/i.test(norm(c.text))&&Number.isFinite(c.x));
    const boundary=otherLabels.length?Math.min(...otherLabels.map(c=>c.x)):Infinity;
    // Le coordinate OCR possono essere restituite in ordine decrescente
    // (da destra verso sinistra): non assumere che l'importo abbia x maggiore
    // dell'etichetta. Prima usa il confine delle altre voci, poi la prossimità.
    const sameRow=cells.filter(c=>Number.isFinite(c.x)&&c.x<boundary&&geoAmount(c)&&Math.abs(c.x-baseHeader.x)<=40);
    let candidate=null;
    if(sameRow.length===1)candidate=sameRow[0];
    else if(sameRow.length>1){
     const ranked=sameRow.slice().sort((a,b)=>Math.abs(a.x-baseHeader.x)-Math.abs(b.x-baseHeader.x));
     const nearest=Math.abs(ranked[0].x-baseHeader.x),second=Math.abs(ranked[1].x-baseHeader.x);
     if(second-nearest>=5)candidate=ranked[0];
    }
    if(!candidate&&sameRow.length===0){
     for(let k=i+1;k<Math.min(geometryRows.length,i+3);k++){
      const next=geometryRows[k];
      if(next.some(c=>/\b(?:paga\s+base|scatti|superminimo|indennita|straordinario|notturno|piantonamento|domenicale|buono\s+pasto|trattenute|totale|imponibile|netto)\b/i.test(norm(c.text))||isBaseLabel(c.text)))break;
      const amounts=next.filter(geoAmount);
      if(amounts.length===1&&next.every(c=>geoAmount(c))){candidate=amounts[0];break}
      if(amounts.length>1)break;
     }
    }
    if(candidate){
     const value=italianNumber(candidate.text);
     if(value!==null&&value>0){
      out.paga_base=value;
      out.details.paga_base={matchedAlias:"Paga base",source:cells.map(c=>c.text).join(" | ")+" / "+candidate.text,value,method:"coordinata OCR della colonna Paga base"};
     }
    }
   }
  }
  if(headers.length!==2||new Set(headers.map(h=>h.key)).size!==2)continue;
  const left=headers.find(h=>h.x===Math.min(...headers.map(x=>x.x)));
  const right=headers.find(h=>h.key!==left.key);
  const boundary=(left.x+right.x)/2;
  for(let j=i+1;j<Math.min(geometryRows.length,i+5);j++){
   const row=geometryRows[j];
   if(row.some(c=>/\b(?:superminimo|indennita|straordinario|notturno|piantonamento|domenicale|buono\s+pasto|trattenute|totale|imponibile|netto)\b/i.test(norm(c.text))))break;
   const amounts=row.filter(c=>Number.isFinite(c.x)&&geoAmount(c));
   if(!amounts.length)continue;
   const leftAmounts=amounts.filter(c=>c.x<boundary),rightAmounts=amounts.filter(c=>c.x>=boundary);
   if(leftAmounts.length!==1||rightAmounts.length!==1)break;
   for(const [header,cell] of [[left,leftAmounts[0]],[right,rightAmounts[0]]]){
    if(out[header.key]!==undefined)continue;
    const value=italianNumber(cell.text);
    if(value!==null&&value>0){
     out[header.key]=value;
     out.details[header.key]={matchedAlias:header.key==="paga_base"?"Paga base":"Scatti",source:row.map(c=>c.text).join(" | "),value,method:"coordinate OCR delle colonne"};
    }
   }
   break;
  }
 }
 // Profilo G4: P.B.T.C. è l'unica voce mappata alla paga base. La
 // Retribuzione di fatto resta separata e non viene usata come sostituto.
 if(g4PayrollSignature&&out.paga_base===undefined){
  const baseLabels=[];
  for(const row of geometryRows)for(let i=0;i<row.length;i++){
   const one=norm(row[i].text),two=norm(row[i].text+" "+(row[i+1]?.text||""));
   if(/(?:^|\s)p\.?\s*b\.?\s*t\.?\s*c\.?(?:$|\s)/.test(one)||/(?:^|\s)p\.?\s*b\.?\s*t\.?\s*c\.?(?:$|\s)/.test(two)){
    if(Number.isFinite(row[i].x))baseLabels.push({x:row[i].x,source:row.map(c=>c.text).join(" | ")});
   }
  }
  if(baseLabels.length===1){
   const label=baseLabels[0],candidates=[];
   for(let ri=0;ri<geometryRows.length;ri++){
    const row=geometryRows[ri];
    if(!row.some(c=>norm(c.text).includes("p.b.t.c")||norm(c.text).includes("p b t c")))continue;
    for(let j=ri+1;j<Math.min(geometryRows.length,ri+5);j++){
     const next=geometryRows[j];
     if(next.some(c=>/\b(?:scatti|superminimo|indennita|trattenute|totale|imponibile|netto)\b/i.test(norm(c.text))))break;
     for(const cell of next){if(!Number.isFinite(cell.x)||Math.abs(cell.x-label.x)>45||!geoAmount(cell))continue;const value=italianNumber(cell.text);if(value!==null&&value>0)candidates.push({value,source:next.map(c=>c.text).join(" | ")});}
     if(candidates.length)break;
    }
    break;
   }
   if(candidates.length===1){out.paga_base=candidates[0].value;out.details.paga_base={matchedAlias:"P.B.T.C.",source:baseLabels[0].source+" / "+candidates[0].source,value:candidates[0].value,method:"profilo G4: proiezione della colonna P.B.T.C. tramite coordinate OCR"};}
  }
 }
 // Profilo Zucchetti Securpol: usa le coordinate orizzontali delle
 // etichette Paga base/Scatti e le righe MINIMALE/P.A.T. Inail.
 // Le righe possono contenere più celle e OCR può ripetere lo stesso importo:
 // deduplica i valori uguali e sceglie solo una colonna nettamente più vicina.
 const securpolText=norm(text).replace(/[^a-z0-9]+/g," ");
 const zucchettiSecurpolSignature=/\bsecurpol\s+spa\b/.test(securpolText)&&
  (securpolText.includes("paga base")&&
   securpolText.includes("minimale")&&securpolText.includes("inail"));
 if(zucchettiSecurpolSignature){
  const fixedRows=String(text||"").split(/\r?\n/).map(line=>line.replace(/^\s*RIGA\s*\d+\s*:\s*/i,"").split("|").map(raw=>{
   const match=raw.trim().match(/^@(-?\d+(?:\.\d+)?):\s*(.*)$/);
   return match?{x:Number(match[1]),text:match[2].trim()}:{x:null,text:raw.trim()};
  }));
  const labelX={};
  for(const row of fixedRows)for(let i=0;i<row.length;i++){
   const cell=row[i],value=norm(cell.text).replace(/[^a-z0-9]+/g," ").trim();
   const next=norm(row[i+1]?.text||"").replace(/[^a-z0-9]+/g," ").trim();
   if((value==="paga base"||(value==="paga"&&next==="base"))&&Number.isFinite(cell.x))labelX.paga_base=cell.x;
   if(/^scatti(?: di anzianita)?$/.test(value)&&Number.isFinite(cell.x))labelX.scatti=cell.x;
  }
  const anchors=[
   {key:"paga_base",re:/\bminimale\b/i},
   {key:"scatti",re:/\bp\.?\s*a\.?\s*t\.?\s*.*inail\b/i}
  ];
  // Fallback conservativo per la sola paga base: in questo modello
  // Zucchetti la riga MINIMALE contiene il valore contrattuale mensile.
  // Non richiede una coordinata precisa dell'etichetta se il PDF.js e PaddleOCR
  // hanno separato le celle, ma accetta esclusivamente un unico importo con
  // centesimi sulla riga MINIMALE e la dicitura Paga base nel documento.
  if(out.paga_base===undefined&&/\bpaga\s+base\b/i.test(String(text||""))){
   for(const row of fixedRows){
    const rowText=row.map(cell=>cell.text).join(" ");
    if(!/\bminimale\b/i.test(rowText))continue;
    const amounts=row.filter(cell=>Number.isFinite(cell.x)&&/^\s*[€]?\s*[-+]?(?:[0-9OIl]{1,3}(?:[.\s][0-9OIl]{3})+|[0-9OIl]+)[,.][0-9OIl]{2,5}\s*[€]?\s*$/.test(cell.text));
    const distinct=[...new Map(amounts.map(cell=>[italianNumber(cell.text),cell])).entries()].filter(([value])=>value!==null&&value>0);
    if(distinct.length===1){
     const [value,cell]=distinct[0];
     out.paga_base=value;
     out.details.paga_base={matchedAlias:"Paga base / MINIMALE",source:rowText,value,method:"profilo Zucchetti Securpol: importo unico della riga MINIMALE"};
    }
    break;
   }
  }
  // Fallback Zucchetti Securpol: nel PDF di questo layout il valore
  // contrattuale compare sulla riga MINIMALE e gli scatti sulla riga P.A.T. Inail.
  // Associa solo quando ciascuna riga contiene un unico importo monetario valido.
  const securpolMoney=/^\s*[€]?\s*[-+]?(?:[0-9OIl]{1,3}(?:[.\s][0-9OIl]{3})+|[0-9OIl]+)[,.][0-9OIl]{2,5}\s*[€]?\s*$/;
  const uniqueAmountOnRow=row=>{
   const found=row.filter(cell=>Number.isFinite(cell.x)&&securpolMoney.test(cell.text));
   const values=[...new Map(found.map(cell=>[italianNumber(cell.text),cell])).entries()].filter(([value])=>value!==null&&value>0);
   return values.length===1?values[0][0]:null;
  };
  if(out.paga_base===undefined){
   for(const row of fixedRows){
    if(!/\bminimale\b/i.test(row.map(cell=>cell.text).join(" ")))continue;
    const value=uniqueAmountOnRow(row);
    if(value!==null){out.paga_base=value;out.details.paga_base={matchedAlias:"Paga base / MINIMALE",source:row.map(cell=>cell.text).join(" | "),value,method:"profilo Zucchetti Securpol: importo univoco della riga MINIMALE"};}
    break;
   }
  }
  if(out.scatti===undefined){
   for(const row of fixedRows){
    if(!/\bp\.?\s*a\.?\s*t\.?\s*.*inail\b/i.test(row.map(cell=>cell.text).join(" ")))continue;
    const value=uniqueAmountOnRow(row);
    if(value!==null){out.scatti=value;out.details.scatti={matchedAlias:"Scatti / P.A.T. Inail",source:row.map(cell=>cell.text).join(" | "),value,method:"profilo Zucchetti Securpol: importo univoco della riga P.A.T. Inail"};}
    break;
   }
  }
  for(const anchor of anchors){
   if(out[anchor.key]!==undefined||!Number.isFinite(labelX[anchor.key]))continue;
   const candidates=[];
   for(const row of fixedRows){
    const rowText=row.map(cell=>cell.text).join(" ");
    const normalizedRow=norm(rowText);
    if(!anchor.re.test(rowText)&&!(anchor.key==="scatti"&&/p\s*a\s*t\s*.*inail/.test(normalizedRow)))continue;
    if(/\b(?:coasco|imponibile|contributi|trattenute|cessione|netto|totale|ivss|fis|cigs)\b/i.test(normalizedRow))continue;
    for(const cell of row){
     if(!Number.isFinite(cell.x))continue;
     const distance=Math.abs(cell.x-labelX[anchor.key]);
     if(distance>45||!/^\s*[€]?\s*[-+]?(?:[0-9OIl]{1,3}(?:[.\s][0-9OIl]{3})+|[0-9OIl]+)[,.][0-9OIl]{2,5}\s*[€]?\s*$/.test(cell.text))continue;
     const value=italianNumber(cell.text);
     if(value!==null&&value>0)candidates.push({value,source:rowText,distance});
    }
   }
   const byValue=new Map();
   for(const candidate of candidates){
    const previous=byValue.get(candidate.value);
    if(!previous||candidate.distance<previous.distance)byValue.set(candidate.value,candidate);
   }
   const ranked=[...byValue.values()].sort((a,b)=>a.distance-b.distance);
   if(ranked.length===1||(ranked.length>1&&ranked[1].distance-ranked[0].distance>=8)){
    const candidate=ranked[0];
    out[anchor.key]=candidate.value;
    out.details[anchor.key]={matchedAlias:anchor.key==="paga_base"?"Paga base":"Scatti",source:candidate.source,value:candidate.value,method:"profilo Zucchetti Securpol: colonna OCR più vicina alla voce contrattuale"};
   }
  }
 }
 for(const [key] of fields){if(out[key]!==undefined)continue;const custom=Array.isArray(customAliases?.[key])?customAliases[key].filter(x=>typeof x==="string"&&x.trim()).filter(x=>!(key==="altre_trattenute"&&/^totale(?:\s+delle)?\s+trattenute$/.test(norm(x).replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim()))).slice(0,40):[],detail={};const v=labeledValue(scanLines,[...(aliases[key]||[key.replace(/_/g," ")]),...custom],key==="paga_base"||key==="scatti",detail);if(v!==null){out[key]=v;out.details[key]=detail}}
 // Filtri di plausibilità per evitare che codici OCR/colonne adiacenti diventino parametri.
 // La paga base mensile è un importo retributivo: una cifra da tariffa oraria (es. 13,50)
 // non può essere importata come paga base mensile.
 if(Number.isFinite(out.paga_base)&&out.paga_base<100){delete out.paga_base;delete out.details.paga_base;}
 // Un'aliquota INPS personale del 76% è impossibile: spesso è un codice
 // o una coordinata OCR letta accanto all'etichetta.
 if(Number.isFinite(out.inps_rate)&&(out.inps_rate<=0||out.inps_rate>30)){delete out.inps_rate;delete out.details.inps_rate;}
 // "Ore mensili straordinarie" è un'intestazione di colonna, non il totale delle ore mensili.
 // In particolare non leggere le coordinate OCR (es. @275:2025) come valore.
 const monthlyHoursSource=String(out.details.ore_mensili?.source||"");
 if(/ore\s+mensili\s+straordinar/i.test(monthlyHoursSource)||/@\s*\d{1,5}\s*:\s*20\d{2}/.test(monthlyHoursSource)){
  delete out.ore_mensili;delete out.details.ore_mensili;
 }
 // La paga base si legge solo da un'etichetta contrattuale esplicita.
 // Non usare il totale di LAVORO ORDINARIO: può riferirsi a pochi giorni e non alla base mensile.
 out.profile=parseContractProfile(text);
 if(zucchettiSecurpolSignature)out.profile.payroll_layout="zucchetti-securpol-retribuzione";
 if(g4PayrollSignature){out.profile.payroll_layout=G4_PAYROLL_LAYOUT.id;out.profile.employer="G4 Vigilanza S.p.A.";out.profile.fixed_pay_source="P.B.T.C."; }
 out.payroll_items=extractZucchettiPayrollItems(text);
 return out;
}
function fullDate(line){
 const s=String(line||"").replace(/\s*([/.])\s*/g,"$1").replace(/\s*-\s*/g,"-");
 let m=s.match(/\b(\d{1,2})[/. -](\d{1,2})[/. -](\d{2}|\d{4})\b/);
 if(!m)m=s.match(/\b(\d{1,2})\s+(\d{1,2})\s+(\d{2}|\d{4})\b/);
 if(m){const d=+m[1],mo=+m[2],rawYear=+m[3],y=m[3].length===2?(rawYear>=70?1900+rawYear:2000+rawYear):rawYear,dt=new Date(y,mo-1,d);if(dt.getFullYear()===y&&dt.getMonth()===mo-1&&dt.getDate()===d)return y+"-"+String(mo).padStart(2,"0")+"-"+String(d).padStart(2,"0")}
 m=s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);if(m){const d=+m[3],mo=+m[2],y=+m[1],dt=new Date(y,mo-1,d);if(dt.getFullYear()===y&&dt.getMonth()===mo-1&&dt.getDate()===d)return m[0]}return "";
}
function parseSecurpolServiceRows(text){
 const raw=String(text||"");
 if(!/SECURPOL\s+PUGLIA|GPG\s*[-–]\s*SECURPOL|STAMPA\s+DEI\s+SERVIZI/i.test(raw))return [];
 const lines=raw.replace(/\r/g,"\n").split("\n"),out=[],seen=new Set();
 const datePattern=/^\s*(\d{1,2}[/. -]\d{1,2}[/. -](?:\d{2}|\d{4}))\s*(?:(?:LUN|MAR|MER|GIO|VEN|SAB|DOM)\b)?/i;
 const timePattern=/([01]?\d|2[0-3])\s*[:,.]\s*([0-5]\d)/g;
 let currentDate="";
 for(const rawLine of lines){
  const line=rawLine.replace(/^\s*(?:RIGA|Riga)\s+\d+\s*:\s*/i,"").replace(/\s*\|\s*/g," ").replace(/@-?\d+(?:\.\d+)?:/g," ").replace(/\s+/g," ").trim();
  if(!line)continue;
  const dateMatch=line.match(datePattern);
  let serviceText=line;
  if(dateMatch){currentDate=fullDate(dateMatch[1]);serviceText=line.slice(dateMatch[0].length).trim();}
  if(!currentDate||/\bRIPOSO\s+COMPENSATIVO\b/i.test(serviceText))continue;
  timePattern.lastIndex=0;
  const times=[...serviceText.matchAll(timePattern)];
  if(times.length!==2)continue;
  const last=times[1],after=serviceText.slice(last.index+last[0].length).trim();
  if(!after)continue;
  const start=String(times[0][1]).padStart(2,"0")+":"+times[0][2],end=String(times[1][1]).padStart(2,"0")+":"+times[1][2];
  const normalized=after.replace(/\s+/g," ").trim();
  const serviceMatch=normalized.match(/^(VIGILANZA\s+FISSA|VIGILANZA\s+ARMATA|SERVIZI\s+FIDUCIARI|PORTIERATO)\b\s*/i);
  const serviceType=serviceMatch?serviceMatch[1].toUpperCase():"";
  let remainder=serviceMatch?normalized.slice(serviceMatch[0].length).trim():normalized;
  const clientMatch=remainder.match(/^(AOUC\s+POLICLINICO\s+BARI|POLICLINICO\s+DI\s+BARI)\b\s*/i);
  const client=clientMatch?clientMatch[1].replace(/\s+/g," ").toUpperCase():"";
  const objective=clientMatch?remainder.slice(clientMatch[0].length).trim():remainder;
  const post=[serviceType,client,objective].filter(Boolean).join(" — ").slice(0,240);
  if(!post)continue;
  const item={date:currentDate,type:"turno",post,start_time:start,end_time:end,service_type:serviceType,client,objective:objective.slice(0,180),source_layout:"securpol-v5-service-print",piantonamento:false,notturno:end<start,ore:0};
  const key=[currentDate,start,end,post.toLocaleLowerCase("it")].join("|");
  if(!seen.has(key)){seen.add(key);out.push(item);}
 }
 return out;
}

function parseG4ServiceRows(text){
 const raw=String(text||"");
 if(!/G4\s+VIGILANZA\s+S\.?P\.?A\.?|PROGRAMMA\s+ORDINE\s+DI\s+SERVIZIO/i.test(raw))return [];
 const lines=raw.replace(/\r/g,"\n").split("\n"),out=[],seen=new Set();
 const period=raw.match(/\bDAL\s+(\d{1,2}[/. -]\d{1,2}[/. -]\d{4})\s+AL\s+(\d{1,2}[/. -]\d{1,2}[/. -]\d{4})\b/i);
 const startPeriod=period?fullDate(period[1]):"";
 if(!startPeriod)return [];
 const y=+startPeriod.slice(0,4),m=+startPeriod.slice(5,7);
 const dayMap={dom:0,lun:1,mar:2,mer:3,gio:4,ven:5,sab:6};
 const re=/^\s*(\d{1,2})\s+(lun|mar|mer|gio|ven|sab|dom)\s+([01]?\d|2[0-3])[:.,]([0-5]\d)\s+([01]?\d|2[0-3])[:.,]([0-5]\d)\s+(.+?)\s*$/i;
 for(const rawLine of lines){
  const line=rawLine.replace(/^\s*(?:RIGA|Riga)\s+\d+\s*:\s*/i,"").replace(/\s*\|\s*/g," ").replace(/@-?\d+(?:\.\d+)?:/g," ").replace(/\s+/g," ").trim();
  if(!line||/RIPOSO\s+SEMPLICE/i.test(line))continue;
  const match=line.match(re);if(!match)continue;
  const day=+match[1],weekday=match[2].toLowerCase(),dateObj=new Date(Date.UTC(y,m-1,day));
  if(dateObj.getUTCFullYear()!==y||dateObj.getUTCMonth()!==m-1||dateObj.getUTCDate()!==day||dateObj.getUTCDay()!==dayMap[weekday])continue;
  const date=y+"-"+String(m).padStart(2,"0")+"-"+String(day).padStart(2,"0");
  let place=match[7].replace(/\s+\d{1,2},\d{2}\s*$/,"").trim();
  if(!place)continue;
  const start=String(match[3]).padStart(2,"0")+":"+match[4],end=String(match[5]).padStart(2,"0")+":"+match[6];
  const item={date,type:"turno",post:place.slice(0,240),start_time:start,end_time:end,source_layout:"g4-vigilanza-service-order",piantonamento:false,notturno:end<start,ore:0};
  const key=[date,start,end,place.toLocaleLowerCase("it")].join("|");if(!seen.has(key)){seen.add(key);out.push(item)}
 }
 return out;
}

function parseAttendanceMarkers(text){
 // Lo statino presenze è una fonte distinta dai turni programmati.
 // Importa soltanto causali esplicite associate alla data sulla stessa riga:
 // non deduce riposi o assenze dai giorni senza turno.
 const out=[],seen=new Set();
 const dateAtStart=/^\s*(\d{1,2}[/. -]\d{1,2}[/. -](?:\d{2}|\d{4})|\d{4}-\d{2}-\d{2})\b/;
 for(const rawLine of String(text||"").replace(/\r/g,"\n").split("\n")){
  let line=rawLine.replace(/^\s*(?:RIGA|Riga)\s+\d+\s*:\s*/i,"").trim();
  if(!line)continue;
  // Rimuove le sole etichette geometriche OCR, mantenendo il testo della cella.
  line=line.replace(/@-?\d+(?:\.\d+)?:\s*/g," ").replace(/\s*\|\s*/g," ").replace(/\s+/g," ").trim();
  const dateMatch=line.match(dateAtStart);
  if(!dateMatch)continue;
  const date=fullDate(dateMatch[1]);if(!date)continue;
  const detail=line.slice(dateMatch[0].length).trim(),label=norm(detail);
  if(!label||/\b(?:riposo\s+non\s+goduto|riposo\s+lavorato|permesso\s+lavorato)\b/.test(label))continue;
  let type="";
  if(/\briposo\s+compensativo\b/.test(label))type="riposo_compensativo";
  else if(/\briposo\b/.test(label))type="riposo";
  else if(/\bferie(?:\s+godut[ei])?\b/.test(label))type="ferie";
  else if(/\bpermess[oi]\b/.test(label))type="permesso";
  else if(/\bmalattia\b/.test(label))type="malattia";
  if(!type)continue;
  // Una riga di causale non deve contenere orari di servizio: in quel caso
  // resta responsabilità del parser turni, non del parser presenze.
  if((detail.match(/\b(?:[01]?\d|2[0-3])\s*[:,.]\s*[0-5]\d\b/g)||[]).length>=2)continue;
  let ore=0;
  if(type==="permesso"){
   const duration=detail.match(/(?:\bore?\s*[:=]?\s*)(\d{1,2}(?:[,.]\d{1,2})?)|\b(\d{1,2}(?:[,.]\d{1,2})?)\s*ore?\b/i);
   if(duration)ore=italianNumber(duration[1]||duration[2])||0;
   if(ore<0||ore>24)ore=0;
  }
  const item={date,type,post:"",start_time:"",end_time:"",ore,source_layout:"securpol-attendance-statino"};
  const key=[date,type,ore].join("|");if(!seen.has(key)){seen.add(key);out.push(item)}
 }
 return out;
}

function parseTurns(text){
 if(ocrLearningAvailable&&ocrLearning.applyEnabled)text=ocrLearning.applyAliases(text,"turns");
 // Turni: nessuna etichetta appresa può trasformare note/flag in campi calendario.
 const out=[],seen=new Set(),dateRe=/\b(?:\d{1,2}[/. -]\d{1,2}[/. -](?:\d{2}|\d{4})|\d{4}-\d{2}-\d{2})\b/g;
 // Modello Securpol V5: le righe servizio senza data ereditano il giorno precedente.
 for(const item of parseSecurpolServiceRows(text)){
  const key=[item.date,item.start_time,item.end_time,norm(item.post)].join("|");
  if(!seen.has(key)){seen.add(key);out.push(item)}
 }
 for(const item of parseG4ServiceRows(text)){const key=[item.date,item.start_time,item.end_time,norm(item.post)].join("|");if(!seen.has(key)){seen.add(key);out.push(item)}}
 const timeRe=new RegExp(SHIFT_SHEET_LAYOUT.timePattern,"g");
 const lines=String(text||"").replace(/\r/g,"\n").split("\n");let currentDate="",periodStart="",periodEnd="";
 // Map only explicitly labelled PDF table columns when OCR word coordinates exist.
 // Text outside the date, time and workstation columns is never used as a shift field.
 let geoHeader=null,geoTable=false,geoCurrentDate="",geoPending={date:"",times:[],start:"",end:"",post:[],rows:0};
 const buildGeoHeader=(tokens,joined)=>{
  const classifyHeader=label=>{
   const value=norm(label);
   if(/^(?:data|giorno|date|data turno|giorno turno)$/.test(value))return "date";
   if(/^(?:inizio|dalle|da|ora inizio|ora da|ora dalle|inizio turno|inizio servizio|dalle ore)$/.test(value))return "start";
   if(/^(?:fine|alle|a|ora fine|ora a|ora alle|fine turno|fine servizio|alle ore)$/.test(value))return "end";
   if(/^(?:orario|ora|fascia|orario turno|fascia oraria|orario di servizio)$/.test(value))return "time";
   if(/^(?:postazione|postazione di lavoro|post|sede|sede operativa|sede di servizio|sede di lavoro|obiettivo|servizio|localita|localita di servizio|luogo|luogo di lavoro|luogo servizio|ubicazione|sito|sito operativo|presidio|impianto|struttura|reparto|posto di servizio|luogo di servizio|punto di servizio)$/.test(value))return "post";
   if(value==="cliente")return "client";
   return null;
  };
  const columns=[],consumed=new Set();
  for(let i=0;i<tokens.length;i++){
   if(consumed.has(i))continue;
   let match=null;
   for(let width=Math.min(3,tokens.length-i);width>=2;width--){
    const group=tokens.slice(i,i+width);
    if(group.some((_,offset)=>consumed.has(i+offset)))continue;
    const key=classifyHeader(group.map(x=>x.text).join(" "));
    if(key){match={width,key,x:group.reduce((sum,x)=>sum+x.x,0)/group.length};break}
   }
   if(match){
    columns.push({x:match.x,key:match.key});
    for(let j=0;j<match.width;j++)consumed.add(i+j);
   }else{
    columns.push({x:tokens[i].x,key:classifyHeader(tokens[i].text)});
    consumed.add(i);
   }
  }
  columns.sort((a,b)=>a.x-b.x);
  const known=columns.filter(c=>c.key);
  const counts=known.reduce((acc,c)=>(acc[c.key]=(acc[c.key]||0)+1,acc),{});
  const date=known.find(c=>c.key==="date"),start=known.find(c=>c.key==="start"),end=known.find(c=>c.key==="end"),time=known.find(c=>c.key==="time"),post=known.find(c=>c.key==="post")||known.find(c=>c.key==="client");
  const duplicate=Object.values(counts).some(count=>count>1);
  const hasDate=known.some(c=>c.key==="date"),hasTime=known.some(c=>["time","start","end"].includes(c.key)),hasPost=known.some(c=>c.key==="post");
  const headerLike=hasDate&&hasTime&&(hasPost||known.length>=3);
  if(duplicate||!(time||(start&&end))||!post||!(date||/\bdata\b|\bgiorno\b/.test(joined)))return headerLike?{invalid:true}:null;
  return {columns,dateX:date?.x??null,timeX:time?.x??null,startX:start?.x??null,endX:end?.x??null,postX:post.x};
 };
 for(const raw of lines){
  const line=raw.replace(/^\s*(?:RIGA|Riga)\s+\d+\s*:\s*/i,"").trim();
  if(!line)continue;
  const tokens=line.split("|").map(cell=>{const m=cell.trim().match(/^@(-?\d+):\s*(.*)$/);return m?{x:Number(m[1]),text:m[2].trim()}:null}).filter(Boolean);
  if(!tokens.length)continue;
  const joined=norm(tokens.map(t=>t.text).join(" "));
  if(!geoHeader){
   const candidate=buildGeoHeader(tokens,joined);
   if(candidate?.invalid){geoCurrentDate="";geoPending={date:"",times:[],start:"",end:"",post:[],rows:0};geoTable=true;continue}
   if(candidate){geoHeader=candidate;geoTable=true}
   continue;
  }
  // I PDF multipagina ripetono spesso l'intestazione a ogni pagina.
  // Non lasciare che una data unita della pagina precedente attraversi
  // una nuova intestazione: il nuovo blocco deve fornire una data propria.
  const repeatedHeader=norm(tokens.map(t=>t.text).join(" "));
  // Una nuova intestazione esplicita sostituisce sempre la geometria precedente:
  // tabelle successive possono cambiare ordine o larghezza delle colonne.
  const nextGeoHeader=buildGeoHeader(tokens,repeatedHeader);
  if(nextGeoHeader?.invalid){
   // Un'intestazione riconoscibile ma ambigua interrompe il blocco: non
   // riutilizzare geometria o data della tabella precedente.
   geoHeader=null;
   geoCurrentDate="";
   geoPending={date:"",times:[],start:"",end:"",post:[],rows:0};
   continue;
  }
  if(nextGeoHeader){
   geoHeader=nextGeoHeader;
   geoCurrentDate="";
   geoPending={date:"",times:[],start:"",end:"",post:[],rows:0};
   continue;
  }
  // Associa ogni parola alla colonna fisica più vicina, incluse le colonne
  // non consentite. Le colonne sconosciute vengono scartate, mai riversate
  // nella colonna consentita più vicina (es. Note/Totale -> Postazione).
  const headers=geoHeader.columns;
  const cells={date:[],time:[],start:[],end:[],post:[],client:[]};
  for(const token of tokens){
   let best=null,distance=Infinity,ambiguous=false;
   for(const header of headers){
    const d=Math.abs(token.x-header.x);
    if(d<distance){best=header;distance=d;ambiguous=false}
    else if(d===distance&&best&&header.key!==best.key){ambiguous=true}
   }
   // A nearest-header match alone is insufficient: if an OCR column heading
   // was missed, distant notes can otherwise spill into the final Post column.
   // Bound each token to half the gap to its nearest neighboring header, with
   // a small allowance for OCR word-box offsets. Unknown headers remain fences.
   const neighborGaps=headers.filter(header=>header!==best).map(header=>Math.abs(header.x-best?.x)).filter(gap=>gap>0);
   const maxDistance=neighborGaps.length?Math.min(...neighborGaps)/2+24:0;
   if(best&&!ambiguous&&distance<=maxDistance&&best.key&&Object.prototype.hasOwnProperty.call(cells,best.key))cells[best.key].push(token.text);
  }
  const dateCell=cells.date.join(" "),timeCell=cells.time.join(" "),startCell=cells.start.join(" "),endCell=cells.end.join(" "),postCell=(cells.post.length?cells.post:cells.client).join(" ").trim();
  dateRe.lastIndex=0;
  const rawDatesInCell=[...dateCell.matchAll(dateRe)];
  const datesInCell=rawDatesInCell.filter(match=>fullDate(match[0]));
  if(rawDatesInCell.length!==datesInCell.length||datesInCell.length>1){
   // Una data esplicita non valida o multipla interrompe anche la data unita.
   geoCurrentDate="";
   geoPending={date:"",times:[],start:"",end:"",post:[],rows:0};
   continue;
  }
  const parsedDate=fullDate(dateCell)||(!geoHeader.dateX?fullDate(line):"");
  // Nei PDF le date possono essere celle unite e gli altri campi andare a capo:
  // ricomponi soltanto celle delle colonne autorizzate in un gruppo breve e contiguo.
  if(parsedDate){
   if(parsedDate!==geoCurrentDate)geoPending={date:parsedDate,times:[],start:"",end:"",post:[],rows:0};
   geoCurrentDate=parsedDate;
  }
  const date=parsedDate||geoCurrentDate;
  if(!geoPending.date||geoPending.date!==date)geoPending={date,times:[],start:"",end:"",post:[],rows:0};
  geoPending.rows++;
  const times=[...timeCell.matchAll(timeRe)],starts=[...startCell.matchAll(timeRe)],ends=[...endCell.matchAll(timeRe)];
  // Una cella orario può contenere più intervalli nella stessa giornata:
  // 06:00 14:00 14:00 18:00 rappresenta due turni, non un turno unico.
  if(times.length>=2)geoPending.times=times;
  else if(times.length===1)geoPending.times.push(times[0]);
  if(starts.length)geoPending.start=starts[0];
  if(ends.length)geoPending.end=ends[0];
  if(postCell)geoPending.post.push(postCell);
  const pairs=geoPending.times.length>=2
   ?Array.from({length:Math.floor(geoPending.times.length/2)},(_,index)=>geoPending.times.slice(index*2,index*2+2))
   :geoPending.start&&geoPending.end?[[geoPending.start,geoPending.end]]:[];
  const post=geoPending.post.join(" ").replace(/\s+/g," ").trim();
  if(date&&pairs.length&&post){
   for(const pair of pairs){
    const start=String(pair[0][1]).padStart(2,"0")+":"+pair[0][2],end=String(pair[1][1]).padStart(2,"0")+":"+pair[1][2];
    const item={date,type:"turno",post:post.slice(0,120),start_time:start,end_time:end,piantonamento:false,notturno:false,ore:0};
    const key=[date,"turno",start,end,norm(post)].join("|");if(!seen.has(key)){seen.add(key);out.push(item)}
   }
   geoPending={date,times:[],start:"",end:"",post:[],rows:0};
  }else if(geoPending.rows>=4){
   // Non trascinare frammenti incompleti sulla riga/turno successivo.
   geoPending={date,times:[],start:"",end:"",post:[],rows:0};
  }
 }
 // Unisci i turni geometrici verificati con quelli recuperabili dal testo OCR
 // lineare (solo se la postazione è esplicitamente etichettata). Non fermarti
 // al primo motore: una tabella può essere letta solo parzialmente da un OCR.
 const addShift=(date,segment,start,end,postRaw)=>{
  // Residual row text is not proof of a Postazione column: accept only an explicit label.
  const labelled=String(postRaw||"").match(/(?:^|[\s|;])(?:POSTAZIONE|POSTO\s+DI\s+SERVIZIO|LUOGO\s+DI\s+SERVIZIO|PUNTO\s+DI\s+SERVIZIO|SEDE\s+OPERATIVA|LOCALIT[ÀA]|UBICAZIONE|PRESIDIO|IMPIANTO|CLIENTE|OBIETTIVO|SERVIZIO|SEDE|LUOGO|SITO|POST)\s*[:=]\s*([^|;]*?)(?=\b(?:NOTA|NOTE|MESSAGGIO|INFO|TOTALE|ATTIVITA|ATTIVITÀ|MANSIONE)\s*:|[|;]|$)/i);
  const post=labelled?labelled[1].replace(/\s+/g," ").trim().slice(0,120):"";
  const x={date,type:"turno",post,start_time:start,end_time:end,piantonamento:false,notturno:false,ore:0};
  const key=[date,"turno",start,end,norm(post)].join("|");if(!seen.has(key)){seen.add(key);out.push(x)}
 };
 for(const raw of lines){
  const line=raw.replace(/^\s*(?:RIGA|Riga)\s+\d+\s*:\s*/i,"").trim();if(!line)continue;
  // Le righe con coordinate appartengono al parser geometrico: non rileggerle
  // come testo libero, perché potrebbero generare turni duplicati senza postazione.
  if(/@-?\d+\s*:/.test(line))continue;
  const period=line.match(/\bDAL\s+(\d{1,2}[/. -]\d{1,2}[/. -]\d{2,4})\s+AL\s+(\d{1,2}[/. -]\d{1,2}[/. -]\d{2,4})\b/i);if(period){periodStart=fullDate(period[1]);periodEnd=fullDate(period[2]);if(!periodStart||!periodEnd||periodEnd<periodStart){periodStart="";periodEnd=""}currentDate="";continue}
  dateRe.lastIndex=0;const found=[],rawDates=[];let dm;while((dm=dateRe.exec(line))!==null){rawDates.push(dm[0]);const d=fullDate(dm[0]);if(d)found.push({date:d,end:dm.index+dm[0].length})}
  let segment=line;
  if(rawDates.length!==found.length||found.length>1){
   // Una data esplicita non valida o multipla rende ambigua la riga.
   // Non ereditare il contesto precedente nelle righe orarie successive.
   currentDate="";
   periodStart="";
   periodEnd="";
   continue;
  }
  if(found.length===1){currentDate=found[0].date;if(periodStart&&periodEnd&&(currentDate<periodStart||currentDate>periodEnd)){periodStart="";periodEnd=""}segment=line.slice(found[0].end)}
  else{const day=line.match(/^\s*(\d{1,2})\s+(domenica|dom|luned[iì]|lun|marted[iì]|mar|mercoled[iì]|mer|gioved[iì]|gio|venerd[iì]|ven|sabato|sab)(?=\s|$)/iu);if(day){if(!periodStart||!periodEnd){currentDate="";continue}const d=+day[1],weekday=({dom:0,domenica:0,lun:1,lunedi:1,"lunedì":1,mar:2,martedi:2,"martedì":2,mer:3,mercoledi:3,"mercoledì":3,gio:4,giovedi:4,"giovedì":4,ven:5,venerdi:5,"venerdì":5,sab:6,sabato:6})[day[2].toLowerCase()],start=new Date(periodStart+"T00:00:00Z"),end=new Date(periodEnd+"T00:00:00Z"),candidates=[];for(let y=start.getUTCFullYear(),m=start.getUTCMonth();y<end.getUTCFullYear()||(y===end.getUTCFullYear()&&m<=end.getUTCMonth());){const dt=new Date(Date.UTC(y,m,d));if(dt.getUTCDate()===d&&dt>=start&&dt<=end&&dt.getUTCDay()===weekday)candidates.push(dt);m++;if(m>11){m=0;y++}}if(candidates.length===1&&start.getUTCFullYear()===end.getUTCFullYear()&&start.getUTCMonth()===end.getUTCMonth()){const dt=candidates[0];currentDate=dt.toISOString().slice(0,10);segment=line.replace(day[0],"")}else{currentDate="";continue}}}
  if(!currentDate||!segment.trim())continue;
  const matches=[...segment.matchAll(timeRe)];
  if(matches.length>=2){const sharedPost=segment.replace(timeRe," ").replace(/\s+/g," ").trim();for(let i=0;i+1<matches.length;i+=2){const a=matches[i],b=matches[i+1],next=matches[i+2],start=String(a[1]).padStart(2,"0")+":"+a[2],end=String(b[1]).padStart(2,"0")+":"+b[2],localPost=segment.slice(b.index+b[0].length,next?next.index:segment.length);addShift(currentDate,segment,start,end,localPost.trim()?localPost:sharedPost)}continue}
 }
 // Aggiungi le causali esplicite dello statino senza inferire giorni vuoti.
 for(const item of parseAttendanceMarkers(text)){
  const key=[item.date,item.type,item.ore||0].join("|");
  if(!seen.has(key)){seen.add(key);out.push(item)}
 }
 return out;
}
function parseTraining(text){
 if(ocrLearningAvailable&&ocrLearning.applyEnabled)text=ocrLearning.applyAliases(text,"training");
 const lines=String(text||"").split(/\r?\n/).map(x=>x.replace(/^RIGA \d+:\s*/i,"").replace(/^Riga \d+:\s*/i,"").trim()).filter(Boolean);
 const dateLines=lines.map(x=>({line:x,date:fullDate(x)})).filter(x=>x.date);
 const expiryLine=lines.find(x=>/scadenz|valido fino|da rinnovare|validita fino/i.test(norm(x)))||"";
 const expiry=fullDate(expiryLine);
 const dateEntry=dateLines.find(x=>x.line!==expiryLine)||dateLines[0];
 const date=dateEntry?.date||"";
 const titleLine=lines.find(x=>/corso|formazione|attestato|aggiornamento|addestramento|abilitazione/i.test(norm(x)))||"";
 const title=titleLine.replace(/^(.*?)(corso|formazione|attestato|aggiornamento|addestramento|abilitazione)\s*[:\-]?/i,"$2 ").trim().slice(0,140);
 const providerLine=lines.find(x=>/ente|organizzat|azienda|formatore|istituto/i.test(norm(x)))||"";
 const provider=providerLine.replace(/^.*?(ente|organizzatore|azienda|formatore|istituto)\s*[:\-]?/i,"").slice(0,100);
 const all=lines.join(" "),hm=all.match(/(\d+(?:[,.]\d+)?)\s*(?:ore|h\b)/i);
 const normalizedTitle=ocrLearning.normalizeWrittenValue("text",title||(/formazione/.test(norm(all))?"Formazione":""));
 const normalizedProvider=ocrLearning.normalizeWrittenValue("text",provider);
 return{title:normalizedTitle,provider:normalizedProvider,date:ocrLearning.normalizeWrittenValue("date",date),expiry:ocrLearning.normalizeWrittenValue("date",expiry),hours:hm?italianNumber(hm[1]):null};
}
const documentPipeline=createLocalDocumentPipeline({
 parsePayroll:(text,fields,aliases)=>parsePayslip(text,fields,aliases),
 parseShifts:text=>parseTurns(text)
});

async function redactPageImage(blob){
 if(!(blob instanceof Blob)||!blob.size)throw new Error("Pagina immagine non valida.");
 const PaddleOCR=await loadPaddleOCR(),bitmap=await createImageBitmap(blob),canvas=document.createElement("canvas");
 canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext("2d",{alpha:false});
 if(!ctx){bitmap.close?.();throw new Error("Canvas privacy non disponibile.");}
 ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0);bitmap.close?.();
 if(typeof window.BarcodeDetector!=="function")throw new Error("Rilevamento QR/barcode non supportato: invio Gemini bloccato.");
 let formats=[];try{formats=await window.BarcodeDetector.getSupportedFormats()}catch{}
 const wanted=["qr_code","code_128","code_39","code_93","codabar","ean_13","ean_8","itf","upc_a","upc_e","pdf417","data_matrix","aztec"],supported=wanted.filter(x=>formats.includes(x));
 if(!supported.includes("qr_code")||!supported.some(x=>x!=="qr_code"))throw new Error("Rilevamento QR/barcode incompleto: invio Gemini bloccato.");
 const detector=new window.BarcodeDetector({formats:supported}),codes=await detector.detect(canvas),rects=[
  {x:0,y:0,w:canvas.width,h:Math.ceil(canvas.height*.16)},
  {x:0,y:Math.floor(canvas.height*.92),w:canvas.width,h:Math.ceil(canvas.height*.08)}
 ];
 for(const code of codes||[]){const b=code.boundingBox;if(b)rects.push({x:b.x,y:b.y,w:b.width,h:b.height});}
 const result=(await PaddleOCR.predict(blob))?.[0],items=(result?.items||[]).filter(x=>String(x?.text||"").trim()).map(x=>{
  const pts=(Array.isArray(x.poly)?x.poly:[]).map(p=>Array.isArray(p)?{x:Number(p[0]),y:Number(p[1])}:{x:Number(p?.x),y:Number(p?.y)}).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
  if(pts.length<3)return null;const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
  return{text:String(x.text).trim(),x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)};
 }).filter(Boolean);
 if(!items.length)throw new Error("OCR con coordinate non disponibile: invio Gemini bloccato.");
 const sensitive=/\b(?:nome(?:\s+e\s+cognome)?|cognome|nominativo|dipendente|lavoratore|matricola|codice\s*fiscale|cod\.?\s*fisc\.?|c\.f\.?|iban|coordinate\s+bancarie|indirizzo|residenza|domicilio|telefono|cellulare|email|e-mail|pec|firma|firmato|nato\s+a|data\s+di\s+nascita)\b/i;
 const direct=/\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-EHLMPRST][0-9]{2}[A-Z][0-9]{3}[A-Z]\b|\bIT\d{2}[A-Z]\d{10}[A-Z0-9]{12}\b|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\b(?:\+39\s*)?(?:3\d{2}[ .-]?\d{6,7}|0\d{1,3}[ .-]?\d{5,8})\b/i;
 const rows=[];
 for(const item of items.sort((a,b)=>(a.y0+a.y1)-(b.y0+b.y1)||a.x0-b.x0)){
  const cy=(item.y0+item.y1)/2;let row=rows.find(r=>Math.abs(r.cy-cy)<=Math.max(5,Math.min(18,(r.y1-r.y0+item.y1-item.y0)*.35)));
  if(!row){row={cy,y0:item.y0,y1:item.y1,items:[]};rows.push(row);}
  row.items.push(item);row.y0=Math.min(row.y0,item.y0);row.y1=Math.max(row.y1,item.y1);row.cy=(row.y0+row.y1)/2;
 }
 const markRow=row=>{const xs=row.items.map(x=>x.x0),xe=row.items.map(x=>x.x1);rects.push({x:Math.min(...xs),y:row.y0,w:Math.max(...xe)-Math.min(...xs),h:row.y1-row.y0});};
 for(let i=0;i<rows.length;i++){
  const row=rows[i],line=row.items.sort((a,b)=>a.x0-b.x0).map(x=>x.text).join(" ");
  if(sensitive.test(line)||direct.test(line)||direct.test(line.replace(/[\s.-]/g,""))||/\b(?:via|viale|piazza|corso|strada)\s+[A-ZÀ-Ü]/i.test(line)){
   markRow(row);
   if(/^\s*(?:nome|cognome|nominativo|matricola|codice\s*fiscale|cod\.?\s*fisc\.?|iban|indirizzo|residenza|domicilio|telefono|cellulare|email|pec|firma)\s*[:#-]?\s*$/i.test(line)&&rows[i+1])markRow(rows[i+1]);
  }
 }
 for(const row of rows)if(row.y0<canvas.height*.38){
  const line=row.items.map(x=>x.text).join(" ").trim(),words=line.split(/\s+/);
  const upperName=/^[A-ZÀ-Ü][A-ZÀ-Ü'’-]{1,}(?:\s+[A-ZÀ-Ü][A-ZÀ-Ü'’-]{1,}){1,3}$/.test(line);
  const titleName=words.length>=2&&words.length<=4&&words.every(w=>/^[A-ZÀ-Ü][a-zà-ü'’-]{1,}$/.test(w))&&!/^(?:G4|Securpol|Vigilanza|Privata|Servizi|Sicurezza|Security|CCNL|Periodo|Competenze|Cedolino|Mese|Importi|Totale|Data|Lavoro|Paga|Base|Ore|Orario|Contratto|Inps|Irpef)$/i.test(words[0]);
  if(upperName||titleName)markRow(row);
 }
 const pad=Math.max(5,Math.round(canvas.width*.004));ctx.fillStyle="#000";
 for(const r of rects){const x=Math.max(0,Math.floor(r.x)-pad),y=Math.max(0,Math.floor(r.y)-pad),w=Math.min(canvas.width-x,Math.ceil(r.w)+pad*2),h=Math.min(canvas.height-y,Math.ceil(r.h)+pad*2);if(w>0&&h>0)ctx.fillRect(x,y,w,h);}
 const safeBlob=await new Promise((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(new Error("Impossibile appiattire la copia oscurata.")),"image/png"));
 if(!safeBlob?.size)throw new Error("Copia oscurata vuota.");
 const check=(await PaddleOCR.predict(safeBlob))?.[0],checkText=rowsFromPaddle(check?.items,false);
 if(checkText.length<20||sensitive.test(checkText)||direct.test(checkText)||direct.test(checkText.replace(/[\s.-]/g,"")))throw new Error("La verifica OCR ha ancora rilevato dati personali o testo insufficiente.");
 const checkBitmap=await createImageBitmap(safeBlob),verifyCanvas=document.createElement("canvas");
 verifyCanvas.width=checkBitmap.width;verifyCanvas.height=checkBitmap.height;const vctx=verifyCanvas.getContext("2d",{alpha:false});
 vctx.drawImage(checkBitmap,0,0);checkBitmap.close?.();const remaining=await detector.detect(verifyCanvas);
 verifyCanvas.width=1;verifyCanvas.height=1;if(remaining?.length)throw new Error("La verifica ha rilevato ancora un QR o barcode.");
 canvas.width=1;canvas.height=1;return{blob:safeBlob,mimeType:"image/png",verified:true,redactedRegions:rects.length,text:checkText};
}

window.LocalDocAI={
 ensureReady:ensureLocalAIReady,
 parseDocument:(kind,text,fields,aliases)=>documentPipeline.extract(kind,text,fields,aliases),
 ocrImages,ocrPayslipImages,ocrDocumentImages,redactPageImage,parsePayslip,findPayrollLabelCandidates,parseTurns,parseTraining,
 learning:{
  referenceArchive:()=>OCR_REFERENCE_ARCHIVE,
  available:()=>ocrLearningAvailable,
  list:kind=>ocrLearningAvailable?ocrLearning.list(kind):[],
  addAlias:input=>ocrLearningAvailable?ocrLearning.addAlias(input):Promise.reject(new Error("Archivio apprendimento non disponibile")),
  learnFromDocument:(kind,text)=>ocrLearningAvailable?ocrLearning.learnFromDocument(kind,text):Promise.resolve(0),
  recordConfirmedAliases:(kind,aliases)=>ocrLearningAvailable?ocrLearning.recordConfirmedAliases(kind,aliases):Promise.resolve(0),
  removeAlias:id=>ocrLearningAvailable?ocrLearning.removeAlias(id):Promise.reject(new Error("Archivio apprendimento non disponibile")),
  clear:()=>ocrLearningAvailable?ocrLearning.clear():Promise.reject(new Error("Archivio apprendimento non disponibile")),
  setApplyEnabled:value=>ocrLearningAvailable&&ocrLearning.setApplyEnabled(value),
  normalizeWrittenValue:(type,value)=>ocrLearning.normalizeWrittenValue(type,value)
 }
};
function mountLocalLearningUI(){
 const anchor=document.getElementById("aistat");
 if(!anchor||document.getElementById("ocrLearningPanel"))return;
 const panel=document.createElement("details");panel.id="ocrLearningPanel";panel.className="upc";panel.style.marginTop="10px";
 const summary=document.createElement("summary");summary.textContent="Apprendimento automatico locale";panel.append(summary);
 const intro=document.createElement("p");intro.className="hint";
 intro.textContent="Memorizza soltanto etichette generiche confermate dopo un’importazione. Non salva PDF, immagini, testo OCR, nomi, date, importi o codici personali. Le etichette confermate aiutano le letture successive anche senza Gemini.";
 panel.append(intro);
 const status=document.createElement("p");status.className="hint";status.setAttribute("role","status");panel.append(status);
 const rules=document.createElement("div");panel.append(rules);
 const render=()=>{
  rules.replaceChildren();
  if(!ocrLearningAvailable){status.textContent="Archivio locale non disponibile: apprendimento disattivato.";return}
  const all=ocrLearning.list();
  status.textContent="Apprendimento automatico attivo · "+all.length+" etichette generiche memorizzate su questo dispositivo.";
  if(!all.length){const empty=document.createElement("p");empty.className="hint";empty.textContent="Nessuna etichetta confermata ancora. Le regole verranno aggiunte solo dopo una lettura assistita confermata.";rules.append(empty);return}
  for(const rule of all.slice(-30)){const row=document.createElement("p");row.className="hint";row.textContent=rule.alias+" → "+rule.field;rules.append(row)}
 };
 const clear=document.createElement("button");clear.type="button";clear.textContent="Cancella regole apprese";clear.className="ic";
 clear.addEventListener("click",async()=>{if(!confirm("Cancellare le sole etichette generiche apprese su questo dispositivo?"))return;try{await ocrLearning.clear();render()}catch{status.textContent="Non sono riuscito a cancellare le regole locali."}});
 panel.append(clear);anchor.parentElement?.after(panel);render();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mountLocalLearningUI,{once:true});
else mountLocalLearningUI();

