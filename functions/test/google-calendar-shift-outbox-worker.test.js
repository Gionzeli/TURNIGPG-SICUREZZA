import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarShiftOutboxWorker } from "../src/membership/google-calendar-shift-outbox-worker.js";

const job={connectionId:"connection_1",shiftId:"shift_1",revision:2,action:"upsert",
 shift:{id:"shift_1",date:"2026-12-10",start_time:"22:00",end_time:"06:00",post:"Servizio",address:"Via Roma"}};
function fixture({action="upsert",connectionStatus="active",apiError=null}={}){
 const calls=[];const lease={...job,action,status:"processing",ownerId:"owner_identifier_123",fencingToken:1};
 const outbox={
  claim:async()=>lease,
  complete:async()=>{calls.push("complete");},
  retry:async({errorCode})=>{calls.push(["retry",errorCode]);return {status:"retry",attempts:1,nextAttemptAt:99999};}
 };
 const worker=createGoogleCalendarShiftOutboxWorker({
  outbox,
  loadCurrentShiftState:async()=>({status:action==="delete"?"deleted":"active",revision:2}),
  loadActiveConnection:async()=>({status:connectionStatus,provider:"google_calendar_api",secretRef:"google-calendar/account_1/connection_1/abcdefghijklmnop",
   clientId:"google-client-id-123",calendarId:"primary"}),
  loadOAuthClientSecret:async()=>"server-side-secret-value",
  tokenLifecycle:{ensureFresh:async args=>{calls.push(["token",args]);return {status:"active",accessToken:"access-token-1234567890"};}},
  calendarApi:{
   upsertEvent:async args=>{calls.push(["upsert",args]);if(apiError)throw apiError;},
   deleteEvent:async args=>{calls.push(["delete",args]);if(apiError)throw apiError;}
  }
 });
 return {worker,calls};
}

test("upsert worker maps overnight shifts and completes after provider success",async()=>{
 const f=fixture();const result=await f.worker.process({accountId:"account_1",jobId:"a".repeat(64)});
 assert.equal(result.status,"synced");
 const event=f.calls.find(x=>Array.isArray(x)&&x[0]==="upsert")[1].event;
 assert.equal(event.end.dateTime,"2026-12-11T06:00:00");
 assert.equal(event.start.timeZone,"Europe/Rome");
 assert.deepEqual(f.calls.at(-1),"complete");
});

test("delete worker uses deterministic event identity",async()=>{
 const f=fixture({action:"delete"});const result=await f.worker.process({accountId:"account_1",jobId:"b".repeat(64)});
 assert.equal(result.status,"synced");
 assert.equal(f.calls.find(x=>Array.isArray(x)&&x[0]==="delete")[1].eventId.length,64);
});

test("provider errors schedule a retry without marking the job complete",async()=>{
 const f=fixture({apiError:Object.assign(new Error("provider down"),{code:"unavailable"})});
 const result=await f.worker.process({accountId:"account_1",jobId:"c".repeat(64)});
 assert.equal(result.status,"retry");
 assert.deepEqual(f.calls.at(-1),["retry","unavailable"]);
});

test("inactive connections never call Calendar API and remain retryable",async()=>{
 const f=fixture({connectionStatus:"revoking"});
 const result=await f.worker.process({accountId:"account_1",jobId:"d".repeat(64)});
 assert.equal(result.status,"retry");
 assert.equal(f.calls.some(x=>Array.isArray(x)&&["upsert","delete"].includes(x[0])),false);
});


test("missing server OAuth client secret never reaches token or Calendar API",async()=>{
 const f=fixture();
 // A worker without a server-side OAuth secret resolver is rejected at composition time.
 assert.throws(()=>createGoogleCalendarShiftOutboxWorker({
  outbox:{claim:async()=>null,complete:async()=>{},retry:async()=>{}},
  loadActiveConnection:async()=>({status:"active",provider:"google_calendar_api"}),
  loadCurrentShiftState:async()=>({status:"active",revision:1}),
  tokenLifecycle:{ensureFresh:async()=>({status:"active",accessToken:"access-token-1234567890"})},
  calendarApi:{upsertEvent:async()=>{},deleteEvent:async()=>{}}
 }),/dependencies are required/);
 assert.equal(f.calls.some(x=>Array.isArray(x)&&x[0]==="upsert"),false);
});


test("superseded shift revisions are completed without contacting Google",async()=>{
 const calls=[];const lease={...job,revision:1};
 const worker=createGoogleCalendarShiftOutboxWorker({
  outbox:{claim:async()=>lease,complete:async()=>calls.push("complete"),retry:async()=>{throw new Error("unexpected retry");}},
  loadCurrentShiftState:async()=>({status:"active",revision:2}),
  loadActiveConnection:async()=>{calls.push("connection");return null;},
  loadOAuthClientSecret:async()=>{calls.push("secret");return "secret-abcdefghijklmnop";},
  tokenLifecycle:{ensureFresh:async()=>{calls.push("token");}},
  calendarApi:{upsertEvent:async()=>calls.push("upsert"),deleteEvent:async()=>calls.push("delete")}
 });
 const result=await worker.process({accountId:"account_1",jobId:"e".repeat(64)});
 assert.equal(result.status,"superseded");
 assert.deepEqual(calls,["complete"]);
});
