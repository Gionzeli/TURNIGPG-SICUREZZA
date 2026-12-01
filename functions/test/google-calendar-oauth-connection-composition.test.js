import test from "node:test";
import assert from "node:assert/strict";
import {createGoogleCalendarOAuthConnectionComposition} from "../src/membership/google-calendar-oauth-connection-composition.js";

const grant={
 provider:"google_calendar_api",calendarVerified:true,
 calendarAddress:"guard@example.test",providerUserId:"google-subject",calendarId:"primary",
 secretMaterial:{
  accessToken:"synthetic-calendar-access-token",
  refreshToken:"synthetic-calendar-refresh-token",
  expiresAt:900000,
  scopes:["https://www.googleapis.com/auth/calendar.events","openid","email"]
 }
};
const principal={accountId:"account_1",uid:"member_1",status:"active"};
const secretRef="google-calendar/account_1/connection_identifier_1/abcdefghijklmnop";

function fixture({failAttach=false,failRevoke=false,pendingRevoke=false,failActivateAfterCommit=false,failLoadActive=false}={}){
 const calls=[];
 let activeRecord=null;
 const lease={ownerId:"calendar_lease_owner",fencingToken:3,expiresAt:60000};
 const connectionStore={
  createProvisioning:async value=>{calls.push(["provision",value]);return {status:"provisioning"};},
  attachCredentials:async value=>{calls.push(["attach",value]);if(failAttach)throw Error("attach failure");},
  activate:async value=>{calls.push(["activate",value]);activeRecord={status:"active",ownerUid:value.ownerUid,secretRef};if(failActivateAfterCommit)throw Error("activation response lost");return {status:"active",connectionId:value.connectionId};},
  loadActive:async()=>{if(failLoadActive)throw Error("Firestore read unavailable");return activeRecord;},
  markProvisioningFailed:async value=>{calls.push(["failed",value]);},
  markProvisioningRevoked:async value=>{calls.push(["revoked",value]);}
 };
 const leaseService={
  acquire:async value=>{calls.push(["acquire",value]);return lease;},
  release:async value=>{calls.push(["release",value]);return true;},
  disable:async value=>{calls.push(["disable",value]);},
  assertRevocationPending:async value=>{calls.push(["gate",value]);return {leaseActive:false};}
 };
 const backend={revokeSecret:async value=>{calls.push(["revoke",value]);if(failRevoke)throw Error("cleanup failure");return {status:pendingRevoke?"revocation_pending":"revoked"};}};
 const composition=createGoogleCalendarOAuthConnectionComposition({
  verifyToken:async()=>({uid:"member_1",email_verified:true}),
  authorizeActor:async()=>principal,
  transactionStore:{saveTransaction:async()=>true,consumeTransaction:async()=>null},
  connectionStore,leaseService,initialCredentialVault:{create:async value=>{
   calls.push(["vault",value]);return {secretRef,version:"1"};
  }},
  backend,ensureSecretForConnection:async value=>{calls.push(["ensure-secret",value]);return {created:true};},
  tokenExchange:{exchange:async()=>({})},
  loadProviderOAuthConfig:async()=>({clientId:"google-client-id-123",clientSecret:"not-used-here",redirectUri:"https://example.test/oauth/callback"}),
  loadVerifiedMemberEmail:async()=>"guard@example.test",fetchImpl:async()=>({}),
  createConnectionId:()=>"connection_identifier_1",
  createOperationId:(()=>{let n=0;return()=>++n===1?"a".repeat(32):"b".repeat(32);})(),
  now:()=>1000
 });
 return {composition,calls};
}

test("verified grant is persisted in order and only opaque metadata is returned",async()=>{
 const {composition,calls}=fixture();
 const result=await composition.persistVerifiedGrant({accountId:"account_1",actorUid:"member_1",principal,grant});
 assert.deepEqual(result,{connectionId:"connection_identifier_1",status:"active"});
 assert.deepEqual(calls.map(x=>x[0]),["provision","ensure-secret","acquire","vault","attach","activate","release"]);
 const metadata=JSON.stringify(calls.find(x=>x[0]==="provision")[1]);
 assert.equal(metadata.includes("synthetic-calendar-access-token"),false);
 assert.equal(metadata.includes("synthetic-calendar-refresh-token"),false);
 assert.equal(JSON.stringify(result).includes("synthetic-calendar"),false);
});

test("partial attachment failure closes lease gate and revokes the exact vault reference",async()=>{
 const {composition,calls}=fixture({failAttach:true});
 await assert.rejects(()=>composition.persistVerifiedGrant({accountId:"account_1",actorUid:"member_1",principal,grant}),/attach failure/);
 assert.deepEqual(calls.map(x=>x[0]),["provision","ensure-secret","acquire","vault","attach","disable","release","failed","gate","revoke","revoked"]);
 assert.equal(calls.find(x=>x[0]==="revoke")[1].secretRef,secretRef);
 assert.equal(calls.some(x=>x[0]==="activate"),false);
});

test("failed credential cleanup remains marked for reconciliation and never activates",async()=>{
 const {composition,calls}=fixture({failAttach:true,failRevoke:true});
 await assert.rejects(()=>composition.persistVerifiedGrant({accountId:"account_1",actorUid:"member_1",principal,grant}),/attach failure/);
 const failed=calls.find(x=>x[0]==="failed")[1];
 assert.equal(failed.cleanupRequired,true);
 assert.equal(failed.secretRef,secretRef);
 assert.equal(calls.some(x=>x[0]==="revoked"),false);
 assert.equal(calls.some(x=>x[0]==="activate"),false);
});

test("rejects unverified or incomplete scopes before creating connection metadata",async()=>{
 const {composition,calls}=fixture();
 await assert.rejects(()=>composition.persistVerifiedGrant({
  accountId:"account_1",actorUid:"member_1",principal,
  grant:{...grant,calendarVerified:false}
 }),{code:"permission-denied"});
 assert.equal(calls.length,0);
});

test("ambiguous activation response is reconciled from the exact active owner and vault reference",async()=>{
 const {composition,calls}=fixture({failActivateAfterCommit:true});
 const result=await composition.persistVerifiedGrant({accountId:"account_1",actorUid:"member_1",principal,grant});
 assert.deepEqual(result,{connectionId:"connection_identifier_1",status:"active"});
 assert.equal(calls.some(x=>x[0]==="disable"),false);
 assert.equal(calls.some(x=>x[0]==="revoke"),false);
 assert.equal(calls.at(-1)[0],"release");
});

test("does not mark metadata revoked when vault cleanup is still pending",async()=>{
 const {composition,calls}=fixture({failAttach:true,pendingRevoke:true});
 await assert.rejects(()=>composition.persistVerifiedGrant({accountId:"account_1",actorUid:"member_1",principal,grant}),/attach failure/);
 assert.equal(calls.some(x=>x[0]==="revoked"),false);
 assert.equal(calls.find(x=>x[0]==="failed")[1].cleanupRequired,true);
});

test("does not revoke credentials when activation outcome cannot be read",async()=>{
 const {composition,calls}=fixture({failActivateAfterCommit:true,failLoadActive:true});
 await assert.rejects(()=>composition.persistVerifiedGrant({accountId:"account_1",actorUid:"member_1",principal,grant}),/activation response lost/);
 assert.equal(calls.some(x=>x[0]==="disable"),false);
 assert.equal(calls.some(x=>x[0]==="revoke"),false);
 assert.equal(calls.some(x=>x[0]==="failed"),false);
});
