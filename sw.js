/* Turni GPG/sicurezza - service worker. Lettura documenti affidata a Gemini; PDF.js resta isolato dalle importazioni Gemini, che ricevono direttamente i PDF. */
const CACHE_PREFIX="turnigpg-tg-v";
const VERSION=CACHE_PREFIX+"3.396";
const ASSETS=["./","index.html","firebase-config.js","favicon.ico","manifest.webmanifest","manifest-gpg.webmanifest","manifest-sicurezza.webmanifest","manifest-portierato.webmanifest","install-gpg.html","install-sicurezza.html","install-portierato.html","icon-gpg.svg","icon-sicurezza.svg","icon-portierato.svg","updates.json","local-reader.js?v=3.396","firebase-ai-reader.js?v=3.396","document-redaction.js?v=3.396","document-learning-archive.js?v=3.396","vendor/pdfjs/pdf.min.js","vendor/pdfjs/pdf.worker.min.js","local-document-layouts.js","local-document-pipeline.js","local-payroll-contract.js","local-shift-contract.js","local-learning.js","src/ui/legacy-migration-page.js?v=2","src/ui/shift-calendar-export.js","src/ui/dsm-canonical-account-bridge.js","src/ui/dsm-canonical-account-bootstrap.js","src/ui/dsm-membership-invite-page.js","src/ui/dsm-core-workspace.js","src/ui/shift-page.js","src/ui/history-page.js","src/ui/history-viewer.js","src/ui/history-csv-export.js","src/core/account/account-context.js","src/core/account/account-guard.js","src/core/account/account-lifecycle-coordinator.js","src/core/account/account-lifecycle-cross-tab.js","src/core/database/create-dsm-session.js","src/core/database/database-errors.js","src/core/database/database-schema.js","src/core/database/database-transactions.js","src/core/database/database.js","src/core/database/index.js","src/core/legacy/legacy-read-adapter.js","src/core/repositories/absence-repository.js","src/core/repositories/base-repository.js","src/core/repositories/history-repository.js","src/core/repositories/migration-job-repository.js","src/core/repositories/profile-repository.js","src/core/repositories/quarantine-repository.js","src/core/repositories/settings-repository.js","src/core/repositories/shift-repository.js","src/core/services/absence-service.js","src/core/services/history-service.js","src/core/services/legacy-shift-import-service.js","src/core/services/profile-service.js","src/core/services/service-validation.js","src/core/services/shift-service.js","src/adapters/firebase/firebase-auth-adapter.js","favicon-32.png","icon-192.png","icon-512.png","icon.svg"];
const REQUIRED_ROLES=["pdfjs-browser","pdfjs-worker","paddle-runtime","paddle-det-model","paddle-rec-model","paddle-wasm"];
const MULTI_FILE_ROLES=new Set(["paddle-wasm"]);
const EXPECTED_ENTRYPOINTS={"pdfjs-browser":"vendor/pdfjs/pdf.min.js","pdfjs-worker":"vendor/pdfjs/pdf.worker.min.js","paddle-runtime":"vendor/paddle/paddleocr.bundle.js","paddle-det-model":"vendor/paddle/models/PP-OCRv6_small_det.tar","paddle-rec-model":"vendor/paddle/models/PP-OCRv6_small_rec.tar"};
const APP_SCOPE=new URL("./",self.registration.scope);

