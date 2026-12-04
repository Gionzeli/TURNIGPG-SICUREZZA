const EXPECTED_SW_VERSION="turnigpg-tg-v3.275";
const REQUIRED_ROLES=["pdfjs-browser","pdfjs-worker","paddle-runtime","paddle-det-model","paddle-rec-model","paddle-wasm"];
const MULTI_FILE_ROLES=new Set(["paddle-wasm"]);
const EXPECTED_ENTRYPOINTS={"pdfjs-browser":"vendor/pdfjs/pdf.min.js","pdfjs-worker":"vendor/pdfjs/pdf.worker.min.js","paddle-runtime":"vendor/paddle/paddleocr.bundle.js","paddle-det-model":"vendor/paddle/models/PP-OCRv6_small_det.tar","paddle-rec-model":"vendor/paddle/models/PP-OCRv6_small_rec.tar"};
const byRole=new Map();
const knownRoles=new Set(REQUIRED_ROLES);
function localPath(item){
 if(!item||typeof item.path!=="string"||!/^vendor\/[a-zA-Z0-9._/-]+$/.test(item.path)||item.path.split("/").some(x=>!x||x==="."||x===".."))throw new Error("Percorso asset OCR non valido.");
 return "./"+item.path;
}
function withTimeout(promise,timeoutMs,message){return Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(new Error(message)),timeoutMs))])}
async function fetchWithTimeout(url,options={},timeoutMs=20000){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{return await fetch(url,{...options,signal:controller.signal})}
 catch(error){if(controller.signal.aborted)throw new Error("Preparazione asset OCR oltre 20 secondi: "+url);throw error}
 finally{clearTimeout(timer)}
}
function loadClassicScript(src){return new Promise((resolve,reject)=>{const script=document.createElement("script");let timer=setTimeout(()=>{script.remove();reject(new Error("Caricamento componente locale oltre 20 secondi: "+src))},20000);script.src=src;script.async=false;script.onload=()=>{clearTimeout(timer);resolve()};script.onerror=()=>{clearTimeout(timer);reject(new Error("Componente locale non caricabile: "+src))};document.head.append(script)})}
async function ensureLocalAIServiceWorkerController(){
 if(!("serviceWorker"in navigator))return false;
 let registration;
 try{
  registration=await withTimeout(navigator.serviceWorker.register("./sw.js?v="+EXPECTED_SW_VERSION,{updateViaCache:"none"}),20000,"Registrazione servizio offline oltre 20 secondi");
  await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error("Attivazione servizio offline oltre 180 secondi")),180000))]);
 }catch(error){console.warn("Registrazione Service Worker OCR non riuscita:",error);return false}
 if(await verifyLocalAIServiceWorker())return true;
 // On some installed-PWA launches the active worker is ready before the page
 // becomes controlled. Ask that verified worker to claim this client explicitly.
 const active=registration?.active;
 if(active&&await verifyLocalAIServiceWorker(active)){
  try{active.postMessage({type:"DSM_LOCAL_AI_CLAIM_CLIENT"})}catch(error){console.warn("Richiesta controllo pagina non riuscita:",error)}
 }
 return new Promise(resolve=>{
  let settled=false;
  const finish=async()=>{if(settled||!(await verifyLocalAIServiceWorker()))return;settled=true;clearTimeout(timeout);navigator.serviceWorker.removeEventListener("controllerchange",changed);resolve(true)};
  const changed=()=>{void finish()};
  const timeout=setTimeout(()=>{if(settled)return;settled=true;navigator.serviceWorker.removeEventListener("controllerchange",changed);resolve(false)},20000);
  navigator.serviceWorker.addEventListener("controllerchange",changed);void finish();
 });
}
async function verifyLocalAIServiceWorker(worker=navigator.serviceWorker?.controller){
 if(!worker||typeof MessageChannel!=="function")return false;
 return new Promise(resolve=>{const channel=new MessageChannel(),timeout=setTimeout(()=>{channel.port1.close();channel.port2.close();resolve(false)},3000);channel.port1.onmessage=event=>{clearTimeout(timeout);channel.port1.close();channel.port2.close();resolve(event.data?.version===EXPECTED_SW_VERSION)};try{worker.postMessage({type:"DSM_LOCAL_AI_SW_VERSION"},[channel.port2])}catch(error){clearTimeout(timeout);channel.port1.close();channel.port2.close();resolve(false)}});
}
async function bootstrapLocalAI(){
 const response=await fetchWithTimeout("./local-ai-assets.json",{cache:"no-store",credentials:"same-origin"});
 if(!response.ok)throw new Error("Manifest OCR locale non disponibile.");
 const manifest=await response.json();
 if(manifest?.schemaVersion!==1||manifest.enabled!==true||manifest.mode!=="bundled-offline"||!Array.isArray(manifest.assets)||!Array.isArray(manifest.requiredRoles)||manifest.requiredRoles.length!==REQUIRED_ROLES.length||manifest.requiredRoles.some((x,i)=>x!==REQUIRED_ROLES[i]))throw new Error("Manifest OCR locale non valido.");
 if(!(await ensureLocalAIServiceWorkerController())||!(await verifyLocalAIServiceWorker()))throw new Error("Service Worker OCR offline non verificato.");
 const seen=new Set();
 for(const item of manifest.assets){
  if(!knownRoles.has(item?.role))throw new Error("Ruolo OCR sconosciuto.");
  if(!MULTI_FILE_ROLES.has(item.role)&&byRole.has(item.role))throw new Error("Ruolo OCR duplicato: "+item.role);
  const relative=localPath(item);if(seen.has(item.path))throw new Error("Asset OCR duplicato: "+item.path);seen.add(item.path);
  const url=new URL(relative,location.href);if(url.origin!==location.origin||!url.pathname.startsWith(new URL("./",location.href).pathname))throw new Error("Asset OCR fuori dall'origine locale.");
  if(!byRole.has(item.role))byRole.set(item.role,[]);byRole.get(item.role).push(item);
  if(typeof item.version!=="string"||!item.version.trim()||typeof item.license!=="string"||!item.license.trim()||typeof item.source!=="string"||!item.source.trim()||!Number.isSafeInteger(item.sizeBytes)||item.sizeBytes<1||!/^[a-f0-9]{64}$/i.test(item.sha256||""))throw new Error("Integrità/provenienza mancante: "+item.path);
 }
 const missing=REQUIRED_ROLES.filter(role=>!byRole.get(role)?.length);if(missing.length)throw new Error("Pacchetto OCR incompleto: "+missing.join(", "));
 const first=role=>byRole.get(role)[0];
 for(const [role,file] of Object.entries(EXPECTED_ENTRYPOINTS))if(!byRole.get(role).some(x=>x.path===file))throw new Error("Entry point mancante: "+role);
 await Promise.all(manifest.assets.map(async item=>{const res=await fetchWithTimeout(new URL(localPath(item),location.href).href,{cache:"no-store",credentials:"same-origin"});if(!res.ok||res.headers.get("X-Local-AI-SHA256")?.toLowerCase()!==item.sha256.toLowerCase())throw new Error("Asset OCR non presente nella cache verificata: "+item.path)}));
 await loadClassicScript(localPath(first("pdfjs-browser")));
 window.LocalAIAssets=Object.freeze({ready:true,mode:"bundled-offline",capabilities:Object.freeze({pdfText:true,ocr:true,paddle:true,localOnly:true})});
}
try{await bootstrapLocalAI()}
catch(error){window.LocalAIAssets=Object.freeze({ready:false,reason:String(error?.message||error).slice(0,180)});console.error("Avvio OCR locale interrotto:",window.LocalAIAssets.reason)}
