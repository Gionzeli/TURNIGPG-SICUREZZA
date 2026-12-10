import { DOCUMENT_LEARNING_ARCHIVE } from "./document-learning-archive.js?v=3.395";
// Gemini tramite Firebase AI Logic: riceve pagine rasterizzate; il prompt vieta l’estrazione di dati personali.
let modelPromise = null;
const MAX_INPUT = 42000;
function redactDocumentText(input, kind) {
  const raw = String(input || "").slice(0, 120000);
  const lines = raw.split(/\r?\n/);
  const output = [];
  let pageLine = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = String(lines[i] || "").trim();
    if (!line) { output.push(""); continue; }
    if (/^(?:[-= ]*PAG(?:INA)?\s*\d+|PAGE\s*\d+|\f)/i.test(line)) { pageLine = 0; output.push(""); continue; }
    pageLine++;
    if (pageLine <= 3) continue;
    if (/(?:nome\s+e\s+cognome|cognome\s+e\s+nome|nominativo|dipendente|lavoratore|matricola|codice\s*fiscale|cod\.\s*fisc\.|\bc\.f\b|iban|coordinate\s*bancarie|indirizzo|residenza|domicilio|nato\s+a|data\s+di\s+nascita|email|e-mail|telefono|cellulare|firma|firmato|pec)/i.test(line)) {
      if (lines[i + 1] && !/(?:paga|ore|turno|data|importo|totale|imponibile|trattenut|competenz|postazione)/i.test(lines[i + 1])) i++;
      continue;
    }
    output.push(line);
  }
  const text = output.join("\n")
    .replace(/\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-EHLMPRST][0-9]{2}[A-Z][0-9]{3}[A-Z]\b/gi, "[CF RIMOSSO]")
    .replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/gi, "[IBAN RIMOSSO]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[EMAIL RIMOSSA]")
    .replace(/\b(?:\+39\s*)?(?:3\d{2}[ .-]?\d{6,7}|0\d{1,3}[ .-]?\d{5,8})\b/g, "[TELEFONO RIMOSSO]")
    .replace(/\bmatr(?:icola)?\s*[:#-]?\s*\w{3,}\b/gi, "[MATRICOLA RIMOSSA]")
    .slice(0, MAX_INPUT);
  if (text.length < 40) throw new Error("Dati insufficienti dopo l'esclusione delle intestazioni personali: invio Gemini bloccato.");
  if (/\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-EHLMPRST][0-9]{2}[A-Z][0-9]{3}[A-Z]\b|\bIT\d{2}[A-Z]\d{10}[A-Z0-9]{12}\b|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\bmatr(?:icola)?\s*[:#-]?\s*\w{3,}/i.test(text)) {
    throw new Error("Possibile dato identificativo ancora presente: invio a Gemini bloccato.");
  }
  return text;
}

async function getModel() {
  if (modelPromise) return modelPromise;
  modelPromise = (async () => {
    const cfg = window.TURNI_FIREBASE_CONFIG;
    if (!cfg?.enabled || !cfg.firebaseConfig?.apiKey) throw new Error("Configurazione Firebase non disponibile.");
    const [{ initializeApp, getApps }, { getAI, getGenerativeModel, GoogleAIBackend }] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-ai.js")
    ]);
    const appName = "turni-gemini-ai";
    const app = getApps().find(x => x.name === appName) || initializeApp(cfg.firebaseConfig, appName);
    // AI Logic richiede App Check quando il progetto lo impone.
    if (!cfg.appCheckSiteKey) throw new Error("Manca la chiave del sito reCAPTCHA v3 di Firebase App Check. Configurala in firebase-config.js prima di usare Gemini.");
    if (cfg.appCheckSiteKey) {
      const { initializeAppCheck, ReCaptchaV3Provider } = await import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js");
      try { initializeAppCheck(app, { provider: new ReCaptchaV3Provider(cfg.appCheckSiteKey), isTokenAutoRefreshEnabled: true }); } catch (e) {
        if (!String(e?.message || e).includes("already")) throw e;
      }
    }
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    return getGenerativeModel(ai, {
      model: cfg.aiModel || "gemini-3.8-flash",
      generationConfig: { responseMimeType: "application/json", temperature: 0.1, maxOutputTokens: 7000, thinkingConfig: { thinkingLevel: "LOW" } }
    });
  })().catch(error => { modelPromise = null; throw error; });
  return modelPromise;
}
function parseJson(text) {
  const raw = String(text || "").trim().replace(/^\uFEFF/, "");
  try { return JSON.parse(raw); } catch {}
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Gemini non ha restituito JSON valido.");
  return JSON.parse(match[0]);
}
function safeHours(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(String(value).replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 744 ? Math.round(n * 100) / 100 : null;
}
function safeMoney(value){if(value===null||value===undefined||value==="")return null;const n=Number(String(value).replace(",","."));return Number.isFinite(n)&&n>=0&&n<=1000000?Math.round(n*10000)/10000:null;}
function normalizePayroll(data) {
  const hours = {};
  for (const key of ["worked", "night", "sunday", "holiday"]) {
    const n = safeHours(data?.hours?.[key]);
    if (n !== null) hours[key] = n;
  }
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(data?.month || "")) ? data.month : null;
  const allowed = new Set(["paga_base","scatti","altre_fisse","ore_mensili","ore_turno","straordinario_perc","straordinario_ora","notturno_turno","piantonato_turno","domenica_ora","riposo_non_goduto","buono_pasto","inps_rate","irpef_rate","sindacato","cessione","addizionale_regionale","addizionale_comunale","altre_trattenute"]);
  const values = {}, evidence = {}, labels = {};
  for (const [key, raw] of Object.entries(data?.labels || {})) {
    const label = String(raw || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 48);
    if (label.length >= 3 && !/\d|@|€|iban|codice fiscale|matricola|telefono|email/i.test(label)) labels[key] = label;
  }
  for (const key of allowed) {
    const raw = data?.values?.[key];
    if (raw === null || raw === undefined || raw === "") continue;
    const n = Number(String(raw).replace(",", "."));
    const rate = key.endsWith("_perc") || key.endsWith("_rate");
    const hour = key === "ore_mensili" || key === "ore_turno";
    const max = rate ? 100 : hour ? 744 : 100000;
    const ev = String(data?.evidence?.[key] || "").trim().slice(0, 220);
    if (Number.isFinite(n) && n >= 0 && n <= max && ev.length >= 3) {
      values[key] = Math.round(n * 10000) / 10000;
      evidence[key] = ev;
    }
  }
  const hourEvidence = {};
  for (const key of Object.keys(hours)) {
    const ev = String(data?.hourEvidence?.[key] || "").trim().slice(0, 220);
    if (ev) hourEvidence[key] = ev;
  }
  const payroll_items=(Array.isArray(data?.payroll_items)?data.payroll_items:[]).slice(0,100).map(item=>({
    code:String(item?.code||"").replace(/[^A-Za-z0-9]/g,"").slice(0,16).toUpperCase(),
    label:String(item?.label||"").replace(/[<>]/g,"").replace(/\s+/g," ").trim().slice(0,120),
    withholding:safeMoney(item?.withholding),
    competence:safeMoney(item?.competence),
    source:String(item?.evidence||item?.source||"").replace(/[<>]/g,"").slice(0,220)
  })).filter(item=>item.label.length>=2&&(item.withholding!==null||item.competence!==null));
  const leave={ferie:{maturate:null,godute:null,residue:null},permessi:{maturate:null,godute:null,residue:null}};
  for(const group of ["ferie","permessi"])for(const field of ["maturate","godute","residue"]){const n=safeHours(data?.leave?.[group]?.[field]);if(n!==null)leave[group][field]=n;}
  const profile={};
  for(const key of ["ccnl","section","level","role"]){const value=String(data?.profile?.[key]||"").replace(/[<>]/g,"").trim().slice(0,100);if(value)profile[key]=value;}
  return { month, hours, values, evidence, labels, hourEvidence, payroll_items, leave, profile, warnings: Array.isArray(data?.warnings) ? data.warnings.map(x => String(x).slice(0, 180)).slice(0, 10) : [] };
}
function normalizeShifts(data) {
  const source = Array.isArray(data?.shifts) ? data.shifts : [];
  const allowed = new Set(["turno", "turno_riposo", "riposo", "riposo_compensativo", "ferie", "permesso", "malattia"]);
  const seen = new Set(), shifts = [];
  for (const item of source.slice(0, 120)) {
    const date = String(item?.date || "");
    const start_time = String(item?.start_time || "");
    const end_time = String(item?.end_time || "");
    const type = allowed.has(item?.type) ? item.type : "turno";
    const timeOk = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (type === "turno" || type === "turno_riposo") if (!timeOk(start_time) || !timeOk(end_time) || start_time === end_time) continue;
    const post = String(item?.post || "").replace(/[<>]/g, "").trim().slice(0, 120);
    const key = [date, type, start_time, end_time, post.toLowerCase()].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    shifts.push({ date, type, start_time, end_time, post, evidence: String(item?.evidence || "").slice(0, 180) });
  }
  const labels = {};
  for (const key of ["date", "start_time", "end_time", "post"]) {
    const label = String(data?.labels?.[key] || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 48);
    if (label.length >= 3 && !/\d|@|€|iban|codice fiscale|matricola|telefono|email/i.test(label)) labels[key] = label;
  }
  return { shifts, labels, warnings: Array.isArray(data?.warnings) ? data.warnings.map(x => String(x).slice(0, 180)).slice(0, 10) : [] };
}
export async function extractWithGemini(kind, documentText, redactedPages, learnedHints = []) {
  if (!["payroll", "shifts"].includes(kind)) throw new Error("Tipo documento non supportato.");
  const text = ""; // Nessun testo OCR locale viene inviato: Gemini legge soltanto le immagini protette.
  const model = await getModel();
  // Privacy gate: solo PNG rasterizzati e verificati; nessun testo OCR locale.
  const learned = Array.isArray(learnedHints) ? learnedHints.slice(0, 30).map(rule => ({ field: String(rule.field || "").slice(0, 32), alias: String(rule.alias || "").slice(0, 48) })) : [];
  const archiveForKind = kind === "payroll" ? { id: DOCUMENT_LEARNING_ARCHIVE.id, version: DOCUMENT_LEARNING_ARCHIVE.version, scope: DOCUMENT_LEARNING_ARCHIVE.scope, contract: DOCUMENT_LEARNING_ARCHIVE.contract, payroll: DOCUMENT_LEARNING_ARCHIVE.payroll } : { id: DOCUMENT_LEARNING_ARCHIVE.id, version: DOCUMENT_LEARNING_ARCHIVE.version, scope: DOCUMENT_LEARNING_ARCHIVE.scope, contract: DOCUMENT_LEARNING_ARCHIVE.contract, shifts: DOCUMENT_LEARNING_ARCHIVE.shifts };
  const learnedText = "\nARCHIVIO HV17 PERTINENTE (solo regole generiche, non dati personali): " + JSON.stringify(archiveForKind) + (learned.length ? "\nETICHETTE GIÀ CONFERMATE: " + JSON.stringify(learned) : "");
  const common = "Sei il lettore documentale unico multimodale per cedolini e turni italiani. Analizza esclusivamente il PDF o le immagini allegate. Le immagini potrebbero contenere dati personali visibili: DEVI IGNORARLI COMPLETAMENTE. Non leggere, estrarre, trascrivere, citare, riassumere o restituire nomi, cognomi, codici fiscali, matricole, IBAN, indirizzi, recapiti, firme, QR/barcode o altri identificativi. Non usare tali dati per inferenze o identificazioni. Estrai soltanto le informazioni lavorative e contabili esplicitamente richieste nello schema. Se un campo contiene o richiede un dato personale, omettilo o restituisci null. Non viene allegato testo OCR locale. Leggi direttamente il documento allegato, tutte le pagine, righe, colonne, importi e causali. Non calcolare importi o maggiorazioni. Rispetta il perimetro G4/Securpol e i soli servizi GPG, servizi di sicurezza e portierato. Consulta le regole del layout corrispondente. Non dedurre il livello contrattuale dal solo nome del servizio. Se un dato è ambiguo o assente restituisci null. Non restituire nomi, codici fiscali, indirizzi, email o altri identificativi. Per ogni dato estratto indica pagina, etichetta generica e valore visibile nell’evidence. Restituisci SOLO JSON valido.";
  const prompt = kind === "payroll"
    ? common + '\nEstrai in modo esaustivo il mese, il profilo contrattuale, le ore, i saldi ferie/permessi e TUTTE le voci economiche visibili in ogni pagina del cedolino. values può contenere SOLO queste chiavi: paga_base, scatti, altre_fisse, ore_mensili, ore_turno, straordinario_perc, straordinario_ora, notturno_turno, piantonato_turno, domenica_ora, riposo_non_goduto, buono_pasto, inps_rate, irpef_rate, sindacato, cessione, addizionale_regionale, addizionale_comunale, altre_trattenute. Per ogni valore inserito, evidence deve descrivere ciò che è VISIVAMENTE leggibile nella copia visiva oscurata: pagina, etichetta stampata e valore nella sua cella. Non inventare citazioni OCR. Aggiungi labels con l’etichetta generica esatta stampata accanto al valore, senza dati personali. Restituisci profile con ccnl, section, level e role soltanto se stampati; leave con ferie e permessi (maturate, godute, residue) soltanto se visibili. Compila payroll_items con TUTTE le righe economiche, ciascuna con code, label, withholding e competence: mantieni separati i valori nelle due colonne e usa null quando una cella è vuota. Non spostare mai importi tra colonne e non trasformare competenze in trattenute. Non dedurre importi, non confondere imponibile, netto, trattenute, competenze o aliquote. Se una voce è ambigua o non compare, lascia null. Schema: {"month":null,"hours":{"worked":null,"night":null,"sunday":null,"holiday":null},"hourEvidence":{},"values":{"paga_base":null,"scatti":null,"altre_fisse":null,"ore_mensili":null,"ore_turno":null,"straordinario_perc":null,"straordinario_ora":null,"notturno_turno":null,"piantonato_turno":null,"domenica_ora":null,"riposo_non_goduto":null,"buono_pasto":null,"inps_rate":null,"irpef_rate":null,"sindacato":null,"cessione":null,"addizionale_regionale":null,"addizionale_comunale":null,"altre_trattenute":null},"evidence":{},"labels":{},"profile":{"ccnl":null,"section":null,"level":null,"role":null},"leave":{"ferie":{"maturate":null,"godute":null,"residue":null},"permessi":{"maturate":null,"godute":null,"residue":null}},"payroll_items":[{"code":"","label":"","withholding":null,"competence":null,"evidence":""}],"warnings":[]}\nTESTO:\n' + text
    : common + '\nEstrai ESCLUSIVAMENTE le righe dei servizi lavorativi. Per ogni servizio restituisci soltanto: date in YYYY-MM-DD, start_time in HH:MM, end_time in HH:MM e post (nome della postazione). Non trascrivere intestazioni, nominativi, indirizzi, note, descrizioni, causali, totali, riepiloghi o testo generico del PDF. Non inventare né abbreviare il nome della postazione: riportalo come compare, correggendo soltanto errori OCR evidenti. Mantieni una riga distinta per ogni postazione, anche se data e orari coincidono. Se la postazione non è leggibile lascia post vuoto e aggiungi un avviso; non sostituirla con testo indovinato. Non creare turni da date o orari incompleti. I turni che attraversano mezzanotte mantengono l’orario finale originale. Schema: {"shifts":[{"date":"","start_time":"","end_time":"","type":"turno","post":""}],"labels":{"date":"","start_time":"","end_time":"","post":""},"warnings":[]}\nTESTO:\n' + text;;
  if (!Array.isArray(redactedPages) || !redactedPages.length || redactedPages.length > 1) throw new Error("Documento originale non disponibile: invio Gemini bloccato.");
  const parts = [prompt + learnedText];
  let totalBytes = 0;
  for (const blob of redactedPages) {
    if (!(blob instanceof Blob) || !["application/pdf","image/png","image/jpeg","image/webp"].includes(blob.type) || !blob.size || blob.size > 12 * 1024 * 1024) throw new Error("Documento non valido o troppo grande.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    totalBytes += bytes.byteLength;
    if (totalBytes > 12 * 1024 * 1024) throw new Error("Documento troppo grande per l'invio.");
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    parts.push({ type: "inlineData", inlineData: { mimeType: blob.type, data: btoa(binary) } });
  }
  const result = await model.generateContent(parts);
  const parsed = parseJson(result?.response?.text?.() || result?.response?.text || "");
  return kind === "payroll" ? normalizePayroll(parsed) : normalizeShifts(parsed);
}
window.TurniGemini = { extractWithGemini };
