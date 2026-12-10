const EXPECTED_SW_VERSION="turnigpg-tg-v3.391";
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
 const fail=reason=>{window.LocalAIServiceWorkerReason=String(reason||"worker non verificato").slice(0,240);console.warn("Service Worker OCR non verificato:",window.LocalAIServiceWorkerReason);return false};
 if(!("serviceWorker"in navigator))return fail("Service Worker non supportato dal browser");
 let registration=null,lastReason="nessun worker registrato";
 try{
  const scope=new URL("./",location.href).href;
  registration=await withTimeout(navigator.serviceWorker.register("./sw.js?v="+EXPECTED_SW_VERSION,{updateViaCache:"none"}),30000,"registrazione oltre 30 secondi");
  for(let attempt=0;attempt<4;attempt++){
   registration=await navigator.serviceWorker.getRegistration(scope)||registration;
   const workers=[registration.active,registration.waiting,registration.installing,navigator.serviceWorker.controller].filter((worker,index,array)=>worker&&array.indexOf(worker)===index);
   for(const worker of workers){
    if(await verifyLocalAIServiceWorker(worker)){window.LocalAIServiceWorkerReason="";return true}
    lastReason="handshake versione fallito: "+String(worker.scriptURL||"URL worker sconosciuto");
   }
   // Evita di attendere alla cieca updatefound: alcuni browser completano
    // update() senza emettere l'evento se l'aggiornamento era già in corso.
    let candidate=registration.waiting||registration.installing;
    if(!candidate){
     let resolveFound;
     const found=new Promise(resolve=>{resolveFound=resolve});
     const onFound=()=>{if(registration.installing)resolveFound(registration.installing)};
     registration.addEventListener("updatefound",onFound,{once:true});
     try{await withTimeout(registration.update(),30000,"controllo aggiornamento oltre 30 secondi")}
     catch(error){lastReason=String(error?.message||error)}
     registration=await navigator.serviceWorker.getRegistration(scope)||registration;
     candidate=registration.installing||registration.waiting;
     if(!candidate){
      try{candidate=await withTimeout(found,2500,"nessun nuovo worker creato dal controllo aggiornamenti")}
      catch(error){lastReason=String(error?.message||error)}
     }
     registration.removeEventListener("updatefound",onFound);
     registration=await navigator.serviceWorker.getRegistration(scope)||registration;
     candidate=registration.installing||registration.waiting||candidate;
    }
    if(candidate){
     try{candidate.postMessage({type:"DSM_LOCAL_AI_SKIP_WAITING"})}catch(_){}
     await waitForWorkerActivation(candidate);
     registration=await navigator.serviceWorker.getRegistration(scope)||registration;
     const active=registration.active||navigator.serviceWorker.controller;
     if(active&&await verifyLocalAIServiceWorker(active)){window.LocalAIServiceWorkerReason="";return true}
     lastReason="nuovo Service Worker attivato ma versione non verificata: "+String(active?.scriptURL||candidate.scriptURL||"URL worker sconosciuto");
    }else{
     const active=registration.active||navigator.serviceWorker.controller;
     if(active&&await verifyLocalAIServiceWorker(active)){window.LocalAIServiceWorkerReason="";return true}
     lastReason="il browser non ha creato un nuovo worker e quello attivo non risponde con la versione attesa: "+String(active?.scriptURL||"nessun worker attivo");
    }
    await new Promise(resolve=>setTimeout(resolve,1200));
  }
  return fail(lastReason);
 }catch(error){return fail(error?.message||error)}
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
 // Il Service Worker accelera la cache offline, ma non deve bloccare la lettura.
 // Ogni asset viene scaricato same-origin e verificato sotto con SHA-256:
 // se il worker non si aggiorna sul dispositivo, la lettura online continua in sicurezza.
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
