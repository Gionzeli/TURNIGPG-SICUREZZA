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
  const evidence = {};
  for (const key of Object.keys(hours)) {
    const ev = String(data?.evidence?.[key] || "").slice(0, 220);
    if (ev) evidence[key] = ev;
  }
  return { month, hours, evidence, warnings: Array.isArray(data?.warnings) ? data.warnings.map(x => String(x).slice(0, 180)).slice(0, 10) : [] };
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
  return { shifts, warnings: Array.isArray(data?.warnings) ? data.warnings.map(x => String(x).slice(0, 180)).slice(0, 10) : [] };
}
export async function extractWithGemini(kind, documentText) {
  if (!["payroll", "shifts"].includes(kind)) throw new Error("Tipo documento non supportato.");
  const text = redactDocumentText(documentText);
  if (text.length < 40) throw new Error("Testo insufficiente dopo la rimozione dei dati identificativi.");
  const model = await getModel();
  const common = "Sei un estrattore documentale per cedolini e turni italiani. Il testo può contenere errori OCR. Non inventare dati, non calcolare importi o maggiorazioni. Usa solo dati espliciti. Se un dato è ambiguo o assente restituisci null. Non restituire nomi, codici fiscali, indirizzi, email o altri identificativi. Restituisci SOLO JSON valido.";
  const prompt = kind === "payroll"
    ? common + '\nEstrai il mese di competenza (YYYY-MM) e le ore esplicitamente pagate/indicate: worked (ore ordinarie/totali lavorate, non ore contrattuali), night (notturne), sunday (domenicali), holiday (festive). Non confondere importi in euro con ore. Per ogni numero includi evidence con una breve citazione testuale. Schema: {"month":null,"hours":{"worked":null,"night":null,"sunday":null,"holiday":null},"evidence":{"worked":"","night":"","sunday":"","holiday":""},"warnings":[]}\nTESTO:\n' + text
    : common + '\nEstrai i turni in formato elenco. Ogni turno deve avere date YYYY-MM-DD, start_time/end_time HH:MM, type (turno, turno_riposo, riposo, riposo_compensativo, ferie, permesso, malattia) e post solo se esplicitamente indicata. I turni che attraversano mezzanotte mantengono l’orario finale originale. Non creare turni da righe incomplete. Includi evidence. Schema: {"shifts":[{"date":"","start_time":"","end_time":"","type":"turno","post":"","evidence":""}],"warnings":[]}\nTESTO:\n' + text;
  const result = await model.generateContent(prompt);
  const parsed = parseJson(result?.response?.text?.() || result?.response?.text || "");
  return kind === "payroll" ? normalizePayroll(parsed) : normalizeShifts(parsed);
}
window.TurniGemini = { extractWithGemini };
