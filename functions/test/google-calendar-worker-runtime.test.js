import test from "node:test";
import assert from "node:assert/strict";
import {createGoogleCalendarWorkerRuntime} from "../src/membership/google-calendar-worker-runtime.js";

function fixture(){
 const calls=[];
 const firestore={
  doc:path=>({path,get:async()=>({exists:false,data:()=>undefined})}),
  runTransaction:async()=>{throw Error("transaction should not run during worker composition");}
 };
 const credentialInfrastructure={
  backend:{revokeSecret:async()=>{throw Error("unused");}},
  tokenLifecycleVault:{
   loadSecret:async()=>{throw Error("unused");},
   storeSecret:async()=>{throw Error("unused");}
  },
  leaseService:{
   acquire:async()=>{throw Error("unused");},
   renew:async()=>{throw Error("unused");},
   release:async()=>{throw Error("unused");},
   disable:async()=>{throw Error("unused");},
   assertRevocationPending:async()=>{throw Error("unused");}
  },
  operationJournal:{
   getOrCreateForTokenVersion:async()=>{throw Error("unused");},
   begin:async()=>{throw Error("unused");},
   claimProviderRefresh:async()=>{throw Error("unused");},
   recordReview:async()=>{throw Error("unused");}
  }
 };
 const runtime=createGoogleCalendarWorkerRuntime({
  firestore,credentialInfrastructure,
  loadOAuthClientSecret:async()=>{calls.push("load-client-secret");return "synthetic-server-oauth-client-secret";},
  fetchImpl:async()=>{calls.push("network");throw Error("network must not be used during composition");},
  now:()=>1000,maxBatchSize:10
 });
 return {runtime,calls};
}

test("worker runtime composes the Calendar outbox, refresh coordinator and API without side effects",()=>{
 const {runtime,calls}=fixture();
 assert.equal(typeof runtime.worker.process,"function");
 assert.equal(typeof runtime.dispatcher.dispatchAccount,"function");
 assert.equal(typeof runtime.outbox.claim,"function");
 assert.equal(typeof runtime.tokenLifecycle.ensureFresh,"function");
 assert.equal(typeof runtime.calendarApi.upsertEvent,"function");
 assert.equal(typeof runtime.adapters.loadActiveConnection,"function");
 assert.equal(typeof runtime.revocationReconciler.process,"function");
 assert.equal(typeof runtime.revocationDispatcher.dispatchAccount,"function");
 assert.deepEqual(calls,[]);
});

test("worker runtime rejects missing secret resolver or credential infrastructure",()=>{
 assert.throws(()=>createGoogleCalendarWorkerRuntime({
  firestore:{doc(){},runTransaction(){}},
  credentialInfrastructure:{},
  loadOAuthClientSecret:async()=>"secret",fetchImpl:async()=>({})
 }),/dependencies are incomplete/);
});
