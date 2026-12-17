/**
 * Gemini supporto del Consulente del lavoro.
 * Riceve esclusivamente un riepilogo tecnico aggregato creato dal motore HV17.
 * Non accede a PDF, OCR, turni grezzi, cedolini o archivi locali.
 */
const SYSTEM_INSTRUCTION = `Sei il supporto informativo del Consulente del lavoro Turni GPG, specializzato in CCNL HV17, GPG, vigilanza privata, servizi di sicurezza e portierato.
Analizza esclusivamente il riepilogo tecnico aggregato fornito dal motore locale. Non chiedere documenti e non tentare di ricostruire dati personali.
Non sostituire i calcoli del motore, non ricalcolare importi, non inventare aliquote, tariffe, articoli o diritti. Distingui sempre valori verificati, osservazioni del cedolino e dati mancanti.
Evidenzia in modo pratico: anomalie da controllare, possibili spiegazioni, dati mancanti e prossima verifica utile. Se una conclusione richiede fonte contrattuale o accordo aziendale non presente nel riepilogo, dichiaralo chiaramente.
Rispondi in italiano, in modo sintetico e strutturato. Il tuo output è supporto e non modifica registri o calcoli dell'app.`;
const num=v=>v===null||v===undefined||v===""?null:Number.isFinite(Number(v))?Number(v):null;
const status=v=>typeof v==="string"?v.slice(0,48):"not_available";
export function buildConsultantSupportContext({report,competence,section,level}={}){
 if(!report||typeof report!=="object")throw new TypeError("Riepilogo Consulente non disponibile.");
 const totals=report.payroll?.reconciliation?.totals||{};
 const arithmetic=report.payroll?.reconciliation?.arithmetic||{};
 const time=report.time?.totals||{};
 const attendance=report.attendance||{};
 const rest=report.restCycle?.totals||{};
 const overview=report.reconciliationOverview||{};
 const salary=report.salary?.reconciliation?.items||[];
 const expected=report.expectedVsPaid?.items||[];
 return Object.freeze({
  competence:String(competence||"").slice(0,7),
  ccnl:"HV17",section:status(section),level:status(level),
  payroll:{grossCompetence:num(totals.grossCompetence),withholding:num(totals.totalWithholding),netPay:num(totals.netPay),arithmeticStatus:status(arithmetic.status),arithmeticDifference:num(arithmetic.difference),lineCount:Array.isArray(report.payroll?.lines)?report.payroll.lines.length:0},
  time:{workedMinutes:num(time.workedMinutes),nightMinutes:num(time.nightMinutes),sundayMinutes:num(time.sundayMinutes),holidayMinutes:num(time.holidayMinutes)},
  attendance:{status:status(attendance.status),comparedDayCount:num(attendance.comparedDayCount),differenceDayCount:num(attendance.differenceDayCount)},
  rest:{weeklyRestDays:num(rest.weeklyRestDays),smontoDays:num(rest.smontoDays),compensatoryRestDays:num(rest.compensatoryRestDays),weeklyRestWorkedDays:num(rest.weeklyRestWorkedDays),compensatoryRestWorkedDays:num(rest.compensatoryRestWorkedDays)},
  salaryChecks:salary.map(x=>({code:status(x.code),status:status(x.status),expected:num(x.expectedMonthly),observed:num(x.observedMonthly),difference:num(x.difference)})).slice(0,20),
  expectedVsPaid:expected.map(x=>({code:status(x.code),status:status(x.status),expected:num(x.expected),paid:num(x.paid),difference:num(x.difference)})).slice(0,30),
  overtime:{status:status(report.overtime?.status),candidateMinutes:num(report.overtime?.totalCandidateMinutes)},
  premiums:{status:status(report.premiumAllocation?.status),sundayStatus:status(report.premiumAllocation?.sunday?.status),pendingCount:num(report.premiumAllocation?.pendingCount)},
  mealVouchers:{count:num(report.mealVouchers?.count),total:num(report.mealVouchers?.total)},
  checks:{status:status(overview.status),count:Array.isArray(overview.checks)?overview.checks.length:0,alerts:Array.isArray(report.alerts)?report.alerts.length:0}
 });
}
export async function reviewLabourConsultantReport({apiKey,context,history=[],fetchImpl=globalThis.fetch,model="gemini-2.5-flash"}={}){
 const key=String(apiKey||"").trim().replace(/^["\']|["\']$/g,"");
 if(!key)throw new Error("Inserisci la chiave API Gemini.");
 if(/\s/.test(key))throw new Error("La chiave API contiene spazi o ritorni a capo: ricopiala senza spazi.");
 if(typeof fetchImpl!=="function")throw new Error("Connessione Gemini non disponibile.");
 const safeContext=buildConsultantSupportContext(context||{});
 const turns=Array.isArray(history)?history.slice(-6).filter(x=>x&&["user","model"].includes(x.role)&&typeof x.text==="string").map(x=>({role:x.role,parts:[{text:x.text.slice(0,3000)}]})):[];
 turns.push({role:"user",parts:[{text:"Esamina questo riepilogo aggregato del Consulente del lavoro. Non ricalcolare importi. Indica anomalie, dati mancanti e controlli prioritari. Riepilogo JSON:\\n"+JSON.stringify(safeContext)}]});
 const response=await fetchImpl("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":key},body:JSON.stringify({systemInstruction:{parts:[{text:SYSTEM_INSTRUCTION}]},contents:turns,generationConfig:{temperature:0.2,maxOutputTokens:1400},tools:[{googleSearch:{}}]})});
 const payload=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(String(payload?.error?.message||"Errore Gemini ("+response.status+").").slice(0,350));
 const answer=(payload?.candidates?.[0]?.content?.parts||[]).map(p=>p.text||"").join("\n").trim();
 if(!answer)throw new Error("Gemini non ha restituito un'analisi.");
 const grounding=payload?.candidates?.[0]?.groundingMetadata||{};
 const sources=(grounding.groundingChunks||[]).map(x=>x?.web).filter(x=>x?.uri).map(x=>({title:String(x.title||x.uri).slice(0,160),uri:String(x.uri)})).slice(0,8);
 return {answer,sources,disclaimer:sources.length?"Supporto informativo con fonti consultate; verificare sempre decorrenza e applicabilità.":"Gemini non ha fornito fonti verificabili: le osservazioni non sono conclusioni contrattuali."};
}
