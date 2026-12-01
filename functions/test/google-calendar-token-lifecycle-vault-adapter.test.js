import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarTokenLifecycleVaultAdapter } from "../src/membership/google-calendar-token-lifecycle-vault-adapter.js";

const secretRef="google-calendar/account_1/connection_1/abcdefghijklmnop";
const material={accessToken:"synthetic-calendar-access-token",refreshToken:"synthetic-calendar-refresh-token",expiresAt:1_900_000_000_000,scopes:["openid","email"]};

test("loads only Calendar credentials and returns the Secret Manager version",async()=>{
 const adapter=createGoogleCalendarTokenLifecycleVaultAdapter({backend:{
  readSecret:async()=>({payload:{provider:"google_calendar_api",...material},version:"3"}),
  replaceSecret:async()=>({version:"4"})
 }});
 const value=await adapter.loadSecret({secretRef});
 assert.equal(value.accessToken,material.accessToken);
 assert.equal(value.version,"3");
});

test("writes refreshed Calendar tokens through CAS with a lease proof and operation ID",async()=>{
 let call;
 const adapter=createGoogleCalendarTokenLifecycleVaultAdapter({backend:{
  readSecret:async()=>({payload:{provider:"google_calendar_api",...material},version:"3"}),
  replaceSecret:async value=>{call=value;return {version:"4"};}
 }});
 const result=await adapter.storeSecret({
  secretRef,secretMaterial:material,expectedVersion:"3",
  leaseProof:{ownerId:"calendar_owner_identifier",fencingToken:2},
  operationId:"0123456789abcdef0123456789abcdef"
 });
 assert.deepEqual(result,{version:"4"});
 assert.equal(call.secretRef,secretRef);
 assert.equal(call.payload.provider,"google_calendar_api");
 assert.equal(call.expectedVersion,"3");
 assert.equal(call.leaseProof.fencingToken,2);
});

test("rejects mailbox references and maps CAS conflicts without leaking tokens",async()=>{
 const adapter=createGoogleCalendarTokenLifecycleVaultAdapter({backend:{
  readSecret:async()=>{throw new Error("missing");},
  replaceSecret:async()=>{const error=new Error("conflict");error.code="conflict";throw error;}
 }});
 await assert.rejects(()=>adapter.loadSecret({secretRef:"mailbox/account_1/connection_1/abcdefghijklmnop"}));
 await assert.rejects(()=>adapter.storeSecret({
  secretRef,secretMaterial:material,expectedVersion:"3",
  leaseProof:{ownerId:"calendar_owner_identifier",fencingToken:2}
 }),{code:"conflict"});
});
