import { createHash, randomUUID } from "node:crypto";

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const SHIFT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_ATTEMPTS = 12;
const MAX_LEASE_MS = 5 * 60 * 1000;

function fail(code,message){const error=new Error(message);error.code=code;throw error;}
function safeNow(now){const value=now();if(!Number.isSafeInteger(value)||value<0)fail("unavailable","Calendar outbox clock is invalid.");return value;}
function jobKey({accountId,connectionId,shiftId,revision,action}){
 return createHash("sha256").update(["google-calendar-shift-outbox:v1",accountId,connectionId,shiftId,String(revision),action].join("|")).digest("hex");
}

/** Durable account-scoped outbox. Shift payload is server-side only; callers cannot select Firestore paths. */
export function createGoogleCalendarShiftOutboxFirestoreAdapter({firestore,now=()=>Date.now(),createOwnerId=randomUUID}){
 if(!firestore||typeof firestore.doc!=="function"||typeof firestore.runTransaction!=="function")throw new TypeError("Google Calendar outbox Firestore dependency is required.");
 function refFor({accountId,jobId}) {
  if(!ID.test(accountId??"")||!/^[a-f0-9]{64}$/.test(jobId??""))fail("invalid-argument","Google Calendar outbox reference is invalid.");
  return firestore.doc("accounts/"+accountId+"/googleCalendarSyncOutbox/"+jobId);
 }
 function validate(input){
  if(!input||!ID.test(input.accountId??"")||!ID.test(input.connectionId??"")||!SHIFT_ID.test(input.shiftId??"")||
    !Number.isSafeInteger(input.revision)||input.revision<1||!["upsert","delete"].includes(input.action)||
    (input.action==="upsert"&&(!input.shift||typeof input.shift!=="object"||Array.isArray(input.shift)||input.shift.id!==input.shiftId))||
    (input.action==="delete"&&input.shift!==undefined))fail("invalid-argument","Google Calendar outbox job is invalid.");
 }
 return Object.freeze({
  async listDueJobs({accountId,limit=50}){
   if(!ID.test(accountId??"")||!Number.isSafeInteger(limit)||limit<1||limit>100)fail("invalid-argument","Calendar outbox scan bounds are invalid.");
   const timestamp=safeNow(now);
   const collection=firestore.collection("accounts/"+accountId+"/googleCalendarSyncOutbox");
   const [pending,expired]=await Promise.all([
    collection.where("status","in",["pending","retry"]).where("nextAttemptAt","<=",timestamp).orderBy("nextAttemptAt","asc").limit(limit).get(),
    collection.where("status","==","processing").where("leaseExpiresAt","<=",timestamp).orderBy("leaseExpiresAt","asc").limit(limit).get()
   ]);
   const ids=new Set();
   for(const snapshot of [...(pending.docs||[]),...(expired.docs||[])])if(snapshot?.id&&/^[a-f0-9]{64}$/.test(snapshot.id))ids.add(snapshot.id);
   return Object.freeze([...ids].slice(0,limit));
  },
  async enqueue(input){
   validate(input);const createdAt=safeNow(now);const jobId=jobKey(input);const ref=refFor({accountId:input.accountId,jobId});
   const immutable={accountId:input.accountId,connectionId:input.connectionId,shiftId:input.shiftId,revision:input.revision,action:input.action,...(input.shift?{shift:input.shift}:{})};
   let resultingStatus="pending";
   await firestore.runTransaction(async tx=>{
    const snapshot=await tx.get(ref);
    if(snapshot?.exists){
     const old=snapshot.data?.()||{};
     for(const key of ["accountId","connectionId","shiftId","revision","action"])if(old[key]!==immutable[key])fail("already-exists","Calendar outbox idempotency key conflicts.");
     resultingStatus=old.status;
     return;
    }
    tx.create(ref,{...immutable,schemaVersion:1,status:"pending",attempts:0,nextAttemptAt:createdAt,createdAt,updatedAt:createdAt,fencingToken:0,leaseOwner:null,leaseExpiresAt:0});
   });
   return Object.freeze({jobId,status:resultingStatus});
  },
  async claim({accountId,jobId,leaseMs=60_000}){
   if(!Number.isSafeInteger(leaseMs)||leaseMs<1000||leaseMs>MAX_LEASE_MS)fail("invalid-argument","Calendar outbox lease duration is invalid.");
   const ref=refFor({accountId,jobId});const timestamp=safeNow(now);const owner=createOwnerId();
   if(typeof owner!=="string"||!ID.test(owner))fail("unavailable","Calendar outbox lease owner unavailable.");
   let claimed=null;
   await firestore.runTransaction(async tx=>{
    const snapshot=await tx.get(ref);if(!snapshot?.exists)fail("not-found","Calendar outbox job not found.");
    const current=snapshot.data?.()||{};
    if(current.schemaVersion!==1||current.accountId!==accountId||!ID.test(current.connectionId??"")||
      !SHIFT_ID.test(current.shiftId??"")||!Number.isSafeInteger(current.revision)||current.revision<1||
      !["upsert","delete"].includes(current.action)||!Number.isSafeInteger(current.attempts)||current.attempts<0||
      !Number.isSafeInteger(current.fencingToken)||current.fencingToken<0)fail("failed-precondition","Calendar outbox job is malformed.");
    if(current.status==="done"||current.status==="dead")return;
    if(current.status==="processing"&&current.leaseExpiresAt>timestamp)fail("lease-held","Calendar outbox job is already leased.");
    if(!["pending","retry","processing"].includes(current.status)||current.nextAttemptAt>timestamp)fail("failed-precondition","Calendar outbox job is not due.");
    if(current.fencingToken>=Number.MAX_SAFE_INTEGER)fail("unavailable","Calendar outbox fencing limit reached.");
    claimed=Object.freeze({...current,jobId,ownerId:owner,fencingToken:current.fencingToken+1,leaseExpiresAt:timestamp+leaseMs});
    tx.update(ref,{status:"processing",leaseOwner:owner,fencingToken:claimed.fencingToken,leaseExpiresAt:claimed.leaseExpiresAt,updatedAt:timestamp});
   });
   return claimed;
  },
  async complete({accountId,jobId,lease}){
   const ref=refFor({accountId,jobId});const timestamp=safeNow(now);let done=false;
   await firestore.runTransaction(async tx=>{
    const snapshot=await tx.get(ref);const current=snapshot?.data?.()||{};
    if(!snapshot?.exists||current.status!=="processing"||current.leaseOwner!==lease?.ownerId||current.fencingToken!==lease?.fencingToken||current.leaseExpiresAt<=timestamp)fail("lease-lost","Calendar outbox lease was lost.");
    tx.update(ref,{status:"done",completedAt:timestamp,updatedAt:timestamp,leaseOwner:null,leaseExpiresAt:0});done=true;
   });return done;
  },
  async retry({accountId,jobId,lease,errorCode}){
   const ref=refFor({accountId,jobId});const timestamp=safeNow(now);let result;
   await firestore.runTransaction(async tx=>{
    const snapshot=await tx.get(ref);const current=snapshot?.data?.()||{};
    if(!snapshot?.exists||current.status!=="processing"||current.leaseOwner!==lease?.ownerId||current.fencingToken!==lease?.fencingToken||current.leaseExpiresAt<=timestamp)fail("lease-lost","Calendar outbox lease was lost.");
    const attempts=current.attempts+1;const dead=attempts>=MAX_ATTEMPTS;
    const delay=Math.min(6*60*60*1000,30_000*2**Math.min(attempts-1,10));
    result=Object.freeze({status:dead?"dead":"retry",attempts,nextAttemptAt:timestamp+delay});
    tx.update(ref,{status:result.status,attempts,lastErrorCode:typeof errorCode==="string"?errorCode.slice(0,64):"unavailable",nextAttemptAt:result.nextAttemptAt,updatedAt:timestamp,leaseOwner:null,leaseExpiresAt:0});
   });return result;
  }
 });
}
