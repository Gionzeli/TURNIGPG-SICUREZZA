const PAYROLL_VALUE_KEYS = [
  "paga_base","scatti","altre_fisse","ore_mensili","ore_turno","straordinario_perc",
  "straordinario_ora","notturno_turno","piantonato_turno","domenica_ora",
  "riposo_non_goduto","buono_pasto","inps_rate","irpef_rate","sindacato",
  "cessione","addizionale_regionale","addizionale_comunale","altre_trattenute"
];
const HOUR_KEYS = ["worked","night","sunday","holiday"];
const LEAVE_GROUPS = ["ferie","permessi"];
const LEAVE_FIELDS = ["maturate","godute","residue"];
const SHIFT_TYPES = new Set(["turno","turno_riposo","riposo_lavorato","riposo_compensativo_lavorato","riposo","riposo_compensativo","smonto","ferie","permesso","malattia"]);
const REST_ROLES = new Set(["weekly_rest","smonto","compensatory_rest","rest_unspecified"]);
const CYCLE_BASES = new Set(["explicit_pdf","user_confirmed","inferred_previous_shift","unresolved_previous_shift"]);
const timeOk = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""));
const dateOk = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
const finiteNonNegative = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;
const safePost = value => {
  const text = String(value || "").replace(/[<>]/g,"").replace(/\s+/g," ").trim().slice(0,100);
  if (!text || /@|\b(?:codice\s*fiscale|matricola|dipendente|nominativo|nome|cognome|iban|telefono|cellulare|email)\b/i.test(text) ||
      /\b[A-Z]{6}[0-9]{2}[A-Z][0-9]{2}[A-Z][0-9]{3}[A-Z]\b/i.test(text) || /\d{7,}/.test(text)) return "";
  return text;
};
export function createLocalOcrContext(kind, extraction) {
  if (!extraction || typeof extraction !== "object") throw new TypeError("Prima lettura OCR locale non disponibile.");
  if (kind === "payroll") {
    const values = {};
    for (const key of PAYROLL_VALUE_KEYS) if (finiteNonNegative(extraction.values?.[key])) values[key] = Number(extraction.values[key]);
    const hours = {};
    for (const key of HOUR_KEYS) if (finiteNonNegative(extraction.hours?.[key])) hours[key] = Number(extraction.hours[key]);
    const leave = {};
    for (const group of LEAVE_GROUPS) {
      const row = {};
      for (const field of LEAVE_FIELDS) if (finiteNonNegative(extraction.leave?.[group]?.[field])) row[field] = Number(extraction.leave[group][field]);
      if (Object.keys(row).length) leave[group] = row;
    }
    const attendance = extraction.attendance && typeof extraction.attendance === "object" ? {
      totals: Object.fromEntries(["ordinary","ferie","straordinario"].filter(key=>finiteNonNegative(extraction.attendance.totals?.[key])).map(key=>[key,Number(extraction.attendance.totals[key])])),
      days: (Array.isArray(extraction.attendance.days)?extraction.attendance.days:[]).slice(0,31).filter(day=>dateOk(day?.date)).map(day=>({
        date:day.date,
        ...Object.fromEntries(["ordinary_hours","overtime_hours","ferie_hours"].filter(key=>finiteNonNegative(day[key])).map(key=>[key,Number(day[key])]))
      }))
    } : null;
    return { kind:"payroll", values, hours, leave, attendance };
  }
  if (kind === "shifts") {
    const shifts = (Array.isArray(extraction.shifts)?extraction.shifts:[]).slice(0,120)
      .filter(item=>dateOk(item?.date)&&SHIFT_TYPES.has(item?.type))
      .map(item=>({
        date:item.date,type:item.type,
        start_time:timeOk(item.start_time)?item.start_time:"",
        end_time:timeOk(item.end_time)?item.end_time:"",
        post:safePost(item.post),
        is_night:item.is_night===true,is_sunday:item.is_sunday===true,
        ...(REST_ROLES.has(item.rest_role)?{rest_role:item.rest_role}:{}),
        ...(CYCLE_BASES.has(item.cycle_basis)?{cycle_basis:item.cycle_basis}:{})
      }));
    return { kind:"shifts", shifts };
  }
  throw new TypeError("Tipo di documento non supportato per il confronto OCR/Gemini.");
}
const compareValue = (localValue, geminiValue, tolerance = 0.01) => {
  if (localValue === null || localValue === undefined) return geminiValue === null || geminiValue === undefined ? "missing_both" : "gemini_only";
  if (geminiValue === null || geminiValue === undefined) return "local_only";
  const a=Number(localValue),b=Number(geminiValue);
  return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tolerance?"match":"mismatch";
};
export function reconcileDocumentExtractions(kind, localExtraction, geminiExtraction) {
  if (kind === "payroll") {
    const fields = {};
    for (const key of PAYROLL_VALUE_KEYS) {
      const localValue=localExtraction?.values?.[key]??null,geminiValue=geminiExtraction?.values?.[key]??null;
      if(localValue!==null||geminiValue!==null)fields[key]={local:localValue,gemini:geminiValue,status:compareValue(localValue,geminiValue)};
    }
    return { kind, fields, hasDiscrepancies:Object.values(fields).some(field=>["mismatch","local_only","gemini_only"].includes(field.status)), autoApplied:false };
  }
  if (kind === "shifts") {
    const keyOf=item=>[item.date,item.type,item.start_time||"",item.end_time||""].join("|");
    const localRows=createLocalOcrContext("shifts",localExtraction||{shifts:[]}).shifts;
    const geminiRows=createLocalOcrContext("shifts",geminiExtraction||{shifts:[]}).shifts;
    const local=new Map(),gemini=new Map();
    for(const item of localRows){const key=keyOf(item);if(!local.has(key))local.set(key,[]);local.get(key).push(item);}
    for(const item of geminiRows){const key=keyOf(item);if(!gemini.has(key))gemini.set(key,[]);gemini.get(key).push(item);}
    const keys=new Set([...local.keys(),...gemini.keys()]);
    const entries=[];
    for(const key of [...keys].sort()){
      const a=local.get(key)||[],b=gemini.get(key)||[],count=Math.max(a.length,b.length);
      for(let index=0;index<count;index++){
        const left=a[index]||null,right=b[index]||null;
        const status=!left?"gemini_only":!right?"local_only":safePost(left.post)!==safePost(right.post)|| (left.rest_role&&right.rest_role&&left.rest_role!==right.rest_role)?"mismatch":"match";
        entries.push({key,occurrence:index+1,local:left,gemini:right,status});
      }
    }
    return {kind,entries,hasDiscrepancies:entries.some(item=>item.status!=="match"),autoApplied:false};
  }
  throw new TypeError("Tipo di documento non supportato per il confronto.");
}
