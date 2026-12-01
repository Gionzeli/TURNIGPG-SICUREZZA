import test from "node:test";
import assert from "node:assert/strict";
import {createGoogleCalendarOAuthRuntime} from "../src/membership/google-calendar-oauth-runtime.js";

function fixture(){
 const calls=[];
 const firestore={
  doc:path=>({path,get:async()=>({exists:false,data:()=>undefined})}),
  runTransaction:async()=>{throw Error("transaction should not run during composition");}
 };
 const secretManager={
  getSecret:async()=>{calls.push("getSecret");throw Error("not found");},
  createSecret:async()=>{calls.push("createSecret");throw Error("must not provision during composition");},
  accessSecretVersion:async()=>{throw Error("unused");},
  addSecretVersion:async()=>{throw Error("unused");},
  destroySecretVersion:async()=>{throw Error("unused");}
 };
 const runtime=createGoogleCalendarOAuthRuntime({
  firestore,secretManager,projectId:"demo-google-calendar",
  verifyToken:async()=>({uid:"member_1",email_verified:true}),
  oauthClientId:"synthetic-client-id.apps.googleusercontent.com",
  oauthRedirectUri:"https://example.test/oauth/google/callback",
  oauthClientSecretVersionName:"projects/demo-google-calendar/secrets/calendar-oauth-client/versions/3",
  loadVerifiedMemberEmail:async()=>"member@example.test",
  fetchImpl:async()=>{throw Error("network must not be used during composition");},
  createLeaseOwnerId:()=>"calendar_lease_owner_0001",
  createCredentialId:()=>"abcdefghijklmnop",
  createConnectionId:()=>"connection_identifier_1",
  createOperationId:()=>"1".repeat(32)
 });
 return {runtime,calls};
}

test("runtime composes authenticated Calendar OAuth handlers and isolated infrastructure without cloud side effects",()=>{
 const {runtime,calls}=fixture();
 assert.equal(typeof runtime.handlers.start,"function");
 assert.equal(typeof runtime.handlers.complete,"function");
 assert.equal(typeof runtime.infrastructure.ensureSecretForConnection,"function");
 assert.equal(typeof runtime.infrastructure.leaseService.acquire,"function");
 assert.equal(typeof runtime.infrastructure.initialCredentialVault.create,"function");
 assert.equal(typeof runtime.connectionStore.createProvisioning,"function");
 assert.equal(typeof runtime.transactionStore.consumeTransaction,"function");
 assert.deepEqual(calls,[]);
});

test("runtime refuses missing server-owned identity or OAuth configuration dependencies",()=>{
 const base={
  firestore:{doc(){},runTransaction(){}},
  secretManager:{getSecret(){},createSecret(){},accessSecretVersion(){},addSecretVersion(){},destroySecretVersion(){}},
  projectId:"demo-google-calendar",
  oauthClientId:"synthetic-client-id.apps.googleusercontent.com",
  oauthRedirectUri:"https://example.test/oauth/google/callback",
  oauthClientSecretVersionName:"projects/demo-google-calendar/secrets/calendar-oauth-client/versions/3",
  loadVerifiedMemberEmail:async()=>"member@example.test",
  fetchImpl:async()=>{}
 };
 assert.throws(()=>createGoogleCalendarOAuthRuntime({...base}),/identity and configuration dependencies/);
});


test("runtime authorizes Calendar OAuth only through canonical Firestore membership",async()=>{
 const {runtime}=fixture();
 await assert.rejects(()=>runtime.handlers.start({
  rawRequest:{headers:{authorization:"Bearer verified-test-token"}},
  data:{accountId:"acct1"}
 }),error=>error.code==="permission-denied");
});


test("runtime rejects an unpinned or non-HTTPS deployment OAuth configuration",()=>{
 const base={
  firestore:{doc(){},runTransaction(){}},
  secretManager:{getSecret(){},createSecret(){},accessSecretVersion(){},addSecretVersion(){},destroySecretVersion(){}},
  projectId:"demo-google-calendar",
  verifyToken:async()=>({uid:"member_1",email_verified:true}),
  oauthClientId:"synthetic-client-id.apps.googleusercontent.com",
  oauthRedirectUri:"http://example.test/oauth/google/callback",
  oauthClientSecretVersionName:"projects/demo-google-calendar/secrets/calendar-oauth-client/versions/3",
  loadVerifiedMemberEmail:async()=>"member@example.test",
  fetchImpl:async()=>{}
 };
 assert.throws(()=>createGoogleCalendarOAuthRuntime(base),/Pinned Google Calendar OAuth configuration dependencies/);
});
