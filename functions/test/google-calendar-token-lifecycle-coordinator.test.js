import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarTokenLifecycleCoordinator } from "../src/membership/google-calendar-token-lifecycle-coordinator.js";

const base={accessToken:"synthetic-calendar-access-token",refreshToken:"synthetic-calendar-refresh-token",expiresAt:1_000_000,version:"7",scopes:["openid","email"]};
const lease={ownerId:"calendar_owner_identifier",fencingToken:4,expiresAt:999999};
function setup({expiresAt=1_000_000,refreshFails=false}={}) {
 let stored={...base,expiresAt}; const calls=[];
 const vault={
  loadSecret:async()=>({...stored}),
  storeSecret:async value=>{calls.push(["store",value]);stored={...value.secretMaterial,version:"8"};return {version:"8"};}
 };
 const leaseService={
  acquire:async()=>{calls.push(["acquire"]);return lease;},
  renew:async()=>{calls.push(["renew"]);return lease;},
  release:async()=>{calls.push(["release"]);return true;}
 };
 const operationJournal={
  getOrCreateForTokenVersion:async()=> "0123456789abcdef0123456789abcdef",
  begin:async()=>calls.push(["begin"]),
  claimProviderRefresh:async()=>calls.push(["claim"]),
  recordReview:async value=>calls.push(["review",value.reason])
 };
 const refreshService={refresh:async value=>{
  calls.push(["refresh",value.provider]);
  if(refreshFails) throw new Error("synthetic refresh failure");
  return {accessToken:"synthetic-calendar-refreshed-access-token",refreshToken:"synthetic-calendar-rotated-refresh-token",expiresInSeconds:3600,scope:"openid email https://www.googleapis.com/auth/calendar.events"};
 }};
 const coordinator=createGoogleCalendarTokenLifecycleCoordinator({vault,refreshService,leaseService,operationJournal,now:()=>100_000});
 return {coordinator,calls,getStored:()=>stored};
}
test("returns a still-valid Calendar access token without refresh",async()=>{
 const f=setup();
 const result=await f.coordinator.ensureFresh({accountId:"account_1",connectionId:"connection_1",provider:"google_calendar_api",secretRef:"google-calendar/account_1/connection_1/abcdefghijklmnop"});
 assert.equal(result.refreshed,false);
 assert.equal(f.calls.length,0);
});
test("refreshes only the Calendar provider and stores through a fenced CAS proof",async()=>{
 const f=setup({expiresAt:100_001});
 const result=await f.coordinator.ensureFresh({accountId:"account_1",connectionId:"connection_1",provider:"google_calendar_api",secretRef:"google-calendar/account_1/connection_1/abcdefghijklmnop"});
 assert.equal(result.refreshed,true);
 assert.ok(f.calls.some(x=>x[0]==="refresh"&&x[1]==="google_calendar_api"));
 const stored=f.calls.find(x=>x[0]==="store")[1];
 assert.equal(stored.leaseProof.fencingToken,4);
 assert.equal(stored.expectedVersion,"7");
 assert.equal(f.getStored().refreshToken,"synthetic-calendar-rotated-refresh-token");
 assert.ok(f.calls.some(x=>x[0]==="release"));
});
test("rejects mailbox provider and never calls refresh",async()=>{
 const f=setup({expiresAt:100_001});
 await assert.rejects(()=>f.coordinator.ensureFresh({accountId:"account_1",connectionId:"connection_1",provider:"gmail_api",secretRef:"mailbox/account_1/connection_1/abcdefghijklmnop"}),{code:"invalid-argument"});
 assert.equal(f.calls.length,0);
});
test("records ambiguous refresh failures for review",async()=>{
 const f=setup({expiresAt:100_001,refreshFails:true});
 await assert.rejects(()=>f.coordinator.ensureFresh({accountId:"account_1",connectionId:"connection_1",provider:"google_calendar_api",secretRef:"google-calendar/account_1/connection_1/abcdefghijklmnop"}));
 assert.ok(f.calls.some(x=>x[0]==="review"&&x[1]==="refresh_response_ambiguous"));
 assert.ok(f.calls.some(x=>x[0]==="release"));
});
