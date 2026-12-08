// Gemini tramite Firebase AI Logic. Il testo viene redatto prima dell'invio;
// nessun PDF o immagine viene caricato e nessun risultato viene salvato qui.
let modelPromise = null;
const MAX_INPUT = 42000;
function redactDocumentText(input) {
  return String(input || "").slice(0, 60000).split(/\r?\n/)
    .filter(line => !/(?:codice\s*fiscale|cod\.\s*fisc\.|c\.f\.|iban|coordinate\s*bancarie|indirizzo|residenza|nato\s+a|data\s+di\s+nascita|email|e-mail|telefono|cellulare|dipendente\s*:|cognome\s+e\s+nome|nominativo\s*:|lavoratore\s*:)/i.test(line))
    .join("\n")
    .replace(/\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-EHLMPRST][0-9]{2}[A-Z][0-9]{3}[A-Z]\b/gi, "[CF RIMOSSO]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[EMAIL RIMOSSA]")
    .replace(/\bIT\d{2}[A-Z]\d{10}[A-Z0-9]{12}\b/gi, "[IBAN RIMOSSO]")
    .replace(/\b(?:\+39\s*)?(?:3\d{2}[ .-]?\d{6,7}|0\d{1,3}[ .-]?\d{5,8})\b/g, "[TELEFONO RIMOSSO]")
    .slice(0, MAX_INPUT);
}

function fileMime(file) {
  const name = String(file?.name || "").toLowerCase();
  const type = String(file?.type || "").toLowerCase();
  if (type === "application/pdf" || name.endsWith(".pdf")) return "application/pdf";
  if (["image/jpeg","image/png","image/webp"].includes(type)) return type;
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".webp")) return "image/webp";
  throw new Error("Gemini può analizzare direttamente PDF, JPG, PNG o WebP. La lettura OCR locale resta disponibile.");
}
async function fileInlinePart(file) {
  if (!(file instanceof Blob)) throw new Error("Documento originale non disponibile per il controllo Gemini.");
  if (!file.size || file.size > 14 * 1024 * 1024) throw new Error("Documento oltre il limite di 14 MB per il controllo Gemini. La lettura OCR locale resta disponibile.");
  const mimeType = fileMime(file);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { type: "inlineData", inlineData: { mimeType, data: btoa(binary) } };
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
      model: cfg.aiModel || "gemini-4-hydrogen",
      generationConfig: { responseMimeType: "application/json", temperature: 0.1, maxOutputTokens: 7000 }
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
  return { month, hours, values, evidence, labels, hourEvidence, warnings: Array.isArray(data?.warnings) ? data.warnings.map(x => String(x).slice(0, 180)).slice(0, 10) : [] };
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
export async function extractWithGemini(kind, documentText, sourceFile, learnedHints = []) {
  if (!["payroll", "shifts"].includes(kind)) throw new Error("Tipo documento non supportato.");
  const text = redactDocumentText(documentText);
  if (text.length < 40) throw new Error("Testo insufficiente dopo la rimozione dei dati identificativi.");
  const model = await getModel();
  const originalDocument = await fileInlinePart(sourceFile);
  const learned = Array.isArray(learnedHints) ? learnedHints.slice(0, 30).map(rule => ({ field: String(rule.field || "").slice(0, 32), alias: String(rule.alias || "").slice(0, 48) })) : [];
  const learnedText = learned.length ? "\nETICHETTE GIÀ CONFERMATE IN PRECEDENTI IMPORTAZIONI (indizi da verificare sempre sul documento originale): " + JSON.stringify(learned) : "";
  const common = "Sei un secondo lettore documentale multimodale per cedolini e turni italiani. ANALIZZA VISIVAMENTE IL DOCUMENTO ORIGINALE allegato e confrontalo con il testo OCR locale fornito. I due input rappresentano lo STESSO documento: usa il documento originale per controllare impaginazione, righe, colonne, etichette e importi; usa l’OCR come seconda lettura di confronto. Non limitarti a ripetere l’OCR. Se immagine/PDF e OCR discordano, privilegia ciò che è chiaramente leggibile nel documento originale e segnala il conflitto. Non inventare dati, non calcolare importi o maggiorazioni. Se un dato è ambiguo o assente restituisci null. Non restituire nomi, codici fiscali, indirizzi, email o altri identificativi. Per ogni dato estratto indica pagina, etichetta e importo/valore visibile nell’evidence. Restituisci SOLO JSON valido.";
  const prompt = kind === "payroll"
    ? common + '\nEstrai il mese di competenza, le ore e i valori esplicitamente presenti nel cedolino. values può contenere SOLO queste chiavi: paga_base, scatti, altre_fisse, ore_mensili, ore_turno, straordinario_perc, straordinario_ora, notturno_turno, piantonato_turno, domenica_ora, riposo_non_goduto, buono_pasto, inps_rate, irpef_rate, sindacato, cessione, addizionale_regionale, addizionale_comunale, altre_trattenute. Per ogni valore inserito, evidence deve descrivere ciò che è VISIVAMENTE leggibile nel PDF originale: pagina, etichetta stampata e valore nella sua cella. Non inventare citazioni OCR. Aggiungi labels con l’etichetta generica esatta stampata accanto al valore, senza dati personali. Non dedurre importi, non confondere imponibile, netto, trattenute, competenze o aliquote. Se una voce è ambigua o non compare, lascia null. Schema: {"month":null,"hours":{"worked":null,"night":null,"sunday":null,"holiday":null},"hourEvidence":{},"values":{"paga_base":null,"scatti":null,"altre_fisse":null,"ore_mensili":null,"ore_turno":null,"straordinario_perc":null,"straordinario_ora":null,"notturno_turno":null,"piantonato_turno":null,"domenica_ora":null,"riposo_non_goduto":null,"buono_pasto":null,"inps_rate":null,"irpef_rate":null,"sindacato":null,"cessione":null,"addizionale_regionale":null,"addizionale_comunale":null,"altre_trattenute":null},"evidence":{},"labels":{},"warnings":[]}\nTESTO:\n' + text
    : common + '\nEstrai ESCLUSIVAMENTE le righe dei servizi lavorativi. Per ogni servizio restituisci soltanto: date in YYYY-MM-DD, start_time in HH:MM, end_time in HH:MM e post (nome della postazione). Non trascrivere intestazioni, nominativi, indirizzi, note, descrizioni, causali, totali, riepiloghi o testo generico del PDF. Non inventare né abbreviare il nome della postazione: riportalo come compare, correggendo soltanto errori OCR evidenti. Mantieni una riga distinta per ogni postazione, anche se data e orari coincidono. Se la postazione non è leggibile lascia post vuoto e aggiungi un avviso; non sostituirla con testo indovinato. Non creare turni da date o orari incompleti. I turni che attraversano mezzanotte mantengono l’orario finale originale. Schema: {"shifts":[{"date":"","start_time":"","end_time":"","type":"turno","post":""}],"labels":{"date":"","start_time":"","end_time":"","post":""},"warnings":[]}\nTESTO:\n' + text;;
  const result = await model.generateContent([prompt + learnedText, originalDocument]);
  const parsed = parseJson(result?.response?.text?.() || result?.response?.text || "");
  return kind === "payroll" ? normalizePayroll(parsed) : normalizeShifts(parsed);
}
window.TurniGemini = { extractWithGemini };
