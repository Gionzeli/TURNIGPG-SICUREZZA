import test from "node:test";
import assert from "node:assert/strict";
import {createGoogleCalendarRevocationReconciler,createGoogleCalendarRevocationDispatcher} from "../src/membership/google-calendar-revocation-reconciler.js";

const candidate={accountId:"account_1",connectionId:"connection_1",ownerUid:"member_1",
 provider:"google_calendar_api",status:"cleanup_required",
 secretRef:"google-calendar/account_1/connection_1/abcdefghijklmnop"};

function fixture({leaseActive=false,revokeStatus="revoked",revokeError=false}={}){
 const calls=[];let current={...candidate};
 const reconciler=createGoogleCalendarRevocationReconciler({
  connectionStore:{
   loadRevocationCandidate:async()=>current,
   markRevoked:async value=>{calls.push(["markRevoked",value]);current={...current,status:"revoked"};return {status:"revoked"};}
  },
  leaseService:{
   disable:async value=>{calls.push(["disable",value]);},
   assertRevocationPending:async value=>{calls.push(["gate",value]);return {leaseActive};}
  },
  backend:{revokeSecret:async value=>{calls.push(["revoke",value]);if(revokeError)throw Object.assign(Error("destroy failed"),{code:"cleanup-failed"});return {status:revokeStatus};}},
  createOperationId:()=>"0123456789abcdef0123456789abcdef"
 });
 return {reconciler,calls,getCurrent:()=>current};
}

test("reconciles exact pending connection in safe order and marks revoked only after vault confirms",async()=>{
 const f=fixture();
 assert.deepEqual(await f.reconciler.process({accountId:candidate.accountId,connectionId:candidate.connectionId}),{status:"revoked"});
 assert.deepEqual(f.calls.map(x=>x[0]),["disable","gate","revoke","markRevoked"]);
 assert.equal(f.calls[2][1].secretRef,candidate.secretRef);
 assert.equal(f.getCurrent().status,"revoked");
});

test("does not touch Secret Manager while an old token lease remains active",async()=>{
 const f=fixture({leaseActive:true});
 assert.deepEqual(await f.reconciler.process({accountId:candidate.accountId,connectionId:candidate.connectionId}),{status:"waiting_for_lease"});
 assert.deepEqual(f.calls.map(x=>x[0]),["disable","gate"]);
});

test("retains pending state on partial vault cleanup and retries without claiming success",async()=>{
 const f=fixture({revokeError:true});
 assert.deepEqual(await f.reconciler.process({accountId:candidate.accountId,connectionId:candidate.connectionId}),{status:"retry",errorCode:"cleanup-failed"});
 assert.equal(f.calls.some(x=>x[0]==="markRevoked"),false);
 assert.equal(f.getCurrent().status,"cleanup_required");
});

test("does not mark metadata revoked when vault reports pending",async()=>{
 const f=fixture({revokeStatus:"revocation_pending"});
 assert.deepEqual(await f.reconciler.process({accountId:candidate.accountId,connectionId:candidate.connectionId}),{status:"pending"});
 assert.equal(f.calls.some(x=>x[0]==="markRevoked"),false);
});

test("rejects cross-account secret reference before lease or vault operations",async()=>{
 const f=fixture();
 const current={...candidate,secretRef:"google-calendar/other/connection_1/abcdefghijklmnop"};
 f.reconciler.process=undefined;
 const guarded=createGoogleCalendarRevocationReconciler({
  connectionStore:{loadRevocationCandidate:async()=>current,markRevoked:async()=>{throw Error("must not mark");}},
  leaseService:{disable:async()=>{throw Error("must not disable");},assertRevocationPending:async()=>({leaseActive:false})},
  backend:{revokeSecret:async()=>{throw Error("must not revoke");}},
  createOperationId:()=>"0123456789abcdef0123456789abcdef"
 });
 assert.deepEqual(await guarded.process({accountId:candidate.accountId,connectionId:candidate.connectionId}),{status:"invalid_candidate"});
});

test("dispatcher uses bounded account-scoped candidates and processes sequentially",async()=>{
 const calls=[];
 const dispatcher=createGoogleCalendarRevocationDispatcher({
  connectionStore:{listRevocationCandidates:async value=>{calls.push(["list",value]);return [candidate];}},
  reconciler:{process:async value=>{calls.push(["process",value]);return {status:"revoked"};}},
  maxBatchSize:5
 });
 assert.deepEqual(await dispatcher.dispatchAccount({accountId:"account_1",limit:2}),
  {scanned:1,revoked:1,waiting:0,pending:0,results:[{status:"revoked"}]});
 assert.deepEqual(calls.map(x=>x[0]),["list","process"]);
 await assert.rejects(()=>dispatcher.dispatchAccount({accountId:"account_1",limit:6}),{code:"invalid-argument"});
});
