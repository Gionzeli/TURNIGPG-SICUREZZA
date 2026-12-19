/**
 * HV17 additional monthly salary accrual tracker.
 * 13th: Jan-Dec; 14th: Jul-Jun. Each month with more than 15 employed
 * calendar days counts as one twelfth. Requires explicit employment dates
 * and a verified monthly remuneration base; never assumes full-year service.
 */
const ISO=/^\d{4}-\d{2}-\d{2}$/;
function validDate(v){if(!ISO.test(String(v||"")))return false;const d=new Date(v+"T00:00:00.000Z");return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===v;}
function addMonth(y,m,delta){const d=new Date(Date.UTC(y,m-1+delta,1));return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1};}
function monthDays(y,m){return new Date(Date.UTC(y,m,0)).getUTCDate();}
function monthKey(y,m){return y+"-"+String(m).padStart(2,"0");}
function countAccruedMonths(periodStart,asOfDate,employmentStart,employmentEnd,excludedMonths,minimumEmployedDaysPerMonth=15){
 const [sy,sm]=periodStart.split("-").map(Number),[ay,am]=asOfDate.slice(0,7).split("-").map(Number);
 const end=monthKey(ay,am),excluded=new Set(excludedMonths);
 let count=0;
 for(let i=0;i<24;i++){
  const m=addMonth(sy,sm,i),key=monthKey(m.year,m.month);if(key>end)break;
  if(excluded.has(key))continue;
  const first=key+"-01",last=key+"-"+String(monthDays(m.year,m.month)).padStart(2,"0");
  const from=employmentStart>first?employmentStart:first;
  // Nel mese in corso conta solo i giorni di rapporto già trascorsi:
  // non anticipare ratei usando giorni futuri fino alla fine del mese.
  const periodEnd=key===end&&asOfDate<last?asOfDate:last;
  const to=employmentEnd&&employmentEnd<periodEnd?employmentEnd:periodEnd;
  if(to<from)continue;
  const employedDays=Math.floor((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000)+1;
  if(employedDays>=minimumEmployedDaysPerMonth)count++;
 }
 return count;
}
export function calculateHv17MonthlySupplements({asOfDate,monthlyBaseCents,monthlyBaseComplete=true,pendingSalaryComponents=[],employmentStartDate=null,employmentEndDate=null,excludedMonths=[],archivedRule=null,archivedMaturityRule=null}={}){
 if(!validDate(asOfDate))throw new TypeError("asOfDate must be a real YYYY-MM-DD date");
 if(!Number.isSafeInteger(monthlyBaseCents)||monthlyBaseCents<=0)return {status:"pending_base",asOfDate,thirteenth:null,fourteenth:null,note:"Manca una retribuzione mensile utile verificata per il calcolo dei ratei."};
 // Il Consulente non applica soglie convenzionali se non sono esplicitate
 // nella regola archiviata. L'archivio attuale conferma le 14 mensilità,
 // ma rinvia la maturazione dei mesi utili alla verifica del rapporto.
 if(archivedRule?.id!=="HV17-ART64-MENSILITA-AGGIUNTIVE" ||
    archivedMaturityRule?.id!=="HV17-MENSILITA-AGGIUNTIVE" ||
    !Number.isSafeInteger(archivedMaturityRule.minimumEmployedDaysPerMonth)){
  return {status:"pending_archived_rule_detail",asOfDate,thirteenth:null,fourteenth:null,
   ruleIds:[archivedRule?.id||null,archivedMaturityRule?.id||null],
   note:"L'archivio HV17 conferma tredicesima e quattordicesima, ma non contiene ancora una soglia numerica verificata per i mesi utili. Non applico la soglia generica di 15 giorni: i ratei restano da verificare sulla regola contrattuale completa e sul rapporto individuale."};
 }
 if(!validDate(employmentStartDate)|| (employmentEndDate!==null&&!validDate(employmentEndDate)))return {status:"pending_employment_dates",asOfDate,thirteenth:null,fourteenth:null,note:"Per calcolare i ratei di tredicesima e quattordicesima servono data di assunzione e, se presente, data di cessazione. Non viene presunto un rapporto attivo per tutto l'anno."};
 const year=Number(asOfDate.slice(0,4)),month=Number(asOfDate.slice(5,7));
 const thirteenthStart=year+"-01",fourteenthStart=month>=7?year+"-07":(year-1)+"-07";
 const build=(periodStart)=>{const months=countAccruedMonths(periodStart,asOfDate,employmentStartDate,employmentEndDate,excludedMonths,archivedMaturityRule.minimumEmployedDaysPerMonth);const cents=Math.round(monthlyBaseCents*months/12);return {periodStart,asOfDate,accruedMonths:months,monthlyBaseCents,accruedCents:cents,accrued:Number((cents/100).toFixed(2)),status:monthlyBaseComplete?"calculated":"provisional"};};
 const pending=[...new Set(Array.isArray(pendingSalaryComponents)?pendingSalaryComponents:[])];
 return {status:monthlyBaseComplete?"calculated":"calculated_with_pending_components",asOfDate,thirteenth:build(thirteenthStart),fourteenth:build(fourteenthStart),note:"Ratei separati secondo art. 64 HV17: tredicesima gennaio-dicembre; quattordicesima luglio-giugno. Calcolo su base mensile conosciuta e mesi con oltre 15 giorni di rapporto; assenze da escludere solo se documentate."+(monthlyBaseComplete?"":" Importo provvisorio: componenti retributive ancora da confermare ("+pending.join(", ")+").")};
}
