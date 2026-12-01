import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarTokenFirestoreLeaseService } from "../src/membership/google-calendar-token-firestore-lease-service.js";

function fixture() {
  const records = new Map();
  const firestore = {
    doc(path) {
      return {
        path,
        get: async () => {
          const value = records.get(path);
          return {exists:value !== undefined, data:()=>value};
        }
      };
    },
    runTransaction: async callback => {
      const writes=[];
      const tx={
        get:ref=>ref.get(),
        create:(ref,value)=>writes.push([ref.path,value]),
        update:(ref,value)=>writes.push([ref.path,{...(records.get(ref.path)||{}),...value}])
      };
      const result=await callback(tx);
      for(const [path,value] of writes) records.set(path,value);
      return result;
    }
  };
  return {records,service:createGoogleCalendarTokenFirestoreLeaseService({
    firestore,now:()=>10_000,createOwnerId:()=>"calendar_owner_identifier"
  })};
}

test("Calendar leases use their own Firestore collection and fence concurrent owners", async()=>{
  const f=fixture();
  const lease=await f.service.acquire({accountId:"account_1",connectionId:"connection_1"});
  assert.ok(f.records.has("accounts/account_1/googleCalendarTokenLeases/connection_1"));
  assert.equal(f.records.has("accounts/account_1/mailboxTokenLeases/connection_1"),false);
  await assert.rejects(()=>f.service.acquire({accountId:"account_1",connectionId:"connection_1"}),{code:"lease-held"});
  const renewed=await f.service.renew({accountId:"account_1",connectionId:"connection_1",lease});
  assert.equal(renewed.fencingToken,lease.fencingToken);
  assert.equal(await f.service.release({accountId:"account_1",connectionId:"connection_1",lease:renewed}),true);
});

test("Calendar leases reject malformed scope and do not release a successor lease", async()=>{
  const f=fixture();
  await assert.rejects(()=>f.service.acquire({accountId:"../mailbox",connectionId:"connection_1"}),{code:"invalid-argument"});
  const first=await f.service.acquire({accountId:"account_1",connectionId:"connection_1"});
  await f.service.release({accountId:"account_1",connectionId:"connection_1",lease:first});
  const second=await f.service.acquire({accountId:"account_1",connectionId:"connection_1"});
  assert.equal(second.fencingToken,first.fencingToken+1);
  assert.equal(await f.service.release({accountId:"account_1",connectionId:"connection_1",lease:first}),false);
});


test("revocation gate blocks new acquisitions and renewals until cleanup completes", async()=>{
  const f=fixture();
  const lease=await f.service.acquire({accountId:"account_1",connectionId:"connection_1"});
  assert.deepEqual(await f.service.disable({accountId:"account_1",connectionId:"connection_1"}),{status:"revocation_pending"});
  await assert.rejects(()=>f.service.acquire({accountId:"account_1",connectionId:"connection_1"}),{code:"failed-precondition"});
  await assert.rejects(()=>f.service.renew({accountId:"account_1",connectionId:"connection_1",lease}),{code:"lease-lost"});
  const gate=await f.service.assertRevocationPending({accountId:"account_1",connectionId:"connection_1"});
  assert.equal(gate.status,"revocation_pending");
  assert.equal(gate.leaseActive,true);
  assert.equal(await f.service.release({accountId:"account_1",connectionId:"connection_1",lease}),true);
  assert.equal((await f.service.assertRevocationPending({accountId:"account_1",connectionId:"connection_1"})).leaseActive,false);
});
