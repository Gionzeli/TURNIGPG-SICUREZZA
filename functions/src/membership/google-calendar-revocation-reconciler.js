import {randomUUID} from "node:crypto";

const ID=/^[A-Za-z0-9_-]{1,128}$/;
const OPAQUE=/^[A-Za-z0-9_-]{16,128}$/;

/**
 * Idempotently reconciles owner-authorized disconnects and partial OAuth
 * provisioning cleanup. It only acts on trusted server-side connection
 * records in cleanup_required/revoking state and the exact scoped vault ref.
 */
export function createGoogleCalendarRevocationReconciler({
 connectionStore,leaseService,backend,createOperationId=()=>randomUUID().replace(/-/g,"")
}){
 if(typeof connectionStore?.loadRevocationCandidate!=="function"||
  typeof connectionStore?.markRevoked!=="function"||
  typeof leaseService?.disable!=="function"||
  typeof leaseService?.assertRevocationPending!=="function"||
  typeof backend?.revokeSecret!=="function")
  throw new TypeError("Google Calendar revocation reconciliation dependencies are incomplete.");

 return Object.freeze({
  async process({accountId,connectionId}){
   if(!ID.test(accountId??"")||!ID.test(connectionId??"")){
    const error=new Error("Google Calendar reconciliation selector is invalid.");
    error.code="invalid-argument";throw error;
   }
   const candidate=await connectionStore.loadRevocationCandidate({accountId,connectionId});
   if(!candidate)return Object.freeze({status:"not_pending"});
   const secretMatch=typeof candidate.secretRef==="string"?
    /^google-calendar\\/([A-Za-z0-9_-]{1,128})\\/([A-Za-z0-9_-]{1,128})\\/([A-Za-z0-9_-]{16,128})$/.exec(candidate.secretRef):null;
   if(candidate.accountId!==accountId||candidate.connectionId!==connectionId||
    candidate.provider!=="google_calendar_api"||
    !["cleanup_required","revoking"].includes(candidate.status)||
    typeof candidate.ownerUid!=="string"||!ID.test(candidate.ownerUid)||
    !secretMatch||secretMatch[1]!==accountId||secretMatch[2]!==connectionId)
    return Object.freeze({status:"invalid_candidate"});

   try{
    await leaseService.disable({accountId,connectionId});
    const gate=await leaseService.assertRevocationPending({accountId,connectionId});
    if(gate?.leaseActive)return Object.freeze({status:"waiting_for_lease"});
    const operationId=createOperationId();
    if(typeof operationId!=="string"||!OPAQUE.test(operationId))
     throw new Error("Google Calendar cleanup operation identity is unavailable.");
    const result=await backend.revokeSecret({secretRef:candidate.secretRef,operationId});
    if(result?.status!=="revoked")return Object.freeze({status:"pending"});
    await connectionStore.markRevoked({accountId,connectionId,ownerUid:candidate.ownerUid,
     expectedSecretRef:candidate.secretRef});
    return Object.freeze({status:"revoked"});
   }catch(error){
    return Object.freeze({status:"retry",errorCode:typeof error?.code==="string"?error.code:"unavailable"});
   }
  }
 });
}

export function createGoogleCalendarRevocationDispatcher({connectionStore,reconciler,maxBatchSize=25}){
 if(typeof connectionStore?.listRevocationCandidates!=="function"||
  typeof reconciler?.process!=="function"||!Number.isSafeInteger(maxBatchSize)||
  maxBatchSize<1||maxBatchSize>100)
  throw new TypeError("Google Calendar revocation dispatcher dependencies are incomplete.");
 return Object.freeze({
  async dispatchAccount({accountId,limit=maxBatchSize}){
   if(!ID.test(accountId??"")||!Number.isSafeInteger(limit)||limit<1||limit>maxBatchSize){
    const error=new Error("Google Calendar revocation dispatch bounds are invalid.");
    error.code="invalid-argument";throw error;
   }
   const candidates=await connectionStore.listRevocationCandidates({accountId,limit});
   if(!Array.isArray(candidates)||candidates.length>limit)
    throw new Error("Google Calendar revocation candidate scan is invalid.");
   const results=[];
   for(const candidate of candidates){
    if(candidate?.accountId!==accountId||typeof candidate.connectionId!=="string"||!ID.test(candidate.connectionId)){
     results.push(Object.freeze({status:"invalid_candidate"}));continue;
    }
    results.push(await reconciler.process({accountId,connectionId:candidate.connectionId}));
   }
   return Object.freeze({scanned:candidates.length,revoked:results.filter(x=>x.status==="revoked").length,
    waiting:results.filter(x=>x.status==="waiting_for_lease").length,
    pending:results.filter(x=>["pending","retry"].includes(x.status)).length,results:Object.freeze(results)});
  }
 });
}