async function installLocalAIAssets(cache){
  // Never retain AI files from a previous or interrupted install attempt.
  // Only assets revalidated against the current manifest may survive this pass.
  const cachedRequests=await cache.keys();
  for(const request of cachedRequests){
    const cachedUrl=new URL(request.url);
    if(cachedUrl.origin!==self.location.origin||!cachedUrl.pathname.startsWith(APP_SCOPE.pathname))continue;
    const relativePath=cachedUrl.pathname.slice(APP_SCOPE.pathname.length);
    if(relativePath.startsWith("vendor/")||relativePath.startsWith("models/")){
      await cache.delete(request);
    }
  }
  const response=await fetch(new URL("local-ai-assets.json",APP_SCOPE),{cache:"no-store",credentials:"same-origin"});
  if(!response.ok)throw new Error("Manifest asset AI locale non leggibile");
  const manifest=await response.json();
  if(manifest?.schemaVersion!==1||!Array.isArray(manifest.assets)||typeof manifest.enabled!=="boolean"||
    manifest.mode!=="bundled-offline"||!Array.isArray(manifest.requiredRoles)||
    manifest.requiredRoles.length!==REQUIRED_ROLES.length||
    manifest.requiredRoles.some((role,index)=>role!==REQUIRED_ROLES[index])){
    throw new Error("Manifest asset AI locale non valido o non coerente con i ruoli canonici");
  }
  if(!manifest.enabled){
    if(manifest.assets.length)throw new Error("Manifest AI disabilitato ma contiene asset");
    return;
  }
  const knownRoles=new Set(REQUIRED_ROLES);
  for(const item of manifest.assets){
    if(!item||typeof item.role!=="string"||!knownRoles.has(item.role)){
      throw new Error("Ruolo asset AI sconosciuto o non valido");
    }
  }
  const roles=new Set();
  for(const item of manifest.assets){
    if(!MULTI_FILE_ROLES.has(item.role)&&roles.has(item.role)){
      throw new Error("Ruolo asset AI non ripetibile: "+item.role);
    }
    roles.add(item.role);
  }
  const missing=REQUIRED_ROLES.filter(role=>!roles.has(role));
  if(missing.length)throw new Error("Pacchetto AI incompleto: "+missing.join(", "));
  for(const [role,expectedPath] of Object.entries(EXPECTED_ENTRYPOINTS)){
    if(!manifest.assets.some(item=>item.role===role&&item.path===expectedPath)){
      throw new Error("Entry point AI richiesto mancante per "+role);
    }
  }
  const seen=new Set();
  const validated=[];
  for(const item of manifest.assets){
    if(!item||typeof item.path!=="string"||! /^(vendor|models)\/[a-zA-Z0-9._/-]+$/.test(item.path)||item.path.split("/").some(segment=>!segment||segment==="."||segment===".."))throw new Error("Percorso asset AI non valido");
    if(item.role==="paddle-wasm"&&!item.path.startsWith("vendor/paddle/ort/"))throw new Error("WASM PaddleOCR fuori directory");
    const url=new URL(item.path,APP_SCOPE);
    if(url.origin!==self.location.origin||!url.pathname.startsWith(APP_SCOPE.pathname))throw new Error("Asset AI fuori dall'origine locale");
    if(seen.has(url.href))throw new Error("Asset AI duplicato");seen.add(url.href);
    if(!Number.isSafeInteger(item.sizeBytes)||item.sizeBytes<1||!/^[a-f0-9]{64}$/i.test(item.sha256||"")||typeof item.version!=="string"||!item.version.trim()||typeof item.license!=="string"||!item.license.trim()||typeof item.source!=="string"||!item.source.trim())throw new Error("Dimensione o SHA-256 mancante per "+item.path);
    validated.push({item,url});
  }
  // Download and digest a small bounded batch concurrently, avoiding serial waits
  // on large model files while keeping peak memory reasonable on mobile devices.
  let cursor=0;
  async function worker(){
    while(cursor<validated.length){
      const entry=validated[cursor++],{item,url}=entry;
      const assetResponse=await fetch(url.href,{cache:"no-store",credentials:"same-origin"});
      if(!assetResponse.ok)throw new Error("Asset AI mancante: "+item.path);
      const bytes=await assetResponse.arrayBuffer();
      if(bytes.byteLength!==item.sizeBytes)throw new Error("Dimensione errata: "+item.path);
      const digest=await crypto.subtle.digest("SHA-256",bytes);
      const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
      if(hash.toLowerCase()!==item.sha256.toLowerCase())throw new Error("SHA-256 non valido: "+item.path);
      const headers=new Headers(assetResponse.headers);headers.set("X-Local-AI-SHA256",hash);
      await cache.put(url.href,new Response(bytes,{status:200,statusText:"OK",headers}));
    }
  }
  await Promise.all(Array.from({length:Math.min(2,validated.length)},()=>worker()));
}

self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(VERSION);
    // Attiva prima il Service Worker: il download dei modelli OCR pesanti
    // avviene on-demand nel bootstrap, che li verifica e li mette in cache a gruppi.
    // Non bloccare l'installazione/attivazione del worker sui modelli AI.
    await cache.addAll(ASSETS);
    await self.skipWaiting();
  })());
});

