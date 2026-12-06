// Estrazione conservativa dei dati di confronto dal testo OCR del cedolino.
// Accetta solo valori esplicitamente associati a etichette; non deduce dati mancanti.
const MONTHS = {gennaio:"01",febbraio:"02",marzo:"03",aprile:"04",maggio:"05",giugno:"06",luglio:"07",agosto:"08",settembre:"09",ottobre:"10",novembre:"11",dicembre:"12"};
function numberFrom(raw){
 let s=String(raw||"").replace(/\s|€/g,"").trim();
 if(!s)return null;
 if(s.includes(",")&&s.includes("."))s=s.replace(/\./g,"").replace(",",".");
 else if(s.includes(","))s=s.replace(",",".");
 const n=Number(s);
 return Number.isFinite(n)&&n>=0&&n<=744?n:null;
}
function monthFrom(text){
 const labels=/(?:periodo\s+paga|mese\s+retribuito|competenza|mese\s+di\s+riferimento|periodo\s+retributivo)[^\n]{0,80}/ig;
 for(const m of text.matchAll(labels)){
  const line=m[0], numeric=line.match(/\b(0?[1-9]|1[0-2])[/. -](20\d{2})\b|\b(20\d{2})[/. -](0?[1-9]|1[0-2])\b/);
  if(numeric)return numeric[2]?numeric[2]+"-"+numeric[1].padStart(2,"0"):numeric[3]+"-"+numeric[4].padStart(2,"0");
  const named=line.match(/\b(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\s+(20\d{2})\b/i);
  if(named)return named[2]+"-"+MONTHS[named[1].toLowerCase()];
 }
 return null;
}
function labeledValue(text, patterns){
 const found=[];
 for(const line of text.split(/\r?\n/)){
  for(const re of patterns){
   const m=re.exec(line);
   if(!m)continue;
   const tail=line.slice(m.index+m[0].length);
   const nums=[...tail.matchAll(/(?:^|[^\p{L}\p{N}])([0-9]{1,3}(?:[. ][0-9]{3})*(?:,[0-9]{1,2}|\.[0-9]{1,2})|[0-9]+(?:,[0-9]{1,2}|\.[0-9]{1,2})?)(?=\s*(?:h|ore)?(?:\b|$))/giu)];
   const values=[...new Set(nums.map(x=>numberFrom(x[1])).filter(x=>x!==null))];
   if(values.length===1)found.push({value:values[0],evidence:line.trim().slice(0,240)});
  }
 }
 const unique=[...new Map(found.map(x=>[x.value,x])).values()];
 return unique.length===1?unique[0]:null;
}
export function extractPayrollComparison(input){
 const text=String(input||"").slice(0,120000);
 const result={employee:null,month:monthFrom(text),hours:{},evidence:{},warnings:[]};
 const employeeLines=text.split(/\r?\n/).filter(line=>/\b(?:dipendente|cognome\s+e\s+nome|nominativo|lavoratore)\b/i.test(line));
 const employeeCandidates=[];
 for(const line of employeeLines){
  const m=line.match(/(?:dipendente|cognome\s+e\s+nome|nominativo|lavoratore)\s*[:=-]\s*([A-ZÀ-Ü][A-ZÀ-Ü'’ -]{3,70})/i);
  if(m){const name=m[1].trim().replace(/\s{2,}/g," ");if(!/^(?:matricola|codice fiscale|periodo|mese)\b/i.test(name))employeeCandidates.push({value:name,evidence:line.trim().slice(0,240)})}
 }
 const names=[...new Map(employeeCandidates.map(x=>[x.value.toLocaleUpperCase("it"),x])).values()];
 if(names.length===1){result.employee=names[0].value;result.evidence.employee=names[0].evidence}
 else if(names.length>1)result.warnings.push("Nominativo ambiguo: verifica il dipendente sul cedolino.");
 const specs={
  worked:[/\b(?:totale\s+ore\s+lavorate|ore\s+totali\s+lavorate|ore\s+ordinarie\s+e\s+straordinarie|totale\s+ore)\b/i],
  night:[/\b(?:ore\s+notturne|lavoro\s+notturno|notturne\s+ore)\b/i],
  sunday:[/\b(?:ore\s+domenicali|lavoro\s+domenicale|domenicali\s+ore)\b/i],
  holiday:[/\b(?:ore\s+festive|lavoro\s+festivo|festive\s+ore)\b/i]
 };
 for(const [key,patterns] of Object.entries(specs)){
  const hit=labeledValue(text,patterns);
  if(hit){result.hours[key]=hit.value;result.evidence[key]=hit.evidence}
 }
 if(!result.month)result.warnings.push("Mese/competenza non riconosciuto con certezza.");
 if(!result.employee)result.warnings.push("Dipendente non riconosciuto con certezza.");
 if(!Object.keys(result.hours).length)result.warnings.push("Nessuna categoria di ore associata con certezza a un'etichetta.");
 return result;
}
