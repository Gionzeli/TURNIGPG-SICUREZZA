// Transformers.js contiene riferimenti browser a `window`; in un DedicatedWorker
// forniamo l’alias del global scope PRIMA di valutare il bundle.
globalThis.window=globalThis;
await import("./vendor/qwen/transformers.bundle.js");
let generator=null,deviceName="";
const sendProgress=(id,message)=>self.postMessage({id,type:"progress",message});
self.addEventListener("message",async event=>{
 const data=event.data||{},id=data.id;
 try{
  if(data.action==="init"){
   if(!globalThis.LocalQwenRuntime?.pipeline)throw new Error("Runtime Transformers.js non disponibile nel worker.");
   const runtime=globalThis.LocalQwenRuntime;
   runtime.env.useBrowserCache=true;runtime.env.useFS=false;runtime.env.allowRemoteModels=true;
   runtime.env.backends.onnx.wasm.wasmPaths=new URL("./vendor/qwen/ort/",self.location.href).href;
   if(data.device==="wasm")runtime.env.backends.onnx.wasm.numThreads=1;
   sendProgress(id,"Download e inizializzazione Qwen nel worker ("+(data.device==="wasm"?"CPU/WASM":"WebGPU")+")…");
   generator=await runtime.pipeline("text-generation",data.modelId,{revision:data.revision,dtype:data.dtype,device:data.device,progress_callback:info=>{
    if(info?.status==="progress"&&Number.isFinite(info.progress))sendProgress(id,"Download Qwen: "+Math.round(info.progress)+"% — "+String(info.file||"modello"));
    else if(info?.status==="initiate")sendProgress(id,"Download Qwen: "+String(info.file||"preparazione file"));
    else if(info?.status==="done")sendProgress(id,"File Qwen completato: "+String(info.file||""));
   }});
   deviceName=data.device;self.postMessage({id,ok:true,result:{device:deviceName,ready:true}});return;
  }
  if(data.action==="infer"){
   if(!generator)throw new Error("Qwen non è stato inizializzato nel worker.");
   sendProgress(id,"Qwen sta analizzando il documento nel worker separato…");
   const result=await generator(data.messages,{max_new_tokens:data.maxTokens||900,do_sample:false,temperature:0});
   self.postMessage({id,ok:true,result});return;
  }
  throw new Error("Azione worker Qwen sconosciuta.");
 }catch(error){
  self.postMessage({id,ok:false,error:{name:String(error?.name||"Error"),message:String(error?.message||error||"Errore sconosciuto").slice(0,700),code:error?.code}});
 }
});
