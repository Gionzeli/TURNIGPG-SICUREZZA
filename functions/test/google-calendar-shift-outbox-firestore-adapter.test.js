import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarShiftOutboxFirestoreAdapter } from "../src/membership/google-calendar-shift-outbox-firestore-adapter.js";

function fixture(){
 let time=1000;const docs=new Map();
 const firestore={
  doc:path=>({path}),
  runTransaction:async callback=>{
   const writes=[];const tx={
    get:async ref=>({exists:docs.has(ref.path),data:()=>docs.get(ref.path)}),
    create:(ref,value)=>writes.push(["create",ref,value]),
    update:(ref,value)=>writes.push(["update",ref,value])
   };
   const result=await callback(tx);
   for(const [kind,ref,value] of writes){
    if(kind==="create"&&docs.has(ref.path))throw new Error("already exists");
    docs.set(ref.path,kind==="update"?{...docs.get(ref.path),...value}:value);
   }
   return result;
  }
 };
 return {service:createGoogleCalendarShiftOutboxFirestoreAdapter({firestore,now:()=>time,createOwnerId:()=>"owner_identifier_123"}),docs,advance:n=>time+=n};
}
const input={accountId:"account_1",connectionId:"connection_1",shiftId:"shift_1",revision:1,action:"upsert",
 shift:{id:"shift_1",date:"2026-12-10",start_time:"08:00",end_time:"16:00",post:"Ingresso"}};

test("enqueue is idempotent for the same shift revision",async()=>{
 const f=fixture();const a=await f.service.enqueue(input);const b=await f.service.enqueue(input);
 assert.equal(a.jobId,b.jobId);assert.equal(f.docs.size,1);
});

test("claim fences workers and completion is durable",async()=>{
 const f=fixture();const {jobId}=await f.service.enqueue(input);
 const lease=await f.service.claim({accountId:input.accountId,jobId});
 assert.equal(lease.status,"pending");assert.equal(lease.fencingToken,1);
 assert.equal(await f.service.complete({accountId:input.accountId,jobId,lease}),true);
 assert.equal((await f.service.enqueue(input)).status,"done");
 assert.equal(await f.service.claim({accountId:input.accountId,jobId}),null);
});

test("retry uses bounded exponential backoff and eventually dead-letters",async()=>{
 const f=fixture();const {jobId}=await f.service.enqueue(input);
 let lease=await f.service.claim({accountId:input.accountId,jobId});
 let result=await f.service.retry({accountId:input.accountId,jobId,lease,errorCode:"unavailable"});
 assert.equal(result.status,"retry");assert.equal(result.attempts,1);
 f.advance(result.nextAttemptAt-1000);
 for(let i=1;i<12;i++){
  lease=await f.service.claim({accountId:input.accountId,jobId});
  result=await f.service.retry({accountId:input.accountId,jobId,lease,errorCode:"unavailable"});
  f.advance(result.nextAttemptAt-1000);
 }
 assert.equal(result.status,"dead");assert.equal(result.attempts,12);
});

test("active worker lease prevents a concurrent claim",async()=>{
 const f=fixture();const {jobId}=await f.service.enqueue(input);
 await f.service.claim({accountId:input.accountId,jobId});
 await assert.rejects(()=>f.service.claim({accountId:input.accountId,jobId}),{code:"lease-held"});
});


test("due scan includes ready jobs and expired processing leases with a hard limit",async()=>{
 const docs=new Map([
  ["accounts/account_1/googleCalendarSyncOutbox/"+ "a".repeat(64),{status:"pending",nextAttemptAt:900}],
  ["accounts/account_1/googleCalendarSyncOutbox/"+ "b".repeat(64),{status:"retry",nextAttemptAt:1000}],
  ["accounts/account_1/googleCalendarSyncOutbox/"+ "c".repeat(64),{status:"processing",leaseExpiresAt:999}],
  ["accounts/account_1/googleCalendarSyncOutbox/"+ "d".repeat(64),{status:"processing",leaseExpiresAt:1001}],
  ["accounts/account_1/googleCalendarSyncOutbox/"+ "e".repeat(64),{status:"done",nextAttemptAt:1}]
 ]);
 const firestore={
  doc:path=>({path}),runTransaction:async()=>{},
  collection:path=>{
   const filters=[];let max=100;
   const query={
    where(field,op,value){filters.push([field,op,value]);return query;},
    orderBy(){return query;},limit(n){max=n;return query;},
    async get(){
     const rows=[...docs.entries()].filter(([path])=>path.startsWith(pathPrefix(path,path)));
     const filtered=[...docs.entries()].filter(([docPath,data])=>docPath.startsWith(path+"/")&&filters.every(([field,op,value])=>{
      if(op==="in")return value.includes(data[field]);
      if(op==="<=")return data[field]<=value;
      if(op==="==")return data[field]===value;
      return false;
     })).slice(0,max);
     return {docs:filtered.map(([docPath])=>({id:docPath.split("/").at(-1)}))};
    }
   };return query;
  }
 };
 function pathPrefix(docPath,collectionPath){return collectionPath;}
 const service=createGoogleCalendarShiftOutboxFirestoreAdapter({firestore,now:()=>1000});
 const ids=await service.listDueJobs({accountId:"account_1",limit:3});
 assert.deepEqual(new Set(ids),new Set(["a".repeat(64),"b".repeat(64),"c".repeat(64)]));
 assert.equal(ids.length,3);
});
