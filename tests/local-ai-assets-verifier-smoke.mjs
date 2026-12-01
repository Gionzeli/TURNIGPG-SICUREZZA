import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const verifier = path.join(repoRoot, "tools/verify-local-ai-assets.mjs");
const roles = [
  "pdfjs-browser", "pdfjs-worker",
  "tesseract-browser", "tesseract-worker", "tesseract-core", "tesseract-ita", "tesseract-eng",
  "paddle-wrapper", "paddle-model", "onnxruntime-wasm",
  "transformers-runtime", "qwen-model"
];
const sourceFiles = [
  "tools/verify-local-ai-assets.mjs",
  "sw.js",
  "local-ai-bootstrap.js",
  "tests/browser/local-ai-enabled-integration.mjs"
];

function extractStringList(source, expression, label) {
  const match = source.match(expression);
  if (!match) throw new Error("Contratto AI non trovato in " + label);
  return [...match[1].matchAll(/"([^"]+)"/g)].map(entry => entry[1]);
}

const sourceTexts = await Promise.all(sourceFiles.map(file => readFile(path.join(repoRoot, file), "utf8")));
const canonicalRoles = JSON.stringify(roles);
for (let index = 0; index < sourceTexts.length; index += 1) {
  const file = sourceFiles[index];
  const required = extractStringList(sourceTexts[index],
    /const\s+(?:requiredRoles|REQUIRED_ROLES|ROLES)\s*=\s*\[([\s\S]*?)\];/, file);
  if (JSON.stringify(required) !== canonicalRoles) {
    throw new Error("Elenco ruoli AI divergente in " + file);
  }
  const multi = file === "tests/browser/local-ai-enabled-integration.mjs"
    ? (() => {
        const match = sourceTexts[index].match(/const\s+MULTI_FILES\s*=\s*\{([\s\S]*?)\n\};/);
        if (!match) throw new Error("Ruoli multi-file non trovati in " + file);
        return [...match[1].matchAll(/"([^"]+)"\s*:/g)].map(entry => entry[1]);
      })()
    : extractStringList(sourceTexts[index],
      /(?:const\s+multiFileRoles\s*=\s*new Set|const\s+MULTI_FILE_ROLES\s*=\s*new Set)\(\[([\s\S]*?)\]\)/, file);
  const expectedMulti = ["tesseract-core", "paddle-model", "onnxruntime-wasm", "qwen-model"];
  if (JSON.stringify(multi) !== JSON.stringify(expectedMulti)) {
    throw new Error("Ruoli multi-file AI divergenti in " + file);
  }
}
console.log("PASS — contratto ruoli AI coerente tra verificatore, Service Worker, bootstrap e test browser.");

const exactPaths = {
  "pdfjs-browser": "vendor/pdfjs/pdf.min.js",
  "pdfjs-worker": "vendor/pdfjs/pdf.worker.min.js",
  "tesseract-browser": "vendor/tesseract/tesseract.min.js",
  "tesseract-worker": "vendor/tesseract/worker.min.js",
  "tesseract-ita": "vendor/tesseract/lang/ita.traineddata.gz",
  "tesseract-eng": "vendor/tesseract/lang/eng.traineddata.gz",
  "paddle-wrapper": "vendor/paddleocr/local-paddleocr.js",
  "transformers-runtime": "vendor/transformers/transformers.min.js",
  "tesseract-core": "vendor/tesseract/core/core.wasm",
  "paddle-model": "models/paddleocr/pp-ocrv6/model.onnx",
  "onnxruntime-wasm": "vendor/onnxruntime/ort-wasm.wasm",
  "qwen-model": "models/qwen2.5-0.5b-instruct/model.safetensors"
};

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "dsm-local-ai-verifier-"));
  const assets = [];
  for (const role of roles) {
    const assetPath = exactPaths[role];
    const bytes = Buffer.from("synthetic-fixture:" + role);
    const absolute = path.join(root, assetPath);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, bytes);
    assets.push({
      role,
      path: assetPath,
      sizeBytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      version: "fixture-1",
      license: "TEST-ONLY",
      source: "synthetic-fixture"
    });
  }
  return {
    root,
    manifest: { schemaVersion: 1, enabled: true, mode: "bundled-offline", requiredRoles: [...roles], assets }
  };
}