self.addEventListener("message",event=>{
  if(event.data?.type==="DSM_LOCAL_AI_SKIP_WAITING"){
    event.waitUntil(self.skipWaiting());
    return;
  }
  if(event.data?.type==="DSM_LOCAL_AI_SW_VERSION"){
    event.ports?.[0]?.postMessage({version:VERSION});
    return;
  }
  if(event.data?.type==="DSM_LOCAL_AI_CLAIM_CLIENT"){
    event.waitUntil(self.clients.claim().then(()=>{
      event.ports?.[0]?.postMessage({claimed:true,version:VERSION});
    }).catch(error=>{
      event.ports?.[0]?.postMessage({claimed:false,version:VERSION,error:String(error)});
    }));
  }
});

self.addEventListener("activate",event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(
    keys.filter(key=>(key.startsWith(CACHE_PREFIX)&&key!==VERSION)||key==="turnigpg-qwen-model-v1").map(key=>caches.delete(key))
  )).then(()=>self.clients.claim()));
});

self.addEventListener("fetch",event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=="GET"||url.origin!==self.location.origin)return;
  const appAssetPath=url.pathname.startsWith(APP_SCOPE.pathname);
  const relativePath=appAssetPath?url.pathname.slice(APP_SCOPE.pathname.length):"";
  // PDF.js è un asset statico dell'app, NON un modello OCR: non deve passare dal manifest AI.
  if(relativePath==="vendor/pdfjs/pdf.min.js"||relativePath==="vendor/pdfjs/pdf.worker.min.js"){
    event.respondWith((async()=>{
      const cache=await caches.open(VERSION);
      const cached=await cache.match(new URL(relativePath,APP_SCOPE).href);
      if(cached)return cached;
      const response=await fetch(new URL(relativePath,APP_SCOPE),{cache:"no-store",credentials:"same-origin"});
      if(response.ok)await cache.put(new URL(relativePath,APP_SCOPE).href,response.clone());
      return response;
    })());
    return;
  }
  if(relativePath.startsWith("vendor/")){
    event.respondWith((async()=>{
      const cache=await caches.open(VERSION);
      const hit=await cache.match(request,{ignoreVary:true,ignoreSearch:true});
      if(hit&&hit.headers.get("X-Local-AI-SHA256"))return hit;
      // Cache miss: recupera same-origin e verifica manifest, dimensione e SHA-256 prima di servire.
      try{
        const mr=await fetch(new URL("local-ai-assets.json",APP_SCOPE),{cache:"no-store",credentials:"same-origin"});
        if(!mr.ok)throw new Error("manifest non raggiungibile");
        const manifest=await mr.json(),item=manifest.assets?.find(entry=>entry.path===relativePath);
        if(!manifest.enabled||!item||!Number.isSafeInteger(item.sizeBytes)||!/^[a-f0-9]{64}$/i.test(item.sha256||""))throw new Error("asset non attestato");
        const network=await fetch(new URL(relativePath,APP_SCOPE),{cache:"no-store",credentials:"same-origin"});
        if(!network.ok)throw new Error("asset non disponibile");
        const bytes=await network.arrayBuffer();
        if(bytes.byteLength!==item.sizeBytes)throw new Error("dimensione non valida");
        const digest=await crypto.subtle.digest("SHA-256",bytes);
        const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
        if(hash.toLowerCase()!==item.sha256.toLowerCase())throw new Error("SHA-256 non valido");
        const headers=new Headers(network.headers);headers.set("X-Local-AI-SHA256",hash);
        const verified=new Response(bytes,{status:200,statusText:"OK",headers});
        await cache.put(new URL(relativePath,APP_SCOPE).href,verified.clone());
        return verified;
      }catch(error){
        return new Response("Asset OCR non disponibile/verificato: "+String(error?.message||error),{status:503,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
      }
    })());
    return;
  }
  const save=response=>{
    if(response&&response.ok){const copy=response.clone();caches.open(VERSION).then(cache=>cache.put(request,copy))}
    return response;
  };
  if(request.mode==="navigate"){
    event.respondWith(fetch(request,{cache:"no-store"}).then(save).catch(()=>caches.open(VERSION).then(cache=>cache.match(request).then(hit=>hit||cache.match(new URL("index.html",APP_SCOPE).href)))));
    return;
  }
  if(url.pathname.endsWith("/updates.json")){
    event.respondWith(fetch(request,{cache:"no-store"}).then(save).catch(()=>caches.open(VERSION).then(cache=>cache.match(request))));
    return;
  }
  event.respondWith(caches.open(VERSION).then(cache=>cache.match(request).then(hit=>hit||fetch(request).then(save))));
});
