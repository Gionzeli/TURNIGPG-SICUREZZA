// Estrazione prudente dei dati per il confronto cedolino/turni.
// Supporta testo PDF.js e righe PaddleOCR con coordinate "@x:".
// Non interpreta codici di posizione OCR, importi economici o ore contrattuali come ore lavorate.
const MONTHS={gennaio:"01",febbraio:"02",marzo:"03",aprile:"04",maggio:"05",giugno:"06",luglio:"07",agosto:"08",settembre:"09",ottobre:"10",novembre:"11",dicembre:"12"};
function normalizeLines(input){
 return String(input||"").slice(0,120000).split(/\r?\n/)
  .map(line=>line.replace(/\u00a0/g," ").replace(/@\s*\d{1,5}\s*:/g," ").replace(/^\s*(?:PAGINA|PAG\.)\s*\d+\s*:?/i," ").replace(/^\s*RIGA\s*\d+\s*:?/i," ").replace(/\s*\|\s*/g," ").replace(/\s+/g," ").trim())
  .filter(Boolean);
}
function numberFrom(raw){
 let s=String(raw||"").replace(/\s|€/g,"").trim();
 if(s.includes(",")&&s.includes("."))s=s.replace(/\./g,"").replace(",",".");
 else if(s.includes(","))s=s.replace(",",".");
 const n=Number(s);
 return Number.isFinite(n)&&n>=0&&n<=744?n:null;
}
function monthFrom(lines){
 for(const line of lines){
  if(!/(?:periodo\s+paga|mese\s+retribuito|competenza|mese\s+di\s+riferimento|periodo\s+retributivo)/i.test(line))continue;
  const numeric=line.match(/\b(0?[1-9]|1[0-2])[/. -](20\d{2})\b|\b(20\d{2})[/. -](0?[1-9]|1[0-2])\b/);
  if(numeric)return numeric[2]?numeric[2]+"-"+numeric[1].padStart(2,"0"):numeric[3]+"-"+numeric[4].padStart(2,"0");
  const named=line.match(/\b(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\s+(20\d{2})\b/i);
  if(named)return named[2]+"-"+MONTHS[named[1].toLowerCase()];
 }
 return null;
}
const NUMBER=/(?:^|[^\p{L}\p{N}])([0-9]{1,3}(?:[. ][0-9]{3})*(?:,[0-9]{1,2}|\.[0-9]{1,2})|[0-9]+(?:,[0-9]{1,2}|\.[0-9]{1,2})?)(?=\s*(?:h|ore)?(?:\b|$))/giu;
const LABELS=/(?:totale\s+ore\s+lavorate|ore\s+totali\s+lavorate|totale\s+ore|ore\s+notturne|lavoro\s+notturno|notturne\s+ore|ore\s+domenicali|lavoro\s+domenicale|domenicali\s+ore|ore\s+festive|lavoro\s+festivo|festive\s+ore|ore\s+ordinarie|ore\s+straordinarie|ore\s+supplementari|ore\s+di\s+riposo\s+lavorato|ore\s+riposo\s+lavorato|riposo\s+lavorato\s*[:=]|ore\s+di\s+permesso\s+lavorato|ore\s+permesso\s+lavorato|permesso\s+lavorato\s*[:=]|riposo\s+non\s+goduto|ore\s+mensili|ore\s+contrattuali|orario\s+mensile|importo\s+base|competenze|trattenute|netto\s+busta)/ig;
function labeledHours(lines,aliases){
 const hits=[];
 for(const line of lines){
  for(const alias of aliases){
   const re=new RegExp("\\b"+alias.replace(/[.*+?^${}()|[\]\\]/g,"\\$&").replace(/\s+/g,"\\s+")+"\\b","ig");
   let m;
   while((m=re.exec(line))){
    const tail=line.slice(m.index+m[0].length);
    const boundary=LABELS.exec(tail);LABELS.lastIndex=0;
    const segment=(boundary?tail.slice(0,boundary.index):tail).replace(/^[\s:;=/-]+/,"");
    const values=[...segment.matchAll(NUMBER)].map(x=>numberFrom(x[1])).filter(x=>x!==null);
    if(values.length===1)hits.push({value:values[0],evidence:line.slice(0,260)});
   }
  }
 }
 const unique=[...new Map(hits.map(x=>[x.value,x])).values()];
 return unique.length===1?unique[0]:null;
}
export function extractPayrollComparison(input){
 const lines=normalizeLines(input),result={employee:null,month:monthFrom(lines),hours:{},evidence:{},warnings:[]};
 const names=[];
 for(const line of lines){
  const m=line.match(/(?:dipendente|cognome\s+e\s+nome|nominativo|lavoratore)\s*[:=-]?\s*([A-ZÀ-Ü][A-ZÀ-Ü'’ -]{3,70})/i);
  if(m){const name=m[1].trim().replace(/\s{2,}/g," ");if(!/^(?:matricola|codice fiscale|periodo|mese)\b/i.test(name))names.push(name)}
 }
 const uniqueNames=[...new Map(names.map(x=>[x.toLocaleUpperCase("it"),x])).values()];
 if(uniqueNames.length===1)result.employee=uniqueNames[0];
 else if(uniqueNames.length>1)result.warnings.push("Nominativo ambiguo: verifica il dipendente sul cedolino.");
 const specs={
  worked:["totale ore lavorate","ore totali lavorate","totale ore"],
  night:["ore notturne","lavoro notturno","notturne ore"],
  sunday:["ore domenicali","lavoro domenicale","domenicali ore"],
  holiday:["ore festive","lavoro festivo","festive ore"],
  ordinary:["ore ordinarie","lavoro ordinario","ore ordinarie lavorate"],
  overtime:["ore straordinarie","lavoro straordinario","ore supplementari"],
  worked_rest:["ore di riposo lavorato","ore riposo lavorato","riposo lavorato"],
  worked_permission:["ore di permesso lavorato","ore permesso lavorato","permesso lavorato"]
 };
 for(const [key,aliases] of Object.entries(specs)){
  const hit=labeledHours(lines,aliases);
  if(hit){result.hours[key]=hit.value;result.evidence[key]=hit.evidence}
 }
 if(!result.month)result.warnings.push("Mese/competenza non riconosciuto con certezza.");
 if(!result.employee)result.warnings.push("Dipendente non riconosciuto con certezza.");
 if(!Object.keys(result.hours).length)result.warnings.push("Nessuna categoria di ore associata con certezza a un'etichetta.");
 return result;
}
