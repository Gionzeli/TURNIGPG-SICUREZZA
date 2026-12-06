import { createHash } from "node:crypto";
import { readFile, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const roles=["pdfjs-browser","pdfjs-worker","paddle-runtime","paddle-det-model","paddle-rec-model","paddle-wasm","qwen-runtime","qwen-wasm"];
const expected={"pdfjs-browser":"vendor/pdfjs/pdf.min.js","pdfjs-worker":"vendor/pdfjs/pdf.worker.min.js","paddle-runtime":"vendor/paddle/paddleocr.bundle.js","paddle-det-model":"vendor/paddle/models/PP-OCRv6_small_det.tar","paddle-rec-model":"vendor/paddle/models/PP-OCRv6_small_rec.tar","qwen-runtime":"vendor/qwen/transformers.bundle.js"};
const manifest=JSON.parse(await readFile(path.join(root,"local-ai-assets.json"),"utf8"));
const fail=message=>{throw new Error("ERRORE PACCHETTO OCR LOCALE: "+message)};
if(manifest.schemaVersion!==1||manifest.enabled!==true||manifest.mode!=="bundled-offline"||JSON.stringify(manifest.requiredRoles)!==JSON.stringify(roles)||!Array.isArray(manifest.assets))fail("manifest non valido o ruoli non coerenti");
const seen=new Set(),paths=new Set();
for(const item of manifest.assets){
 if(!roles.includes(item.role)||paths.has(item.path))fail("ruolo o percorso duplicato/non valido");
 paths.add(item.path);seen.add(item.role);
 if(!/^(vendor)\/[a-zA-Z0-9._/-]+$/.test(item.path)||item.path.split("/").some(x=>!x||x==="."||x===".."))fail("percorso non consentito");
 if(!Number.isSafeInteger(item.sizeBytes)||item.sizeBytes<1||!/^[a-f0-9]{64}$/i.test(item.sha256||"")||!item.version||!item.license||!item.source)fail("metadati mancanti: "+item.path);
 const file=path.resolve(root,item.path);if(!file.startsWith(root+path.sep))fail("percorso fuori progetto");
 const st=await lstat(file);if(st.isSymbolicLink()||!st.isFile()||st.size!==item.sizeBytes)fail("file assente/dimensione errata: "+item.path);
 const hash=createHash("sha256").update(await readFile(file)).digest("hex");if(hash!==item.sha256)fail("SHA-256 errato: "+item.path);
}
for(const role of roles)if(!seen.has(role))fail("ruolo mancante: "+role);
for(const [role,file] of Object.entries(expected))if(!manifest.assets.some(x=>x.role===role&&x.path===file))fail("entrypoint mancante: "+role);
if(!manifest.assets.some(x=>x.role==="paddle-wasm"&&x.path.startsWith("vendor/paddle/ort/")&&x.path.endsWith(".wasm")))fail("runtime WASM Paddle mancante");
if(!manifest.assets.some(x=>x.role==="paddle-wasm"&&x.path.startsWith("vendor/paddle/ort/")&&x.path.endsWith(".mjs")))fail("loader JavaScript WASM Paddle mancante");
for(const required of ["ort-wasm-simd-threaded.jsep.wasm","ort-wasm-simd-threaded.jsep.mjs","ort-wasm-simd-threaded.wasm","ort-wasm-simd-threaded.mjs"])if(!manifest.assets.some(x=>x.role==="paddle-wasm"&&x.path==="vendor/paddle/ort/"+required))fail("file ONNX Runtime richiesto mancante: "+required);
for(const required of ["ort-wasm-simd-threaded.jsep.wasm","ort-wasm-simd-threaded.jsep.mjs","ort-wasm-simd-threaded.wasm","ort-wasm-simd-threaded.mjs"])if(!manifest.assets.some(x=>x.role==="qwen-wasm"&&x.path==="vendor/qwen/ort/"+required))fail("file ONNX Runtime Qwen richiesto mancante: "+required);
console.log("PASS: PDF.js, PaddleOCR e runtime Qwen locali verificati con dimensione, licenza, origine e SHA-256.");
