import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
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
  "tesseract-core", "tesseract-ita", "tesseract-eng"
];
const files = [
  ["pdfjs-browser", "vendor/pdfjs/pdf.min.js", pdfVersion, "Apache-2.0", "pdfjs-dist@3.11.174"],
  ["pdfjs-worker", "vendor/pdfjs/pdf.worker.min.js", pdfVersion, "Apache-2.0", "pdfjs-dist@3.11.174"],
  ["tesseract-browser", "vendor/tesseract/tesseract.min.js", tessVersion, "Apache-2.0", "tesseract.js@5.1.1"],
  ["tesseract-worker", "vendor/tesseract/worker.min.js", tessVersion, "Apache-2.0", "tesseract.js@5.1.1"],
  ["tesseract-ita", "vendor/tesseract/lang/ita.traineddata.gz", tessdataCommit, "Apache-2.0", "tesseract-ocr/tessdata_fast"],
  ["tesseract-eng", "vendor/tesseract/lang/eng.traineddata.gz", tessdataCommit, "Apache-2.0", "tesseract-ocr/tessdata_fast"]
];
for (const dir of ["vendor/pdfjs", "vendor/tesseract/core", "vendor/tesseract/lang", "vendor/licenses"]) {
  await mkdir(path.join(root, dir), { recursive: true });
}
const copies = [
  [path.join(deps, "pdfjs-dist/legacy/build/pdf.min.js"), "vendor/pdfjs/pdf.min.js"],
  [path.join(deps, "pdfjs-dist/legacy/build/pdf.worker.min.js"), "vendor/pdfjs/pdf.worker.min.js"],
  [path.join(deps, "tesseract.js/dist/tesseract.min.js"), "vendor/tesseract/tesseract.min.js"],
  [path.join(deps, "tesseract.js/dist/worker.min.js"), "vendor/tesseract/worker.min.js"]
];
for (const [source, target] of copies) await copyFile(source, path.join(root, target));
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
for (const name of await readdir(path.join(root, "vendor/tesseract/core"))) {
  if (/^tesseract-core.*\.(?:js|wasm)$/.test(name)) {
    files.push(["tesseract-core", `vendor/tesseract/core/${name}`, tessVersion, "Apache-2.0", "tesseract.js-core@5.1.1"]);
  }
}
const assets = [];
for (const [role, relative, version, license, source] of files) {
  const bytes = await readFile(path.join(root, relative));
  assets.push({ role, path: relative, sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), version, license, source });
}
const manifest = {
  schemaVersion: 1, enabled: true, mode: "bundled-offline",
  requiredRoles: roles, assets,
  note: "PDF.js estrae testo incorporato; Tesseract OCR locale è fallback per pagine immagine. PaddleOCR e Qwen restano facoltativi e non vengono caricati."
};
await writeFile(path.join(root, "local-ai-assets.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`Creati ${assets.length} asset locali verificati nel manifest.`);
