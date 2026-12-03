import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testRootIndex = process.argv.indexOf("--test-root");
const testRoot = testRootIndex >= 0 ? process.argv[testRootIndex + 1] : null;
if (testRootIndex >= 0 && (!testRoot || testRoot.startsWith("--"))) {
  console.error("--test-root richiede una directory di fixture");
  process.exit(2);
}
const root = testRootIndex >= 0
  ? path.resolve(testRoot)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(root, "local-ai-assets.json");
const requiredRoles = ["pdfjs-browser","pdfjs-worker","tesseract-browser","tesseract-worker","tesseract-core","tesseract-ita","tesseract-eng","transformers-runtime","transformers-wasm","paddle-runtime","paddle-det-model","paddle-rec-model","paddle-wasm"];
const multiFileRoles = new Set(["tesseract-core","transformers-wasm","paddle-wasm"]);
const requireReady = process.argv.includes("--require-ready");
try {
  const rootStat = await lstat(root);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    console.error("ERRORE PACCHETTO AI LOCALE: root non è una directory reale");
    process.exit(1);
  }
} catch {
  console.error("ERRORE PACCHETTO AI LOCALE: root non accessibile");
  process.exit(1);
}
const exactPaths = {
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

function fail(message) {
  console.error("ERRORE PACCHETTO AI LOCALE:", message);
  process.exitCode = 1;
}

let manifest;
try {
  manifest = JSON.parse(await readFile(manifestPath, "utf8"));
} catch (error) {
  fail("local-ai-assets.json non leggibile: " + error.message);
  process.exit();
}

if (manifest.schemaVersion !== 1 || typeof manifest.enabled !== "boolean" ||
    manifest.mode !== "bundled-offline" || !Array.isArray(manifest.assets) ||
    !Array.isArray(manifest.requiredRoles)) {
  fail("schema manifest non valido");
  process.exit();
}
const declaredRoles = manifest.requiredRoles;
if (declaredRoles.length !== requiredRoles.length ||
    requiredRoles.some((role, index) => declaredRoles[index] !== role)) {
  fail("requiredRoles non corrisponde al contratto canonico degli asset AI");
  process.exit();
}
if (!manifest.enabled) {
  if (manifest.assets.length !== 0) {
    fail("manifest disabilitato ma contiene asset");
    process.exit();
  }
  console.log("AI LOCALE NON DISTRIBUITA: il manifest è disabilitato; nessun asset verrà scaricato all'avvio.");
  if (requireReady) fail("release bloccata: asset locali non ancora confezionati");
  process.exit();
}

const seenRoles = new Set();
const knownRoles = new Set(requiredRoles);
const seenPaths = new Set();
for (const item of manifest.assets) {
  if (!item || typeof item.role !== "string" || typeof item.path !== "string") {
    fail("voce asset incompleta");
    continue;
  }
  if (!knownRoles.has(item.role)) {
    fail("ruolo asset sconosciuto: " + item.role);
    continue;
  }
  if (!/^(vendor|models)\/[a-zA-Z0-9._\/-]+$/.test(item.path) ||
      item.path.split("/").some(segment => !segment || segment === "." || segment === "..")) {
    fail("percorso non consentito: " + item.path);
    continue;
  }
  if (seenPaths.has(item.path)) {
    fail("percorso duplicato: " + item.path);
    continue;
  }
  if (!multiFileRoles.has(item.role) && seenRoles.has(item.role)) {
    fail("ruolo non ripetibile: " + item.role);
    continue;
  }
  seenPaths.add(item.path);
  seenRoles.add(item.role);
  if (item.role === "tesseract-core" && !item.path.startsWith("vendor/tesseract/core/")) fail("core Tesseract fuori directory");
  if (item.role === "transformers-wasm" && !item.path.startsWith("vendor/transformers/")) fail("WASM Transformers fuori directory");
  if (item.role === "paddle-wasm" && !item.path.startsWith("vendor/paddle/ort/")) fail("WASM PaddleOCR fuori directory");
  if (!Number.isSafeInteger(item.sizeBytes) || item.sizeBytes < 1 ||
      !/^[a-f0-9]{64}$/i.test(item.sha256 || "") ||
      typeof item.version !== "string" || !item.version.trim() ||
      typeof item.license !== "string" || !item.license.trim() ||
      typeof item.source !== "string" || !item.source.trim()) {
    fail("metadati/versione/licenza/origine/hash mancanti: " + item.path);
    continue;
  }
  const absolute = path.resolve(root, item.path);
  if (!absolute.startsWith(root + path.sep)) {
    fail("percorso fuori dal progetto: " + item.path);
    continue;
  }
  try {
    const segments = item.path.split("/");
    let cursor = root;
    let unsafePath = false;
    for (let index = 0; index < segments.length; index += 1) {
      cursor = path.join(cursor, segments[index]);
      const segmentStat = await lstat(cursor);
      if (segmentStat.isSymbolicLink() ||
          (index < segments.length - 1 && !segmentStat.isDirectory())) {
        unsafePath = true;
        break;
      }
      if (index === segments.length - 1 &&
          (!segmentStat.isFile() || segmentStat.size !== item.sizeBytes)) {
        fail("dimensione o tipo file errato: " + item.path);
        unsafePath = true;
        break;
      }
    }
    if (unsafePath) {
      fail("percorso attraversa un collegamento simbolico o una directory non valida: " + item.path);
      continue;
    }
    const bytes = await readFile(absolute);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest.toLowerCase() !== item.sha256.toLowerCase()) {
      fail("SHA-256 errato: " + item.path);
    }
  } catch {
    fail("asset mancante o directory non accessibile: " + item.path);
  }
}
const missing = requiredRoles.filter(role => !seenRoles.has(role));
if (manifest.enabled) {
  const model = manifest.model;
  const expectedModel = "models/qwen2.5-0.5b-instruct/onnx/model_q4.onnx";
  if (!model || model.id !== "qwen2.5-0.5b-instruct" || model.file !== expectedModel ||
      model.path !== "models/qwen2.5-0.5b-instruct" ||
      !Number.isSafeInteger(model.sizeBytes) || model.sizeBytes < 1 ||
      !/^[a-f0-9]{64}$/i.test(model.sha256 || "") ||
      (!testRoot && (model.sizeBytes < 700000000 || model.sha256 !== "09235a3b1c135cd04ef570e5053b5c079e028078a2cc5f76ba6a251e91bf3296"))) {
    fail("metadati modello Qwen mancanti o non corrispondenti al checkpoint approvato");
  } else {
    const modelPath = path.join(root, expectedModel);
    try {
      const modelStat = await lstat(modelPath);
      if (!modelStat.isFile() || modelStat.isSymbolicLink() || modelStat.size !== model.sizeBytes) {
        fail("dimensione o tipo del modello Qwen errato");
      } else {
        const hash = createHash("sha256");
        for await (const chunk of createReadStream(modelPath)) hash.update(chunk);
        if (hash.digest("hex") !== model.sha256) fail("SHA-256 del modello Qwen errato");
      }
    } catch { fail("modello Qwen mancante o non leggibile"); }
  }
}
if (missing.length) fail("ruoli mancanti: " + missing.join(", "));
for (const [role, expectedPath] of Object.entries(exactPaths)) {
  if (!manifest.assets.some(item => item.role === role && item.path === expectedPath)) {
    fail("entrypoint richiesto mancante per " + role + ": " + expectedPath);
  }
}
if (!process.exitCode) console.log("PASS: tutti gli asset AI locali hanno versione, licenza, origine, dimensione e SHA-256 verificati.");
