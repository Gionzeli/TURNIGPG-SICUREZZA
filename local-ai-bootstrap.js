const EXPECTED_SW_VERSION = "turnigpg-tg-v3.255";
const REQUIRED_ROLES = [
  "pdfjs-browser", "pdfjs-worker",
  "tesseract-browser", "tesseract-worker", "tesseract-core",
  "tesseract-ita", "tesseract-eng", "transformers-runtime", "transformers-wasm",
  "paddle-runtime", "paddle-det-model", "paddle-rec-model", "paddle-wasm"
];
const MULTI_FILE_ROLES = new Set(["tesseract-core", "transformers-wasm", "paddle-wasm"]);
const EXPECTED_ENTRYPOINTS = {
  "pdfjs-browser": "vendor/pdfjs/pdf.min.js",
  "pdfjs-worker": "vendor/pdfjs/pdf.worker.min.js",
  "tesseract-browser": "vendor/tesseract/tesseract.min.js",
  "tesseract-worker": "vendor/tesseract/worker.min.js",
  "tesseract-ita": "vendor/tesseract/lang/ita.traineddata.gz",
  "tesseract-eng": "vendor/tesseract/lang/eng.traineddata.gz",
  "transformers-runtime": "vendor/transformers/transformers.min.js",
  "paddle-runtime": "vendor/paddle/paddleocr.bundle.js",
  "paddle-det-model": "vendor/paddle/models/PP-OCRv6_small_det.tar",
  "paddle-rec-model": "vendor/paddle/models/PP-OCRv6_small_rec.tar"
};
const byRole = new Map();
const knownRoles = new Set(REQUIRED_ROLES);

function localPath(item) {
  if (!item || typeof item.path !== "string" ||
      !/^(vendor|models)\/[a-zA-Z0-9._/-]+$/.test(item.path) ||
      item.path.split("/").some(segment => !segment || segment === "." || segment === "..")) {
    throw new Error("Percorso asset AI non valido.");
  }
  return "./" + item.path;
}
async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("Risposta del servizio offline oltre 15 secondi: " + String(url));
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function loadClassicScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Componente AI locale non caricabile: " + src));
    document.head.append(script);
  });
}

async function ensureLocalAIServiceWorkerController() {
  if (!("serviceWorker" in navigator)) return false;
  try {
    // Always request the exact release worker, even when an older worker already
    // controls this page. A controller's mere presence does not mean its AI
    // asset cache matches this bootstrap release.
    await navigator.serviceWorker.register("./sw.js?v=" + EXPECTED_SW_VERSION, { updateViaCache: "none" });
    await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error("Attivazione del servizio offline oltre 20 secondi")),20000))]);
  } catch (error) {
    console.warn("Registrazione Service Worker AI locale non riuscita:", error);
    return false;
  }
  if (await verifyLocalAIServiceWorker()) return true;
  return new Promise(resolve => {
    let settled = false;
    const finish = async () => {
      if (settled) return;
      if (!(await verifyLocalAIServiceWorker())) return;
      settled = true;
      clearTimeout(timeout);
      navigator.serviceWorker.removeEventListener("controllerchange", changed);
      resolve(true);
    };
    const changed = () => { void finish(); };
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", changed);
      resolve(false);
    }, 30000);
    navigator.serviceWorker.addEventListener("controllerchange", changed);
    // The new worker may have activated between the first version check and
    // listener registration; check once more after attaching the listener.
    void finish();
  });
}

