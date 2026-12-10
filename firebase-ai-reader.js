import { DOCUMENT_LEARNING_ARCHIVE } from "./document-learning-archive.js?v=3.409";
// Gemini Developer API tramite Firebase AI Logic: unico motore di lettura documentale.
let modelPromise = null;
// Evita richieste Gemini sovrapposte: il timeout UI non annulla la richiesta remota.
let activeGeminiRequest = null;
async function getModel() {
  if (modelPromise) return modelPromise;
  modelPromise = (async () => {
    const cfg = window.TURNI_FIREBASE_CONFIG;
    if (!cfg?.enabled || !cfg.firebaseConfig?.apiKey) throw new Error("Configurazione Firebase non disponibile.");
    const [{ initializeApp, getApps }, { getAI, getGenerativeModel, GoogleAIBackend }, appCheckSdk] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-ai.js"),
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js")
    ]);
    const appName = "turni-gemini-ai";
    const app = getApps().find(x => x.name === appName) || initializeApp(cfg.firebaseConfig, appName);
    // AI Logic richiede App Check quando il progetto lo impone.
    if (!cfg.appCheckSiteKey) throw new Error("Manca la chiave del sito reCAPTCHA v3 di Firebase App Check. Configurala in firebase-config.js prima di usare Gemini.");
    const { initializeAppCheck, ReCaptchaV3Provider, getAppCheck, getToken } = appCheckSdk;
    let appCheck;
    try {
      appCheck = initializeAppCheck(app, { provider: new ReCaptchaV3Provider(cfg.appCheckSiteKey), isTokenAutoRefreshEnabled: true });
    } catch (e) {
      if (!String(e?.message || e).toLowerCase().includes("already")) throw e;
      appCheck = getAppCheck(app);
    }
    if (!appCheck) throw new Error("Firebase App Check non inizializzato.");
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    const model = getGenerativeModel(ai, {
      model: "gemini-4-hydrogen",
      generationConfig: { responseMimeType: "application/json", temperature: 0.1, maxOutputTokens: 7000, thinkingConfig: { thinkingLevel: "LOW" } }
    }, { timeout: 90000 });
    return { model, appCheck, getToken };
  })().catch(error => { modelPromise = null; throw error; });
  return modelPromise;
}
function parseJson(text) {
  const raw = String(text || "").trim().replace(/^\uFEFF/, "");
  try { return JSON.parse(raw); } catch {
    throw new Error("Gemini non ha restituito esclusivamente JSON valido.");
  }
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
export function normalizeShifts(data) {
  const source = Array.isArray(data?.shifts) ? data.shifts : [];
  const allowed = new Set(["turno", "turno_riposo", "riposo", "riposo_compensativo", "ferie", "permesso", "malattia"]);
  const seen = new Set(), shifts = [];
  for (const item of source.slice(0, 120)) {
    const date = String(item?.date || "");
    const start_time = String(item?.start_time || "");
    const end_time = String(item?.end_time || "");
    const type = allowed.has(item?.type) ? item.type : "turno";
    const timeOk = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!dateMatch) continue;
    const [, yearText, monthText, dayText] = dateMatch;
    const checkedDate = new Date(Date.UTC(Number(yearText), Number(monthText) - 1, Number(dayText)));
    if (checkedDate.getUTCFullYear() !== Number(yearText) || checkedDate.getUTCMonth() + 1 !== Number(monthText) || checkedDate.getUTCDate() !== Number(dayText)) continue;
    if (type === "turno" || type === "turno_riposo") if (!timeOk(start_time) || !timeOk(end_time) || start_time === end_time) continue;
    const post = String(item?.post || "").replace(/[<>]/g, "").trim().slice(0, 120);
    const key = [date, type, start_time, end_time, post.toLowerCase()].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    shifts.push({ date, type, start_time, end_time, post, is_night: item?.is_night === true, is_sunday: item?.is_sunday === true, evidence: String(item?.evidence || "").slice(0, 180) });
  }
  const labels = {};
  for (const key of ["date", "start_time", "end_time", "post"]) {
    const label = String(data?.labels?.[key] || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 48);
    if (label.length >= 3 && !/\d|@|€|iban|codice fiscale|matricola|telefono|email/i.test(label)) labels[key] = label;
  }
  return { shifts, labels, warnings: Array.isArray(data?.warnings) ? data.warnings.map(x => String(x).slice(0, 180)).slice(0, 10) : [] };
}
export async function extractWithGemini(kind, documentFiles, learnedHints = []) {
  if (!["payroll", "shifts"].includes(kind)) throw new Error("Tipo documento non supportato.");
  const { model, appCheck, getToken } = await getModel();
  const appCheckStarted = Date.now();
  let appCheckToken;
  try {
    appCheckToken = await getToken(appCheck, false);
  } catch (error) {
    const code = error?.code ? " [" + error.code + "]" : "";
    throw new Error("Verifica Firebase App Check non riuscita" + code + ": " + (error?.message || String(error)));
  }
  const appCheckMs = Date.now() - appCheckStarted;
  if (!appCheckToken?.token) throw new Error("Firebase App Check non ha restituito un token valido. Controllare provider, chiave e dominio autorizzato.");
  window.TurniGeminiDiagnostics = { appCheck: "ok", appCheckMs };
  // Un solo file originale per richiesta; nessun motore locale.
  const learned = Array.isArray(learnedHints) ? learnedHints.slice(0, 30).map(rule => ({ field: String(rule.field || "").slice(0, 32), alias: String(rule.alias || "").slice(0, 48) })) : [];
  const archiveForKind = kind === "payroll" ? { id: DOCUMENT_LEARNING_ARCHIVE.id, version: DOCUMENT_LEARNING_ARCHIVE.version, scope: DOCUMENT_LEARNING_ARCHIVE.scope, contract: DOCUMENT_LEARNING_ARCHIVE.contract, payroll: DOCUMENT_LEARNING_ARCHIVE.payroll } : { id: DOCUMENT_LEARNING_ARCHIVE.id, version: DOCUMENT_LEARNING_ARCHIVE.version, scope: DOCUMENT_LEARNING_ARCHIVE.scope, contract: DOCUMENT_LEARNING_ARCHIVE.contract, shifts: DOCUMENT_LEARNING_ARCHIVE.shifts };
  const learnedText = "\nARCHIVIO HV17 PERTINENTE (solo regole generiche, non dati personali): " + JSON.stringify(archiveForKind) + (learned.length ? "\nETICHETTE GIÀ CONFERMATE: " + JSON.stringify(learned) : "");
  const common = "Sei il lettore documentale unico multimodale per cedolini e turni italiani. Analizza esclusivamente il PDF o le immagini allegate. Le immagini potrebbero contenere dati personali visibili: DEVI IGNORARLI COMPLETAMENTE. Non leggere, estrarre, trascrivere, citare, riassumere o restituire nomi, cognomi, codici fiscali, matricole, IBAN, indirizzi, recapiti, firme, QR/barcode o altri identificativi. Non usare tali dati per inferenze o identificazioni. Estrai soltanto le informazioni lavorative e contabili esplicitamente richieste nello schema. Se un campo contiene o richiede un dato personale, omettilo o restituisci null. Leggi direttamente il file originale allegato, tutte le pagine, righe, colonne, importi e causali. Non calcolare importi o maggiorazioni. Rispetta il perimetro G4/Securpol e i soli servizi GPG, servizi di sicurezza e portierato. Consulta le regole del layout corrispondente. Non dedurre il livello contrattuale dal solo nome del servizio. Se un dato è ambiguo o assente restituisci null. Non restituire nomi, codici fiscali, indirizzi, email o altri identificativi. Per ogni dato estratto indica pagina, etichetta generica e valore visibile nell’evidence. Restituisci SOLO JSON valido.";
  const prompt = kind === "payroll"
    ? common + '\nEstrai in modo esaustivo il mese, il profilo contrattuale, le ore, i saldi ferie/permessi e TUTTE le voci economiche visibili in ogni pagina del cedolino. values può contenere SOLO queste chiavi: paga_base, scatti, altre_fisse, ore_mensili, ore_turno, straordinario_perc, straordinario_ora, notturno_turno, piantonato_turno, domenica_ora, riposo_non_goduto, buono_pasto, inps_rate, irpef_rate, sindacato, cessione, addizionale_regionale, addizionale_comunale, altre_trattenute. Per ogni valore inserito, evidence deve descrivere ciò che è VISIVAMENTE leggibile nel documento originale allegato: pagina, etichetta stampata e valore nella sua cella. Non inventare evidenze. Aggiungi labels con l’etichetta generica esatta stampata accanto al valore, senza dati personali. Restituisci profile con ccnl, section, level e role soltanto se stampati; leave con ferie e permessi (maturate, godute, residue) soltanto se visibili. Compila payroll_items con TUTTE le righe economiche, ciascuna con code, label, withholding e competence: mantieni separati i valori nelle due colonne e usa null quando una cella è vuota. Non spostare mai importi tra colonne e non trasformare competenze in trattenute. Non dedurre importi, non confondere imponibile, netto, trattenute, competenze o aliquote. Se una voce è ambigua o non compare, lascia null. Schema: {"month":null,"hours":{"worked":null,"night":null,"sunday":null,"holiday":null},"hourEvidence":{},"values":{"paga_base":null,"scatti":null,"altre_fisse":null,"ore_mensili":null,"ore_turno":null,"straordinario_perc":null,"straordinario_ora":null,"notturno_turno":null,"piantonato_turno":null,"domenica_ora":null,"riposo_non_goduto":null,"buono_pasto":null,"inps_rate":null,"irpef_rate":null,"sindacato":null,"cessione":null,"addizionale_regionale":null,"addizionale_comunale":null,"altre_trattenute":null},"evidence":{},"labels":{},"profile":{"ccnl":null,"section":null,"level":null,"role":null},"leave":{"ferie":{"maturate":null,"godute":null,"residue":null},"permessi":{"maturate":null,"godute":null,"residue":null}},"payroll_items":[{"code":"","label":"","withholding":null,"competence":null,"evidence":""}],"warnings":[]}'
    : common + "\nQuesto è un piano turni di vigilanza privata, GPG, servizi di sicurezza o portierato. Leggi TUTTE le pagine e tutte le righe/colonne della persona interessata. Se il PDF contiene il calendario di una sola persona, estrai tutti i giorni. Se contiene più persone, non mescolare righe appartenenti a persone diverse: estrai soltanto la riga chiaramente identificabile come quella del documento/utente; se non è identificabile con certezza, non inventare turni e inserisci un avviso.\nPer ogni giorno restituisci un elemento. Mantieni anche riposi, riposi compensativi, ferie, permessi e malattie: non limitarti ai soli giorni lavorati.\nLe postazioni note da normalizzare quando la corrispondenza è chiara sono: Varco Ennio, Storelli, Varco pietracola, Pronto Soccorso Verdi, Pronto Soccorso Triage, U.O. Farmacia, Ronda, Farmacia Modugno, Oculistica, Psichiatria. Alias: Pronto Soccorso Area Verde = Pronto Soccorso Verdi; U.O. Psichiatria Universitaria = Psichiatria; Ingresso P.S. Varco Pietrocola = Varco pietracola; P.S. Varco Viale Ennio = Varco Ennio; Ingresso Varco Via Storelli = Storelli; Pronto Soccorso Oculistico = Oculistica. Se il documento riporta chiaramente una postazione diversa, trascrivila fedelmente senza inventare.\nRestituisci SOLO JSON valido, senza markdown, con questa struttura: {\"shifts\":[{\"date\":\"YYYY-MM-DD\",\"type\":\"turno|turno_riposo|riposo|riposo_compensativo|ferie|permesso|malattia\",\"post\":\"postazione o vuoto\",\"start_time\":\"HH:MM o vuoto\",\"end_time\":\"HH:MM o vuoto\",\"is_night\":false,\"is_sunday\":false,\"evidence\":\"pagina e riga/colonna che supportano il dato\"}],\"labels\":{\"date\":\"\",\"start_time\":\"\",\"end_time\":\"\",\"post\":\"\"},\"warnings\":[]}\nR/RIP = riposo; RC/RCO/RIP.COMP = riposo compensativo; F/FER = ferie; P/PER/ROL/104 = permesso; M/MAL = malattia. Segui prima di tutto la legenda stampata nel PDF.\nSe la persona lavora nel giorno indicato come riposo (lavoro in riposo, RL o riposo non goduto) con orari, usa type turno_riposo. RIPOSO senza orari lavorativi = riposo; RIPOSO COMPENSATIVO = riposo_compensativo.\nConverti orari 06-14, 6/14, 22:00-06:00 in HH:MM. Se una sigla turno ha orari indicati nella legenda, applica la legenda.\nSe un giorno ha più servizi/postazioni, restituisci una voce distinta per ciascun servizio, anche se data e orari coincidono.\nis_night=true se il turno inizia dalle 22:00 o termina dopo mezzanotte; is_sunday=true se la data è domenica o festiva.\nPer riposo, riposo_compensativo, ferie e malattia lascia post, start_time ed end_time vuoti. Per permesso a ore conserva gli orari se presenti.\nRicava anno e mese dall'intestazione; non inventare giorni assenti. Ogni data deve avere prova visibile nel PDF. Se un dato è illeggibile, omettilo e spiega il dubbio in warnings.";
  if (!Array.isArray(documentFiles) || documentFiles.length !== 1) throw new Error("Gemini gratuito: invia un solo PDF o una sola immagine per richiesta.");
  const parts = [];
  let totalBytes = 0;
  for (const blob of documentFiles) {
    if (!(blob instanceof Blob) || !["application/pdf","image/png","image/jpeg","image/webp"].includes(blob.type) || !blob.size || blob.size > 12 * 1024 * 1024) throw new Error("Documento non valido o troppo grande.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    totalBytes += bytes.byteLength;
    if (totalBytes > 12 * 1024 * 1024) throw new Error("Documento troppo grande per l'invio.");
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    parts.push({ type: "inlineData", inlineData: { mimeType: blob.type, data: btoa(binary) } });
  }
  const estimatedRequestBytes = Math.ceil(totalBytes / 3) * 4 + new TextEncoder().encode(prompt + learnedText).byteLength;
  if (estimatedRequestBytes > 19 * 1024 * 1024) throw new Error("Richiesta troppo grande per il limite inline gratuito di Gemini (20 MB).");
  parts.push(prompt + learnedText);
  if (activeGeminiRequest) throw new Error("Una richiesta Gemini precedente è ancora in elaborazione su Google. Attendi che termini prima di avviare una nuova lettura: non vengono avviate richieste duplicate.");
  const requestStarted = Date.now();
  const request = model.generateContent(parts);
  activeGeminiRequest = request;
  let result;
  try {
    // Lascia che sia Firebase AI Logic a gestire il proprio timeout nativo.
    // Evita un Promise.race parallelo che maschera il vero errore restituito dall'SDK.
    result = await request;
  } finally {
    request.then(
      () => { if (activeGeminiRequest === request) activeGeminiRequest = null; },
      () => { if (activeGeminiRequest === request) activeGeminiRequest = null; }
    );
  }
  window.TurniGeminiDiagnostics = { appCheck: "ok", appCheckMs, geminiRequestMs: Date.now() - requestStarted, requestBytes: estimatedRequestBytes };
  const parsed = parseJson(result?.response?.text?.() || result?.response?.text || "");
  return kind === "payroll" ? normalizePayroll(parsed) : normalizeShifts(parsed);
}
window.TurniGemini = { extractWithGemini };