async function check(name, mutate, expectedPass) {
  const f = await fixture();
  try {
    await mutate(f.manifest, f.root);
    await writeFile(path.join(f.root, "local-ai-assets.json"), JSON.stringify(f.manifest));
    const result = spawnSync(process.execPath, [verifier, "--test-root", f.root], { encoding: "utf8" });
    const passed = result.status === 0;
    if (passed !== expectedPass) {
      throw new Error(name + " — esito inatteso (status " + result.status + "):\n" + result.stdout + result.stderr);
    }
    console.log("PASS — " + name);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
}

await check("fixture sintetica completa accettata", () => {}, true);
await check("manifest disabilitato con asset rifiutato", m => { m.enabled = false; }, false);
await check("requiredRoles alterato rifiutato", m => { m.requiredRoles.pop(); }, false);
await check("ordine requiredRoles non canonico rifiutato", m => { [m.requiredRoles[0], m.requiredRoles[1]] = [m.requiredRoles[1], m.requiredRoles[0]]; }, false);
await check("più file dello stesso ruolo accettati", async (m, root) => {
  const bytes = Buffer.from("synthetic-fixture:extra-qwen-shard");
  const assetPath = "models/qwen2.5-0.5b-instruct/model-00002.safetensors";
  await mkdir(path.dirname(path.join(root, assetPath)), { recursive: true });
  await writeFile(path.join(root, assetPath), bytes);
  m.assets.push({ ...m.assets.find(item => item.role === "qwen-model"), path: assetPath,
    sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
}, true);

for (const [role, assetPath] of [
  ["tesseract-core", "vendor/tesseract/core/core-extra.wasm"],
  ["paddle-model", "models/paddleocr/pp-ocrv6/det/extra.onnx"],
  ["onnxruntime-wasm", "vendor/onnxruntime/ort-wasm-simd-threaded.jsep.wasm"]
]) {
  await check("file multipli ammessi per " + role, async (m, root) => {
    const bytes = Buffer.from("synthetic-fixture:extra:" + role);
    await mkdir(path.dirname(path.join(root, assetPath)), { recursive: true });
    await writeFile(path.join(root, assetPath), bytes);
    m.assets.push({ ...m.assets.find(item => item.role === role), path: assetPath,
      sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
  }, true);
}
for (const [role, assetPath] of [
  ["tesseract-core", "vendor/tesseract/lang/core-extra.wasm"],
  ["paddle-model", "models/paddleocr/other-version/extra.onnx"],
  ["onnxruntime-wasm", "vendor/other-runtime/extra.wasm"],
  ["qwen-model", "models/other-qwen/extra.safetensors"]
]) {
  await check("directory non valida rifiutata per " + role, async (m, root) => {
    const bytes = Buffer.from("synthetic-fixture:wrong-dir:" + role);
    await mkdir(path.dirname(path.join(root, assetPath)), { recursive: true });
    await writeFile(path.join(root, assetPath), bytes);
    m.assets.push({ ...m.assets.find(item => item.role === role), path: assetPath,
      sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
  }, false);
}
await check("ruolo dati lingua non ripetibile", async (m, root) => {
  const bytes = Buffer.from("synthetic-fixture:second-language");
  const assetPath = "vendor/tesseract/lang/fra.traineddata.gz";
  await mkdir(path.dirname(path.join(root, assetPath)), { recursive: true });
  await writeFile(path.join(root, assetPath), bytes);
  m.assets.push({ ...m.assets.find(item => item.role === "tesseract-ita"), path: assetPath,
    sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
}, false);
await check("runtime Transformers non ripetibile", async (m, root) => {
  const bytes = Buffer.from("synthetic-fixture:second-transformers");
  const assetPath = "vendor/transformers/second-runtime.js";
  await mkdir(path.dirname(path.join(root, assetPath)), { recursive: true });
  await writeFile(path.join(root, assetPath), bytes);
  m.assets.push({ ...m.assets.find(item => item.role === "transformers-runtime"), path: assetPath,
    sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
}, false);
await check("entrypoint con ruolo singolo duplicato rifiutato", m => { m.assets.push({ ...m.assets[0], path: "vendor/pdfjs/second-entrypoint.js" }); }, false);
await check("ruolo sconosciuto rifiutato", m => { m.assets.push({ ...m.assets[0], role: "unknown-role", path: "vendor/extra/unknown.js" }); }, false);
await check("origine asset mancante rifiutata", m => { delete m.assets.find(item => item.role === "qwen-model").source; }, false);
await check("origine asset vuota rifiutata", m => { m.assets.find(item => item.role === "qwen-model").source = "   "; }, false);
await check("percorso duplicato rifiutato", m => { m.assets[1].path = m.assets[0].path; }, false);
await check("percorso traversal rifiutato", m => { m.assets[0].path = "vendor/../outside.js"; }, false);
await check("entrypoint non canonico rifiutato", m => { m.assets[0].path = "vendor/pdfjs/other.js"; }, false);
await check("hash errato rifiutato", m => { m.assets[0].sha256 = "0".repeat(64); }, false);
await check("metadati licenza mancanti rifiutati", m => { delete m.assets[0].license; }, false);
await check("ruolo richiesto mancante rifiutato", m => { m.assets.pop(); }, false);
{
  const f = await fixture();
  const linkRoot = f.root + "-link";
  try {
    await writeFile(path.join(f.root, "local-ai-assets.json"), JSON.stringify(f.manifest));
    await symlink(f.root, linkRoot, "dir");
    const result = spawnSync(process.execPath, [verifier, "--test-root", linkRoot], { encoding: "utf8" });
    if (result.status === 0) throw new Error("root simbolica accettata");
    console.log("PASS — root del pacchetto simbolica rifiutata");
  } finally {
    await rm(linkRoot, { recursive: true, force: true });
    await rm(f.root, { recursive: true, force: true });
  }
}
await check("directory intermedia simbolica rifiutata", async (m, root) => {
  const linkPath = path.join(root, "vendor/pdfjs");
  const targetPath = path.join(root, "outside-target");
  await rm(linkPath, { recursive: true, force: true });
  await mkdir(targetPath, { recursive: true });
  const bytes = Buffer.from("synthetic-fixture:pdfjs-browser");
  await writeFile(path.join(targetPath, "pdf.min.js"), bytes);
  await symlink(targetPath, linkPath, "dir");
}, false);


const versionFiles = [
  "sw.js",
  "local-ai-bootstrap.js",
  "index.html",
  "tests/browser/local-ai-enabled-integration.mjs",
  "tests/browser/run-playwright.mjs"
];
const versionTexts = await Promise.all(versionFiles.map(file => readFile(path.join(repoRoot, file), "utf8")));
const swVersionMatch = versionTexts[0].match(/const VERSION=CACHE_PREFIX\+"([^"]+)"/);
if (!swVersionMatch) throw new Error("Versione Service Worker non trovata");
const canonicalVersion = "turnigpg-tg-v" + swVersionMatch[1];
for (let index = 1; index < versionTexts.length; index += 1) {
  if (!versionTexts[index].includes(canonicalVersion)) {
    throw new Error("Versione Service Worker divergente in " + versionFiles[index]);
  }
}
const bootstrapVersion = versionTexts[1].match(/EXPECTED_SW_VERSION\s*=\s*"([^"]+)"/);
if (!bootstrapVersion || bootstrapVersion[1] !== canonicalVersion) {
  throw new Error("Versione attesa dal bootstrap divergente");
}
console.log("PASS — versione Service Worker coerente tra cache, bootstrap, registrazione app e test browser.");
