import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, writeFile, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";

const root = process.cwd();
const deps = path.join(root, ".build/local-ai/node_modules");
const coreDir = path.join(deps, "tesseract.js-core");
const tessVersion = "5.1.1";
const pdfVersion = "3.11.174";
const tessdataCommit = "87416418657359cb625c412a48b6e1d6d41c29bd";
const roles = [
  "pdfjs-browser", "pdfjs-worker", "tesseract-browser", "tesseract-worker",
  "tesseract-core", "tesseract-ita", "tesseract-eng", "transformers-runtime", "transformers-wasm",
  "paddle-runtime", "paddle-det-model", "paddle-rec-model", "paddle-wasm"
];
const files = [
  ["pdfjs-browser", "vendor/pdfjs/pdf.min.js", pdfVersion, "Apache-2.0", "pdfjs-dist@3.11.174"],
  ["pdfjs-worker", "vendor/pdfjs/pdf.worker.min.js", pdfVersion, "Apache-2.0", "pdfjs-dist@3.11.174"],
  ["tesseract-browser", "vendor/tesseract/tesseract.min.js", tessVersion, "Apache-2.0", "tesseract.js@5.1.1"],
  ["tesseract-worker", "vendor/tesseract/worker.min.js", tessVersion, "Apache-2.0", "tesseract.js@5.1.1"],
  ["tesseract-ita", "vendor/tesseract/lang/ita.traineddata.gz", tessdataCommit, "Apache-2.0", "tesseract-ocr/tessdata_fast"],
  ["tesseract-eng", "vendor/tesseract/lang/eng.traineddata.gz", tessdataCommit, "Apache-2.0", "tesseract-ocr/tessdata_fast"],
  ["paddle-runtime", "vendor/paddle/paddleocr.bundle.js", "0.4.2", "Apache-2.0", "@paddleocr/paddleocr-js@0.4.2"],
  ["paddle-det-model", "vendor/paddle/models/PP-OCRv6_small_det.tar", "PP-OCRv6-small", "Apache-2.0", "PaddleOCR official PP-OCRv6 small detection model"],
  ["paddle-rec-model", "vendor/paddle/models/PP-OCRv6_small_rec.tar", "PP-OCRv6-small", "Apache-2.0", "PaddleOCR official PP-OCRv6 small recognition model"]
];
for (const dir of ["vendor/pdfjs", "vendor/tesseract/core", "vendor/tesseract/lang", "vendor/transformers", "vendor/paddle/ort", "vendor/licenses", "models/qwen2.5-0.5b-instruct/onnx"]) {
  await mkdir(path.join(root, dir), { recursive: true });
}
const copies = [
  [path.join(deps, "pdfjs-dist/legacy/build/pdf.min.js"), "vendor/pdfjs/pdf.min.js"],
  [path.join(deps, "pdfjs-dist/legacy/build/pdf.worker.min.js"), "vendor/pdfjs/pdf.worker.min.js"],
  [path.join(deps, "tesseract.js/dist/tesseract.min.js"), "vendor/tesseract/tesseract.min.js"],
  [path.join(deps, "tesseract.js/dist/worker.min.js"), "vendor/tesseract/worker.min.js"]
];
for (const [source, target] of copies) await copyFile(source, path.join(root, target));
const transformersDist = path.join(deps, "@huggingface/transformers/dist");
await copyFile(path.join(transformersDist, "transformers.min.js"), path.join(root, "vendor/transformers/transformers.min.js"));
await copyFile(path.join(transformersDist, "ort-wasm-simd-threaded.jsep.mjs"), path.join(root, "vendor/transformers/ort-wasm-simd-threaded.jsep.mjs"));
await copyFile(path.join(transformersDist, "ort-wasm-simd-threaded.jsep.wasm"), path.join(root, "vendor/transformers/ort-wasm-simd-threaded.jsep.wasm"));
await copyFile(path.join(deps, "@huggingface/transformers/LICENSE"), path.join(root, "vendor/licenses/TRANSFORMERS-LICENSE.txt"));
const modelRoot = path.join(root, "models/qwen2.5-0.5b-instruct");
const modelRevision = "516c8d0";
const modelFiles = ["config.json","generation_config.json","merges.txt","quantize_config.json","special_tokens_map.json","tokenizer.json","tokenizer_config.json","vocab.json","added_tokens.json"];
for (const relative of modelFiles) {
  const response = await fetch("https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct/resolve/" + modelRevision + "/" + relative);
  if (!response.ok) throw new Error("Download Qwen " + relative + " fallito: HTTP " + response.status);
  await writeFile(path.join(modelRoot, relative), Buffer.from(await response.arrayBuffer()));
}
const modelResponse = await fetch("https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct/resolve/" + modelRevision + "/onnx/model_q4.onnx");
if (!modelResponse.ok || !modelResponse.body) throw new Error("Download modello Qwen fallito.");
const modelTarget = path.join(modelRoot, "onnx/model_q4.onnx");
const modelHash = createHash("sha256");
const hashingStream = new Transform({
  transform(chunk, encoding, callback) { modelHash.update(chunk); callback(null, chunk); }
});
await pipeline(Readable.fromWeb(modelResponse.body), hashingStream, createWriteStream(modelTarget));
const qwenSha256 = modelHash.digest("hex");
if (qwenSha256 !== "09235a3b1c135cd04ef570e5053b5c079e028078a2cc5f76ba6a251e91bf3296") {
  throw new Error("SHA-256 del modello Qwen non corrispondente al checkpoint verificato.");
}
for (const name of await readdir(coreDir)) {
  if (/^tesseract-core.*\.(?:js|wasm)$/.test(name)) {
    await copyFile(path.join(coreDir, name), path.join(root, "vendor/tesseract/core", name));
  }
}
if (!(await readdir(path.join(root, "vendor/tesseract/core"))).some(name => name.endsWith(".wasm"))) {
  throw new Error("Nessun core WASM Tesseract è stato confezionato.");
}
for (const lang of ["ita", "eng"]) {
  const url = `https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/${tessdataCommit}/${lang}.traineddata`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download modello ${lang} fallito: HTTP ${response.status}`);
  await writeFile(path.join(root, `vendor/tesseract/lang/${lang}.traineddata.gz`), gzipSync(Buffer.from(await response.arrayBuffer())));
}
const licenseCopies = [
  [path.join(deps, "pdfjs-dist/LICENSE"), "vendor/licenses/PDFJS-LICENSE.txt"]
];
for (const [source, target] of licenseCopies) await copyFile(source, path.join(root, target));
for (const [url, target] of [
  ["https://raw.githubusercontent.com/naptha/tesseract.js/v5.1.1/LICENSE.md", "vendor/licenses/TESSERACT-JS-LICENSE.txt"],
  ["https://raw.githubusercontent.com/naptha/tesseract.js-core/v5.1.1/LICENSE", "vendor/licenses/TESSERACT-CORE-LICENSE.txt"]
]) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Licenza non scaricabile: " + url);
  await writeFile(path.join(root, target), Buffer.from(await response.arrayBuffer()));
}
const tessLicense = await fetch(`https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/${tessdataCommit}/LICENSE`);
if (!tessLicense.ok) throw new Error("Licenza tessdata_fast non scaricabile.");
await writeFile(path.join(root, "vendor/licenses/TESSDATA-FAST-LICENSE.txt"), Buffer.from(await tessLicense.arrayBuffer()));
const paddleOrtDir = path.join(root, "vendor/paddle/ort");
const paddleWasmFiles = (await readdir(paddleOrtDir)).filter(name => name.endsWith(".wasm"));
if (!paddleWasmFiles.length) throw new Error("Nessun runtime WASM ONNX per PaddleOCR è stato confezionato.");
for (const name of paddleWasmFiles) {
  files.push(["paddle-wasm", `vendor/paddle/ort/${name}`, "onnxruntime-web", "MIT", "onnxruntime-web bundled with PaddleOCR"]);
}
for (const name of await readdir(path.join(root, "vendor/tesseract/core"))) {
  if (/^tesseract-core.*\.(?:js|wasm)$/.test(name)) {
    files.push(["tesseract-core", `vendor/tesseract/core/${name}`, tessVersion, "Apache-2.0", "tesseract.js-core@5.1.1"]);
  }
}
const assets = [];
for (const relative of [
  "vendor/transformers/transformers.min.js",
  "vendor/transformers/ort-wasm-simd-threaded.jsep.mjs",
  "vendor/transformers/ort-wasm-simd-threaded.jsep.wasm"
]) {
  const bytes = await readFile(path.join(root, relative));
  assets.push({ role: relative.endsWith("transformers.min.js") ? "transformers-runtime" : "transformers-wasm",
    path: relative, sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"),
    version: "3.8.0", license: "Apache-2.0", source: "@huggingface/transformers@3.8.0" });
}
for (const [role, relative, version, license, source] of files) {
  const bytes = await readFile(path.join(root, relative));
  assets.push({ role, path: relative, sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), version, license, source });
}
const manifest = {
  schemaVersion: 1, enabled: true, mode: "bundled-offline",
  requiredRoles: roles, assets,
  model: { id: "qwen2.5-0.5b-instruct", path: "models/qwen2.5-0.5b-instruct", file: "models/qwen2.5-0.5b-instruct/onnx/model_q4.onnx", sizeBytes: (await stat(modelTarget)).size, sha256: qwenSha256, version: modelRevision, license: "Apache-2.0", source: "onnx-community/Qwen2.5-0.5B-Instruct" },
  note: "PDF.js, Tesseract, Transformers.js e Qwen sono confezionati same-origin. Il modello Qwen viene scaricato e verificato in build; sul dispositivo è memorizzato in cache al primo utilizzo."
};
await writeFile(path.join(root, "local-ai-assets.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`Creati ${assets.length} asset locali verificati nel manifest.`);
