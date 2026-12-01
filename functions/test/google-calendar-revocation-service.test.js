import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarRevocationService } from "../src/membership/google-calendar-revocation-service.js";

function fixture({leaseActive=false, authorized=true}={}) {
  const calls=[];
  let active=leaseActive;
  const service=createGoogleCalendarRevocationService({
    leaseService:{
      disable:async scope=>{calls.push(["disable",scope]);},
      assertRevocationPending:async scope=>{calls.push(["gate",scope]);return {status:"revocation_pending",leaseActive:active};}
    },
    backend:{revokeSecret:async value=>{calls.push(["destroy",value]);return {status:"revoked"};}},
    authorizeConnection:async value=>{calls.push(["authorize",value]);return authorized;},
    markConnectionRevoking:async value=>{calls.push(["metadata",value]);},
    createOperationId:()=>"0123456789abcdef0123456789abcdef"
  });
  return {service,calls};
}
const input={accountId:"account_1",connectionId:"connection_1",actorId:"actor_1",
 secretRef:"google-calendar/account_1/connection_1/abcdefghijklmnop"};

test("revocation authorizes owner, closes refresh gate, marks metadata, then destroys",async()=>{
 const f=fixture();
 assert.deepEqual(await f.service.revoke(input),{status:"revoked"});
 assert.deepEqual(f.calls.map(x=>x[0]),["authorize","disable","metadata","gate","destroy"]);
 assert.equal(f.calls[4][1].operationId,"0123456789abcdef0123456789abcdef");
});

test("keeps credential while an existing lease is still active",async()=>{
 const f=fixture({leaseActive:true});
 assert.deepEqual(await f.service.revoke(input),{status:"revocation_pending",reason:"active_lease"});
 assert.deepEqual(f.calls.map(x=>x[0]),["authorize","disable","metadata","gate"]);
});

test("rejects unauthorized actors before changing lease or metadata",async()=>{
 const f=fixture({authorized:false});
 await assert.rejects(()=>f.service.revoke(input),{code:"permission-denied"});
 assert.deepEqual(f.calls.map(x=>x[0]),["authorize"]);
});

test("rejects cross-connection credential references",async()=>{
 const f=fixture();
 await assert.rejects(()=>f.service.revoke({...input,secretRef:"google-calendar/account_2/connection_1/abcdefghijklmnop"}));
 assert.equal(f.calls.length,0);
});
