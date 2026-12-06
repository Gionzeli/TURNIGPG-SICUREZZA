import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root=process.cwd();
const deps=path.join(root,".build/local-ai/node_modules");
const pdfVersion="3.11.174";
const paddleVersion="0.4.2";
const roles=["pdfjs-browser","pdfjs-worker","paddle-runtime","paddle-det-model","paddle-rec-model","paddle-wasm","qwen-runtime","qwen-wasm"];
for(const dir of ["vendor/pdfjs","vendor/paddle/models","vendor/paddle/ort","vendor/qwen/ort","vendor/licenses"])await mkdir(path.join(root,dir),{recursive:true});
await copyFile(path.join(deps,"pdfjs-dist/legacy/build/pdf.min.js"),path.join(root,"vendor/pdfjs/pdf.min.js"));
await copyFile(path.join(deps,"pdfjs-dist/legacy/build/pdf.worker.min.js"),path.join(root,"vendor/pdfjs/pdf.worker.min.js"));
await copyFile(path.join(deps,"pdfjs-dist/LICENSE"),path.join(root,"vendor/licenses/PDFJS-LICENSE.txt"));
const download=async(url,target)=>{const response=await fetch(url);if(!response.ok)throw new Error("Download fallito: "+url+" HTTP "+response.status);await writeFile(path.join(root,target),Buffer.from(await response.arrayBuffer()))};
await download("https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv6_small_det_onnx_infer.tar","vendor/paddle/models/PP-OCRv6_small_det.tar");
await download("https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv6_small_rec_onnx_infer.tar","vendor/paddle/models/PP-OCRv6_small_rec.tar");
// PaddleOCR può risolvere una propria versione annidata di onnxruntime-web.
// Copiare il runtime effettivo evita file mancanti come ort.wasm.mjs.
const {createRequire}=await import("node:module");
const paddleRequire=createRequire(path.join(deps,"@paddleocr/paddleocr-js/package.json"));
const paddleOrtEntry=paddleRequire.resolve("onnxruntime-web");
const ortDir=path.dirname(paddleOrtEntry);
for(const name of await readdir(ortDir))if(name.endsWith(".wasm")||name.endsWith(".mjs"))await copyFile(path.join(ortDir,name),path.join(root,"vendor/paddle/ort",name));
const entry=path.join(root,".build/local-ai/paddle-entry.js");
await mkdir(path.dirname(entry),{recursive:true});
await writeFile(entry,`import { PaddleOCR } from "@paddleocr/paddleocr-js";
window.LocalPaddleOCR={createOffline:async()=>PaddleOCR.create({
 lang:"it",ocrVersion:"PP-OCRv6",
 textDetectionModelName:"PP-OCRv6_small_det",
 textDetectionModelAsset:{url:"./vendor/paddle/models/PP-OCRv6_small_det.tar"},
 textRecognitionModelName:"PP-OCRv6_small_rec",
 textRecognitionModelAsset:{url:"./vendor/paddle/models/PP-OCRv6_small_rec.tar"},
 ortOptions:{backend:"wasm",wasmPaths:new URL("./vendor/paddle/ort/",window.location.href).href}
})};
`);
const esbuild=path.join(deps,".bin/esbuild");
const {spawnSync}=await import("node:child_process");
const built=spawnSync(esbuild,[entry,"--bundle","--format=iife","--platform=browser","--target=es2022","--external:fs","--external:path","--outfile="+path.join(root,"vendor/paddle/paddleocr.bundle.js")],{stdio:"inherit"});
if(built.status!==0)throw new Error("Bundle PaddleOCR non riuscito");
const qwenEntry=path.join(root,".build/local-ai/qwen-entry.js");
await writeFile(qwenEntry,`import { pipeline, env } from "@huggingface/transformers";
env.useBrowserCache=true;
env.useFS=false;
env.allowRemoteModels=true;
env.backends.onnx.wasm.wasmPaths=new URL("./vendor/qwen/ort/",window.location.href).href;
globalThis.LocalQwenRuntime={pipeline,env};
`);
const qwenBuilt=spawnSync(esbuild,[qwenEntry,"--bundle","--format=esm","--platform=browser","--target=es2022","--external:fs","--external:path","--external:crypto","--external:stream","--external:worker_threads","--outfile="+path.join(root,"vendor/qwen/transformers.bundle.js")],{stdio:"inherit"});
if(qwenBuilt.status!==0)throw new Error("Bundle Transformers.js/Qwen non riuscito");
const qwenRequire=createRequire(path.join(deps,"@huggingface/transformers/package.json"));
const qwenOrtDir=path.dirname(qwenRequire.resolve("onnxruntime-web"));
for(const name of await readdir(qwenOrtDir))if(name.endsWith(".wasm")||name.endsWith(".mjs"))await copyFile(path.join(qwenOrtDir,name),path.join(root,"vendor/qwen/ort",name));
const assets=[];
const add=async(role,relative,version,license,source)=>{const bytes=await readFile(path.join(root,relative));assets.push({role,path:relative,sizeBytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),version,license,source})};
await add("pdfjs-browser","vendor/pdfjs/pdf.min.js",pdfVersion,"Apache-2.0","pdfjs-dist@"+pdfVersion);
await add("pdfjs-worker","vendor/pdfjs/pdf.worker.min.js",pdfVersion,"Apache-2.0","pdfjs-dist@"+pdfVersion);
await add("paddle-runtime","vendor/paddle/paddleocr.bundle.js",paddleVersion,"Apache-2.0","@paddleocr/paddleocr-js@"+paddleVersion);
await add("paddle-det-model","vendor/paddle/models/PP-OCRv6_small_det.tar","PP-OCRv6-small","Apache-2.0","PaddleOCR official PP-OCRv6 small detection model");
await add("paddle-rec-model","vendor/paddle/models/PP-OCRv6_small_rec.tar","PP-OCRv6-small","Apache-2.0","PaddleOCR official PP-OCRv6 small recognition model");
for(const name of await readdir(path.join(root,"vendor/paddle/ort")))if(name.endsWith(".wasm")||name.endsWith(".mjs"))await add("paddle-wasm","vendor/paddle/ort/"+name,"onnxruntime-web","MIT","onnxruntime-web bundled with PaddleOCR");
await add("qwen-runtime","vendor/qwen/transformers.bundle.js","3.8.1","Apache-2.0","@huggingface/transformers@3.8.1");
for(const name of await readdir(path.join(root,"vendor/qwen/ort")))if(name.endsWith(".wasm")||name.endsWith(".mjs"))await add("qwen-wasm","vendor/qwen/ort/"+name,"onnxruntime-web","MIT","onnxruntime-web bundled with Transformers.js");
if(!assets.some(x=>x.path==="vendor/paddle/ort/ort.wasm.mjs"))throw new Error("Runtime PaddleOCR incompleto: vendor/paddle/ort/ort.wasm.mjs assente nel pacchetto onnxruntime-web effettivo");
const manifest={schemaVersion:1,enabled:true,mode:"bundled-offline",requiredRoles:roles,assets,note:"PDF.js e PaddleOCR PP-OCRv6 sono confezionati same-origin. L'OCR viene eseguito sul dispositivo; nessun cedolino è inviato a servizi AI esterni."};
await writeFile(path.join(root,"local-ai-assets.json"),JSON.stringify(manifest,null,2)+"\n");
console.log("Creati "+assets.length+" asset locali PDF.js, PaddleOCR e runtime Qwen verificati.");