async function verifyLocalAIServiceWorker() {
  const controller = navigator.serviceWorker?.controller;
  if (!controller || typeof MessageChannel !== "function") return false;
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => { channel.port1.close(); channel.port2.close(); resolve(false); }, 3000);
    channel.port1.onmessage = event => {
      clearTimeout(timeout); channel.port1.close(); channel.port2.close();
      resolve(event.data?.version === EXPECTED_SW_VERSION);
    };
    controller.postMessage({ type: "DSM_LOCAL_AI_SW_VERSION" }, [channel.port2]);
  });
}
async function bootstrapLocalAI() {
  const response = await fetchWithTimeout("./local-ai-assets.json", { cache: "no-store", credentials: "same-origin" });
  if (!response.ok) throw new Error("Manifest AI locale non disponibile.");
  const manifest = await response.json();
  if (manifest?.schemaVersion !== 1 || typeof manifest.enabled !== "boolean" ||
      manifest.mode !== "bundled-offline" || !Array.isArray(manifest.assets) ||
      !Array.isArray(manifest.requiredRoles) ||
      manifest.requiredRoles.length !== REQUIRED_ROLES.length ||
      manifest.requiredRoles.some((role, index) => role !== REQUIRED_ROLES[index])) {
    throw new Error("Manifest AI locale non valido o non coerente con i ruoli essenziali.");
  }
  if (!manifest.enabled) {
    if (manifest.assets.length) throw new Error("Manifest AI disabilitato ma contiene asset.");
    window.LocalAIAssets = Object.freeze({ ready: false, reason: "asset-non-distribuiti" });
    return;
  }
  if (!(await ensureLocalAIServiceWorkerController()) || !(await verifyLocalAIServiceWorker())) {
    window.LocalAIAssets = Object.freeze({ ready: false, reason: "service-worker-offline-non-verificato" });
    return;
  }
  const seenPaths = new Set();
  for (const item of manifest.assets) {
    if (!item || !knownRoles.has(item.role)) throw new Error("Ruolo AI sconosciuto o non valido.");
    if (!MULTI_FILE_ROLES.has(item.role) && byRole.has(item.role)) throw new Error("Ruolo AI duplicato: " + item.role);
    localPath(item);
    if (seenPaths.has(item.path)) throw new Error("Percorso AI duplicato: " + item.path);
    seenPaths.add(item.path);
    if (item.role === "tesseract-core" && !item.path.startsWith("vendor/tesseract/core/")) {
      throw new Error("Core Tesseract fuori directory.");
    }
    const url = new URL(localPath(item), location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith(new URL("./", location.href).pathname)) {
      throw new Error("Asset AI fuori dall'origine/percorso dell'app.");
    }
    if (!byRole.has(item.role)) byRole.set(item.role, []);
    byRole.get(item.role).push(item);
    if (typeof item.version !== "string" || !item.version.trim() ||
        typeof item.license !== "string" || !item.license.trim() ||
        typeof item.source !== "string" || !item.source.trim() ||
        !Number.isSafeInteger(item.sizeBytes) || item.sizeBytes < 1 ||
        !/^[a-f0-9]{64}$/i.test(item.sha256 || "")) {
      throw new Error("Provenienza o integrità mancante per " + item.path);
    }
  }
  const missing = REQUIRED_ROLES.filter(role => !byRole.get(role)?.length);
  if (missing.length) throw new Error("Pacchetto AI incompleto: " + missing.join(", "));
  const first = role => byRole.get(role)[0];
  const model = manifest.model;
  if (!model || model.id !== "qwen2.5-0.5b-instruct" ||
      model.path !== "models/qwen2.5-0.5b-instruct" ||
      model.file !== "models/qwen2.5-0.5b-instruct/onnx/model_q4.onnx" ||
      !Number.isSafeInteger(model.sizeBytes) || model.sizeBytes < 1 ||
      !/^[a-f0-9]{64}$/i.test(model.sha256 || "")) {
    throw new Error("Modello Qwen locale assente o non corrispondente al checkpoint verificato.");
  }
  for (const [role, expectedPath] of Object.entries(EXPECTED_ENTRYPOINTS)) {
    if (!byRole.get(role).some(item => item.path === expectedPath)) throw new Error("Entry point mancante per " + role);
  }
  // Il Service Worker verifica SHA-256 e dimensione durante l'installazione
  // e marca la risposta in cache. Non rileggere e ricalcolare tutti i file
  // (modelli OCR/WASM anche molto grandi) a ogni importazione: su telefoni
  // questo lasciava l'interfaccia bloccata su "Preparazione lettura".
  for (const item of manifest.assets) {
    const assetUrl = new URL(localPath(item), location.href);
    const assetResponse = await fetchWithTimeout(assetUrl.href, { method: "GET", cache: "no-store", credentials: "same-origin" });
    if (!assetResponse.ok || assetResponse.headers.get("X-Local-AI-SHA256")?.toLowerCase() !== item.sha256.toLowerCase()) {
      throw new Error("Asset AI non presente nella cache verificata: " + item.path);
    }
  }
  await loadClassicScript(localPath(first("pdfjs-browser")));
  await loadClassicScript(localPath(first("tesseract-browser")));
  let qwenRuntimePromise = null;
  const loadQwenRuntime = () => {
    if (!qwenRuntimePromise) {
      qwenRuntimePromise = import(localPath(first("transformers-runtime"))).then(runtime => {
        if (runtime?.env?.backends?.onnx?.wasm) {
          runtime.env.backends.onnx.wasm.wasmPaths = new URL("./vendor/transformers/", location.href).href;
          runtime.env.backends.onnx.wasm.numThreads = 1;
        }
        runtime.env.allowRemoteModels = false;
        runtime.env.allowLocalModels = true;
        runtime.env.localModelPath = new URL("./models/", location.href).href;
        return runtime;
      }).catch(error => { qwenRuntimePromise = null; throw error; });
    }
    return qwenRuntimePromise;
  };
  window.LocalAIAssets = Object.freeze({
    ready: true, mode: "bundled-offline", loadQwenRuntime,
    capabilities: Object.freeze({ pdfText: true, ocr: true, tesseract: true, qwen: true, paddle: true })
  });
}
try { await bootstrapLocalAI(); }
catch (error) {
  window.LocalAIAssets = Object.freeze({ ready: false, reason: String(error?.message || error).slice(0, 180) });
  console.error("Avvio AI locale interrotto:", window.LocalAIAssets.reason);
}
