import { createHash } from "node:crypto";
import { readFile, mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createLocalQwen } from "../local-qwen.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const verifier = path.join(root, "tools/verify-local-ai-assets.mjs");
const roles = ["pdfjs-browser","pdfjs-worker","tesseract-browser","tesseract-worker","tesseract-core","tesseract-ita","tesseract-eng","transformers-runtime","transformers-wasm","paddle-runtime","paddle-det-model","paddle-rec-model","paddle-wasm"];
const files = [
  ["pdfjs-browser","vendor/pdfjs/pdf.min.js"],
  ["pdfjs-worker","vendor/pdfjs/pdf.worker.min.js"],
  ["tesseract-browser","vendor/tesseract/tesseract.min.js"],
  ["tesseract-worker","vendor/tesseract/worker.min.js"],
  ["tesseract-ita","vendor/tesseract/lang/ita.traineddata.gz"],
  ["tesseract-eng","vendor/tesseract/lang/eng.traineddata.gz"],
  ["tesseract-core","vendor/tesseract/core/tesseract-core.wasm"],
  ["transformers-runtime","vendor/transformers/transformers.min.js"],
  ["transformers-wasm","vendor/transformers/ort-wasm-simd-threaded.jsep.mjs"],
  ["transformers-wasm","vendor/transformers/ort-wasm-simd-threaded.jsep.wasm"],
  ["paddle-runtime","vendor/paddle/paddleocr.bundle.js"],
  ["paddle-det-model","vendor/paddle/models/PP-OCRv6_small_det.tar"],
  ["paddle-rec-model","vendor/paddle/models/PP-OCRv6_small_rec.tar"],
  ["paddle-wasm","vendor/paddle/ort/ort-wasm-simd-threaded.wasm"]
];
const sourceFiles = ["tools/verify-local-ai-assets.mjs","sw.js","local-ai-bootstrap.js","tests/browser/local-ai-enabled-integration.mjs"];
const source = await Promise.all(sourceFiles.map(file => readFile(path.join(root,file),"utf8")));
const readRoles = (text,label) => {
  const match=text.match(/const\s+(?:requiredRoles|REQUIRED_ROLES|ROLES)\s*=\s*\[([\s\S]*?)\];/);
  if(!match)throw new Error("Ruoli non trovati in "+label);
  return [...match[1].matchAll(/"([^"]+)"/g)].map(x=>x[1]);
};
for(let i=0;i<source.length;i++){
  if(JSON.stringify(readRoles(source[i],sourceFiles[i]))!==JSON.stringify(roles))throw new Error("Ruoli divergenti in "+sourceFiles[i]);
  if(sourceFiles[i]==="tests/browser/local-ai-enabled-integration.mjs"){
    const m=source[i].match(/const MULTI_FILES\s*=\s*\{([\s\S]*?)\n\};/);
    if(!m||JSON.stringify([...m[1].matchAll(/"([^"]+)"\s*:/g)].map(x=>x[1]))!==JSON.stringify(["tesseract-core","transformers-wasm","paddle-wasm"]))throw new Error("Ruoli multi-file divergenti");
  } else {
    const m=source[i].match(/(?:const multiFileRoles\s*=\s*new Set|const MULTI_FILE_ROLES\s*=\s*new Set)\(\[([\s\S]*?)\]\)/);
    if(!m||JSON.stringify([...m[1].matchAll(/"([^"]+)"/g)].map(x=>x[1]))!==JSON.stringify(["tesseract-core","transformers-wasm","paddle-wasm"]))throw new Error("Ruoli multi-file divergenti in "+sourceFiles[i]);
  }
}
console.log("PASS — ruoli AI coerenti tra service worker, bootstrap, verificatore e test browser.");

async function fixture(){
 const dir=await mkdtemp(path.join(os.tmpdir(),"local-ai-fixture-")),assets=[];
 for(const [role,relative] of files){
  const bytes=Buffer.from("synthetic:"+relative),target=path.join(dir,relative);
  await mkdir(path.dirname(target),{recursive:true});await writeFile(target,bytes);
  assets.push({role,path:relative,sizeBytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),version:"test",license:"test",source:"synthetic"});
 }
 const modelBytes=Buffer.from("synthetic:qwen");
 const modelPath="models/qwen2.5-0.5b-instruct/onnx/model_q4.onnx";
 await mkdir(path.dirname(path.join(dir,modelPath)),{recursive:true});await writeFile(path.join(dir,modelPath),modelBytes);
 const manifest={schemaVersion:1,enabled:true,mode:"bundled-offline",requiredRoles:roles,assets,
  model:{id:"qwen2.5-0.5b-instruct",path:"models/qwen2.5-0.5b-instruct",file:modelPath,sizeBytes:modelBytes.length,sha256:createHash("sha256").update(modelBytes).digest("hex"),version:"516c8d0",license:"Apache-2.0",source:"onnx-community/Qwen2.5-0.5B-Instruct"}};
 await writeFile(path.join(dir,"local-ai-assets.json"),JSON.stringify(manifest));
 return {dir,manifest};
}
function run(dir,ready=true){return spawnSync(process.execPath,[verifier,"--test-root",dir,...(ready?["--require-ready"]:[])],{encoding:"utf8"});}
const f=await fixture();
try{
 if(run(f.dir).status!==0)throw new Error("Fixture completa non accettata: "+run(f.dir).stderr);
 console.log("PASS — manifest sintetico completo e SHA-256 accettati.");
 f.manifest.assets.find(x=>x.role==="tesseract-eng").sha256="0".repeat(64);
 await writeFile(path.join(f.dir,"local-ai-assets.json"),JSON.stringify(f.manifest));
 if(run(f.dir).status===0)throw new Error("Hash errato accettato.");
 console.log("PASS — hash alterato rifiutato.");
}finally{await rm(f.dir,{recursive:true,force:true});}
const disabled=await mkdtemp(path.join(os.tmpdir(),"local-ai-disabled-"));
try{
 await writeFile(path.join(disabled,"local-ai-assets.json"),JSON.stringify({schemaVersion:1,enabled:false,mode:"bundled-offline",requiredRoles:roles,assets:[]}));
 if(run(disabled,false).status!==0||run(disabled,true).status===0)throw new Error("Manifest disabilitato gestito in modo errato.");
 console.log("PASS — release bloccata quando gli asset non sono confezionati.");
}finally{await rm(disabled,{recursive:true,force:true});}

if (typeof navigator === "undefined") globalThis.navigator = {};
const qwenFixtureOutput = { turns: [
  { date: "2026-12-15", type: "turno", start_time: "06:00", end_time: "14:00", post: "Sede Alfa" },
  { date: "2026-12-16", type: "turno", start_time: "08:00", end_time: "16:00", post: "Sede Inventata" }
] };
const qwen = createLocalQwen({
  pipelineLoader: async () => ({
    env: {},
    pipeline: async () => async () => [{ generated_text: JSON.stringify(qwenFixtureOutput) }]
  })
});
const qwenTurns = await qwen.extractTurns("15/12/2026 06:00 14:00 POSTAZIONE: Sede Alfa");
assert.deepEqual(qwenTurns, [{
  date: "2026-12-15", type: "turno", start_time: "06:00", end_time: "14:00", post: "Sede Alfa"
}], "Qwen deve scartare date o postazioni non presenti nel testo OCR.");
console.log("PASS — estrazione Qwen accetta solo date, orari e postazioni riscontrabili nel testo.");
