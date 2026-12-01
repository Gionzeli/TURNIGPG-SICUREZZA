import { createHash } from "node:crypto";

const ID=/^[A-Za-z0-9_-]{1,128}$/;
const MAX_CONNECTIONS=5;
const jobKey=({accountId,connectionId,shiftId,revision,action})=>
 createHash("sha256").update(["google-calendar-shift-outbox:v1",accountId,connectionId,shiftId,String(revision),action].join("|")).digest("hex");

/**
 * Enqueues approved shift changes in the same Firestore transaction as the
 * employee-shift mutation. Only server-created active Calendar connection
 * documents are considered; no OAuth secret is stored in this queue.
 */
export function createGoogleCalendarShiftChangeEnqueuer({db}){
 if(!db||typeof db.collection!=="function"||typeof db.doc!=="function")throw new TypeError("Trusted Firestore is required.");
 return async function enqueueGoogleCalendarShiftChanges({tx,accountId,prepared,timestamp}){
  if(!tx||!ID.test(accountId??"")||!Array.isArray(prepared)||!Number.isSafeInteger(timestamp))throw new TypeError("Calendar shift enqueue context is invalid.");
  const query=db.collection("accounts/"+accountId+"/googleCalendarConnections")
   .where("provider","==","google_calendar_api").where("status","==","active").limit(MAX_CONNECTIONS+1);
  const snapshots=await tx.get(query);
  if(snapshots.size>MAX_CONNECTIONS){const error=new Error("Too many active Google Calendar connections.");error.code="resource-exhausted";throw error;}
  const connections=snapshots.docs.map(snapshot=>{
   const value=snapshot.data();
   if(!ID.test(snapshot.id)||value.connectionId!==snapshot.id||value.accountId!==accountId||
    value.provider!=="google_calendar_api"||value.status!=="active"||
    typeof value.calendarId!=="string"||!value.calendarId||
    typeof value.clientId!=="string"||!value.clientId||
    typeof value.secretRef!=="string"||!value.secretRef.startsWith("google-calendar/"+accountId+"/"+snapshot.id+"/")){
     const error=new Error("Google Calendar connection metadata is malformed.");error.code="failed-precondition";throw error;
   }
   return snapshot.id;
  });
  const jobs=[];
  for(const item of prepared){
   const revision=item.operation==="create"?1:item.current.revision+1;
   if(!Number.isSafeInteger(revision)||revision<1){const error=new Error("Shift revision is invalid for Calendar sync.");error.code="failed-precondition";throw error;}
   const action=item.operation==="delete"||item.normalized.type!=="turno"?"delete":"upsert";
   const shift=action==="upsert"?{id:item.shiftId,date:item.normalized.date,post:item.normalized.post,
    start_time:item.normalized.start_time,end_time:item.normalized.end_time}:undefined;
   for(const connectionId of connections){
    const job={accountId,connectionId,shiftId:item.shiftId,revision,action,...(shift?{shift}:{})};
    const jobId=jobKey(job);
    const ref=db.doc("accounts/"+accountId+"/googleCalendarSyncOutbox/"+jobId);
    jobs.push({job,jobId,ref});
   }
  }
  const existing=await Promise.all(jobs.map(async item=>({item,snapshot:await tx.get(item.ref)})));
  for(const {item,snapshot} of existing){
   if(snapshot.exists){
    const old=snapshot.data();
    if(old.accountId!==item.job.accountId||old.connectionId!==item.job.connectionId||
      old.shiftId!==item.job.shiftId||old.revision!==item.job.revision||old.action!==item.job.action){
      const error=new Error("Calendar outbox idempotency key conflict.");error.code="already-exists";throw error;
    }
   }
  }
  for(const {item,snapshot} of existing){
   if(snapshot.exists)continue;
   tx.create(item.ref,{...item.job,schemaVersion:1,status:"pending",attempts:0,nextAttemptAt:timestamp,
    createdAt:timestamp,updatedAt:timestamp,fencingToken:0,leaseOwner:null,leaseExpiresAt:0});
  }
  return Object.freeze({enqueued:existing.filter(x=>!x.snapshot.exists).length,connections:connections.length});
 };
}
