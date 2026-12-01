import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarCanonicalActorAuthorizer } from "../src/membership/google-calendar-canonical-actor-authorizer.js";

const now = Date.UTC(2026, 11, 1);
const account = {accountId:"acct1",status:"active",schemaVersion:1,version:1};
const membership = {
  uid:"userA",accountId:"acct1",status:"active",validFrom:new Date(now-1000),
  validUntil:null,role:"member",scopeType:"department",scopeIds:["dept1"]
};
function fixture({accountValue=account,membershipValue=membership,accountExists=true,
  membershipExists=true,clock=now}={}) {
  const reads=[];
  const docs={
    "accounts/acct1":{exists:accountExists,id:"acct1",data:()=>accountValue},
    "accounts/acct1/members/userA":{exists:membershipExists,id:"userA",data:()=>membershipValue}
  };
  const authorizer=createGoogleCalendarCanonicalActorAuthorizer({
    firestore:{doc:path=>({get:async()=>{reads.push(path);return docs[path]??{exists:false};}})},
    now:()=>clock
  });
  return {authorizer,reads};
}

test("resolves only active canonical account membership and marks the trusted principal active",async()=>{
  const {authorizer,reads}=fixture();
  const result=await authorizer.authorizeActor({accountId:"acct1",actorUid:"userA"});
  assert.equal(result.uid,"userA");
  assert.equal(result.accountId,"acct1");
  assert.equal(result.status,"active");
  assert.ok(result.permissions.includes("dsm:employee:shift:read:self"));
  assert.deepEqual(reads,["accounts/acct1","accounts/acct1/members/userA"]);
  assert.equal(Object.isFrozen(result),true);
});

test("fails closed for missing, inactive or malformed canonical account",async()=>{
  for(const options of [
    {accountExists:false},
    {accountValue:{...account,status:"suspended"}},
    {accountValue:{...account,version:0}},
    {membershipExists:false},
    {membershipValue:{...membership,status:"revoked"}},
    {membershipValue:{...membership,uid:"otherUser"}}
  ]) {
    const {authorizer}=fixture(options);
    assert.equal(await authorizer.authorizeActor({accountId:"acct1",actorUid:"userA"}),null);
  }
});

test("rejects malformed selectors and invalid server clock before reading Firestore",async()=>{
  const {authorizer,reads}=fixture({clock:NaN});
  await assert.rejects(()=>authorizer.authorizeActor({accountId:"../acct",actorUid:"userA"}),
    error=>error.code==="invalid-argument");
  await assert.rejects(()=>authorizer.authorizeActor({accountId:"acct1",actorUid:"userA"}),
    error=>error.code==="unavailable");
  assert.deepEqual(reads,[]);
});
