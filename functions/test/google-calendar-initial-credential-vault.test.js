import test from "node:test";
import assert from "node:assert/strict";
import {createGoogleCalendarInitialCredentialVault} from "../src/membership/google-calendar-initial-credential-vault.js";

const material={accessToken:"synthetic-calendar-access-token",refreshToken:"synthetic-calendar-refresh-token",expiresAt:900000,scopes:["openid","email"]};
const leaseProof={ownerId:"calendar_owner_identifier",fencingToken:2};
test("creates first Calendar credential using journaled backend and returns opaque reference",async()=>{
 let call;
 const vault=createGoogleCalendarInitialCredentialVault({createId:()=>"abcdefghijklmnop",backend:{createSecret:async value=>{call=value;return {version:"1"};}}});
 const result=await vault.create({accountId:"account_1",connectionId:"connection_1",provider:"google_calendar_api",secretMaterial:material,leaseProof,operationId:"0123456789abcdef"});
 assert.equal(result.secretRef,"google-calendar/account_1/connection_1/abcdefghijklmnop");
 assert.equal(result.version,"1");
 assert.equal(call.payload.provider,"google_calendar_api");
 assert.equal(call.payload.refreshToken,material.refreshToken);
 assert.deepEqual(call.leaseProof,leaseProof);
 assert.equal(JSON.stringify(call).includes("secretMaterial"),false);
});
test("rejects wrong provider and malformed lease before backend call",async()=>{
 let writes=0;
 const vault=createGoogleCalendarInitialCredentialVault({backend:{createSecret:async()=>{writes++;return {version:"1"};}}});
 await assert.rejects(()=>vault.create({accountId:"account_1",connectionId:"connection_1",provider:"gmail_api",secretMaterial:material,leaseProof,operationId:"0123456789abcdef"}));
 await assert.rejects(()=>vault.create({accountId:"account_1",connectionId:"connection_1",provider:"google_calendar_api",secretMaterial:material,operationId:"0123456789abcdef"}));
 assert.equal(writes,0);
});
test("masks backend failure without leaking token values",async()=>{
 const vault=createGoogleCalendarInitialCredentialVault({backend:{createSecret:async()=>{throw new Error(material.refreshToken);}}});
 await assert.rejects(()=>vault.create({accountId:"account_1",connectionId:"connection_1",provider:"google_calendar_api",secretMaterial:material,leaseProof,operationId:"0123456789abcdef"}),error=>!error.message.includes(material.refreshToken));
});
