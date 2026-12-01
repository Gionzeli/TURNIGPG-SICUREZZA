import test from "node:test";
import assert from "node:assert/strict";
import {createGoogleCalendarConnectionFirestoreStore} from "../src/membership/google-calendar-connection-firestore-store.js";

function fixture(){
 const docs=new Map();
 const firestore={
  doc:path=>({path,get:async()=>({exists:docs.has(path),data:()=>docs.get(path)})}),
  runTransaction:async callback=>{
   const writes=[];
   const tx={
    get:async ref=>({exists:docs.has(ref.path),data:()=>docs.get(ref.path)}),
    create:(ref,value)=>writes.push(["create",ref,value]),
    update:(ref,value)=>writes.push(["update",ref,value])
   };
   const result=await callback(tx);
   for(const [kind,ref,value] of writes){
    if(kind==="create"){if(docs.has(ref.path))throw Error("exists");docs.set(ref.path,value);}
    else docs.set(ref.path,{...docs.get(ref.path),...value});
   }
   return result;
  }
 };
 return {store:createGoogleCalendarConnectionFirestoreStore({firestore,now:()=>1000}),docs};
}
const base={accountId:"account_1",connectionId:"connection_1",ownerUid:"member_1",
 provider:"google_calendar_api",calendarAddress:"guard@example.test",providerUserId:"google-subject",
 calendarId:"primary",clientId:"google-client-id-123",
 scopes:["https://www.googleapis.com/auth/calendar.events","openid","email"]};
const secretRef="google-calendar/account_1/connection_1/abcdefghijklmnop";

test("creates provisioning metadata, attaches only a scoped vault reference and activates",async()=>{
 const f=fixture();
 await f.store.createProvisioning(base);
 await f.store.attachCredentials({...base,secretRef,credentialVersion:"1"});
 assert.equal(JSON.stringify(f.docs).includes("refreshToken"),false);
 assert.equal(JSON.stringify(f.docs).includes("accessToken"),false);
 assert.deepEqual(await f.store.loadActive({accountId:base.accountId,connectionId:base.connectionId}),null);
 await f.store.activate({accountId:base.accountId,connectionId:base.connectionId,ownerUid:base.ownerUid});
 const active=await f.store.loadActive({accountId:base.accountId,connectionId:base.connectionId});
 assert.equal(active.status,"active");
 assert.equal(active.secretRef,secretRef);
 assert.equal(active.calendarAddress,"guard@example.test");
});

test("rejects cross-account secret references, repeated attach and activation without vault pointer",async()=>{
 const f=fixture();
 await f.store.createProvisioning(base);
 await assert.rejects(()=>f.store.attachCredentials({...base,secretRef:"google-calendar/other/connection_1/abcdefghijklmnop",credentialVersion:"1"}),{code:"invalid-argument"});
 await assert.rejects(()=>f.store.activate({accountId:base.accountId,connectionId:base.connectionId,ownerUid:base.ownerUid}),{code:"failed-precondition"});
 await f.store.attachCredentials({...base,secretRef,credentialVersion:"1"});
 await assert.rejects(()=>f.store.attachCredentials({...base,secretRef,credentialVersion:"2"}),{code:"failed-precondition"});
});

test("revocation is owner- and secret-reference-bound and removes active visibility",async()=>{
 const f=fixture();
 await f.store.createProvisioning(base);
 await f.store.attachCredentials({...base,secretRef,credentialVersion:"1"});
 await f.store.activate({accountId:base.accountId,connectionId:base.connectionId,ownerUid:base.ownerUid});
 await assert.rejects(()=>f.store.markRevoking({accountId:base.accountId,connectionId:base.connectionId,ownerUid:"other_member",expectedSecretRef:secretRef}),{code:"failed-precondition"});
 await f.store.markRevoking({accountId:base.accountId,connectionId:base.connectionId,ownerUid:base.ownerUid,expectedSecretRef:secretRef});
 assert.equal(await f.store.loadActive({accountId:base.accountId,connectionId:base.connectionId}),null);
});

test("failed provisioning is never active and cleanup can be marked revoked",async()=>{
 const f=fixture();
 await f.store.createProvisioning(base);
 await f.store.markProvisioningFailed({...base,secretRef,cleanupRequired:true});
 const path="accounts/account_1/googleCalendarConnections/connection_1";
 assert.equal(f.docs.get(path).status,"cleanup_required");
 assert.equal(await f.store.loadActive({accountId:base.accountId,connectionId:base.connectionId}),null);
 await f.store.markProvisioningRevoked({...base,secretRef});
 assert.equal(f.docs.get(path).status,"revoked");
 assert.equal(f.docs.get(path).cleanupRequired,false);
});
test("failed provisioning without a vault reference is terminal and rejects malformed references",async()=>{
 const f=fixture();
 await f.store.createProvisioning(base);
 await assert.rejects(()=>f.store.markProvisioningFailed({...base,secretRef:"not-a-vault-ref",cleanupRequired:false}),{code:"invalid-argument"});
 await f.store.markProvisioningFailed({...base,secretRef:null,cleanupRequired:false});
 const path="accounts/account_1/googleCalendarConnections/connection_1";
 assert.equal(f.docs.get(path).status,"failed");
});
