const EXPECTED_SW_VERSION="turnigpg-tg-v3.309";
const REQUIRED_ROLES=["pdfjs-browser","pdfjs-worker","paddle-runtime","paddle-det-model","paddle-rec-model","paddle-wasm","qwen-runtime","qwen-wasm"];
const MULTI_FILE_ROLES=new Set(["paddle-wasm","qwen-wasm"]);
const EXPECTED_ENTRYPOINTS={"pdfjs-browser":"vendor/pdfjs/pdf.min.js","pdfjs-worker":"vendor/pdfjs/pdf.worker.min.js","paddle-runtime":"vendor/paddle/paddleocr.bundle.js","paddle-det-model":"vendor/paddle/models/PP-OCRv6_small_det.tar","paddle-rec-model":"vendor/paddle/models/PP-OCRv6_small_rec.tar","qwen-runtime":"vendor/qwen/transformers.bundle.js"};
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
async function waitForWorkerActivation(worker){
 if(!worker)return false;
 if(worker.state==="activated")return true;
 try{
  await withTimeout(new Promise((resolve,reject)=>{
   const changed=()=>{if(worker.state==="activated"){worker.removeEventListener("statechange",changed);resolve(true)}else if(worker.state==="redundant"){worker.removeEventListener("statechange",changed);reject(new Error("Nuovo Service Worker diventato ridondante"))}};
   worker.addEventListener("statechange",changed);changed();
  }),180000,"Attivazione del nuovo Service Worker oltre 180 secondi");
  return true;
 }catch(error){console.warn("Attivazione Service Worker non completata:",error);return false}
}
async function requestServiceWorkerClaim(worker){
 if(!worker||typeof MessageChannel!=="function")return false;
 return new Promise(resolve=>{
  const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();channel.port2.close();resolve(false)},20000);
  channel.port1.onmessage=event=>{
   clearTimeout(timer);channel.port1.close();channel.port2.close();
   resolve(event.data?.claimed===true&&event.data?.version===EXPECTED_SW_VERSION);
  };
  try{worker.postMessage({type:"DSM_LOCAL_AI_CLAIM_CLIENT"},[channel.port2])}
  catch(error){clearTimeout(timer);channel.port1.close();channel.port2.close();resolve(false)}
 });
}
async function waitForExpectedController(timeoutMs=20000){
 if(await verifyLocalAIServiceWorker())return true;
 return new Promise(resolve=>{
  let done=false;
  const finish=async()=>{
   if(done||!(await verifyLocalAIServiceWorker()))return;
   done=true;clearTimeout(timer);navigator.serviceWorker.removeEventListener("controllerchange",changed);resolve(true);
  };
  const changed=()=>{void finish()};
  const timer=setTimeout(()=>{if(done)return;done=true;navigator.serviceWorker.removeEventListener("controllerchange",changed);resolve(false)},timeoutMs);
  navigator.serviceWorker.addEventListener("controllerchange",changed);void finish();
 });
}
async function ensureLocalAIServiceWorkerController(){
 if(!("serviceWorker"in navigator))return false;
 let registration,candidate=null,lastReason="nessun worker attivo";
 try{
  registration=await withTimeout(navigator.serviceWorker.register("./sw.js?v="+EXPECTED_SW_VERSION,{updateViaCache:"none"}),30000,"Registrazione servizio offline oltre 30 secondi");
  await withTimeout(navigator.serviceWorker.ready,180000,"Attivazione servizio offline oltre 180 secondi");
  // Non basta che la registrazione sia pronta: su alcuni browser ready restituisce
  // subito il worker precedente mentre l'aggiornamento richiesto è ancora in corso.
  for(let attempt=0;attempt<3;attempt++){
   let active=registration.active;
   if(active&&await verifyLocalAIServiceWorker(active)){
    if(await verifyLocalAIServiceWorker())return true;
    const claimed=await requestServiceWorkerClaim(active);
    if(claimed&&await waitForExpectedController())return true;
    // Un worker attivo e verificato può servire gli asset same-origin:
    // ogni file OCR viene comunque verificato separatamente tramite SHA-256.
    if(await verifyLocalAIServiceWorker(active))return true;
   }else if(active)lastReason="versione del worker attivo diversa da "+EXPECTED_SW_VERSION;
   candidate=registration.installing||registration.waiting||null;
   if(!candidate){
    await withTimeout(registration.update(),30000,"Verifica aggiornamento servizio offline oltre 30 secondi").catch(error=>{lastReason=String(error?.message||error)});
    candidate=registration.installing||registration.waiting||null;
   }
   if(candidate){
    const activated=await waitForWorkerActivation(candidate);
    if(activated&&await verifyLocalAIServiceWorker(candidate)){
     // Usa il worker appena verificato anche se registration.active non è
     // ancora aggiornato nel medesimo tick del browser.
     const claimed=await requestServiceWorkerClaim(candidate);
     if(claimed&&await waitForExpectedController())return true;
     if(await verifyLocalAIServiceWorker(candidate))return true;
    }else lastReason="worker aggiornato non attivato o handshake versione non riuscito";
   }else lastReason=lastReason||"nessun worker aggiornato disponibile";
   await new Promise(resolve=>setTimeout(resolve,500));
   try{registration=await navigator.serviceWorker.getRegistration(new URL("./",location.href).href)||registration}catch(_){}
  }
  console.warn("Service Worker OCR non verificato:",lastReason);
  return false;
 }catch(error){console.warn("Registrazione Service Worker OCR non riuscita:",error);return false}
}
async function verifyLocalAIServiceWorker(worker=navigator.serviceWorker?.controller){
 if(!worker)return false;
 if(typeof MessageChannel!=="function")return String(worker.scriptURL||"").includes("v="+EXPECTED_SW_VERSION);
 return new Promise(resolve=>{const channel=new MessageChannel(),timeout=setTimeout(()=>{channel.port1.close();channel.port2.close();resolve(false)},8000);channel.port1.onmessage=event=>{clearTimeout(timeout);channel.port1.close();channel.port2.close();resolve(event.data?.version===EXPECTED_SW_VERSION)};try{worker.postMessage({type:"DSM_LOCAL_AI_SW_VERSION"},[channel.port2])}catch(error){clearTimeout(timeout);channel.port1.close();channel.port2.close();resolve(false)}});
}
async function bootstrapLocalAI(){
 const response=await fetchWithTimeout("./local-ai-assets.json",{cache:"no-store",credentials:"same-origin"});
 if(!response.ok)throw new Error("Manifest OCR locale non disponibile.");
 const manifest=await response.json();
 if(manifest?.schemaVersion!==1||manifest.enabled!==true||manifest.mode!=="bundled-offline"||!Array.isArray(manifest.assets)||!Array.isArray(manifest.requiredRoles)||manifest.requiredRoles.length!==REQUIRED_ROLES.length||manifest.requiredRoles.some((x,i)=>x!==REQUIRED_ROLES[i]))throw new Error("Manifest OCR locale non valido.");
 if(!(await ensureLocalAIServiceWorkerController()))throw new Error("Service Worker OCR offline non verificato.");
 // In PWA standalone (notably iOS Home Screen), controllerchange can lag behind
 // registration.active. Trust only the version handshake with the active worker;
 // independently SHA-256-verify every fetched asset below if cache attestation is absent.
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
 // Verifica e memorizza i modelli a gruppi di due: evitare decine di download
 // simultanei riduce i picchi di memoria sui telefoni. I file grandi possono
 // richiedere più di 20 secondi su reti mobili lente.
 let assetCursor=0;
 async function verifyAssetWorker(){
  while(assetCursor<manifest.assets.length){
   const item=manifest.assets[assetCursor++];
   const res=await fetchWithTimeout(new URL(localPath(item),location.href).href,{cache:"no-store",credentials:"same-origin"},180000);
   if(!res.ok)throw new Error("Asset OCR non disponibile: "+item.path);
   const attested=res.headers.get("X-Local-AI-SHA256");
   if(attested?.toLowerCase()===item.sha256.toLowerCase())continue;
   const bytes=await res.arrayBuffer();
   const digest=await crypto.subtle.digest("SHA-256",bytes);
   const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
   if(bytes.byteLength!==item.sizeBytes||hash.toLowerCase()!==item.sha256.toLowerCase())throw new Error("Integrità asset OCR non verificata: "+item.path);
  }
 }
 await Promise.all(Array.from({length:Math.min(2,manifest.assets.length)},()=>verifyAssetWorker()));
 await loadClassicScript(localPath(first("pdfjs-browser")));
 window.LocalAIAssets=Object.freeze({ready:true,mode:"bundled-offline",capabilities:Object.freeze({pdfText:true,ocr:true,paddle:true,localOnly:true})});
}
try{await bootstrapLocalAI()}
catch(error){window.LocalAIAssets=Object.freeze({ready:false,reason:String(error?.message||error).slice(0,180)});console.error("Avvio OCR locale interrotto:",window.LocalAIAssets.reason)}
