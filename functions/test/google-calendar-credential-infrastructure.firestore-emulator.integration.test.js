import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createGoogleCalendarCredentialInfrastructure} from "../src/membership/google-calendar-credential-infrastructure.js";

const emulatorAvailable=typeof process.env.FIRESTORE_EMULATOR_HOST==="string"&&
 process.env.FIRESTORE_EMULATOR_HOST.length>0;

function fakeSecretManager(){
 const resources=new Set(),versions=new Map(),sequence=new Map();
 return {
  async getSecret({name}){
   if(!resources.has(name)){const error=Error("not found");error.code=5;throw error;}
   return [{name}];
  },
  async createSecret({parent,secretId}){
   const name=parent+"/secrets/"+secretId;
   if(resources.has(name)){const error=Error("already exists");error.code=6;throw error;}
   resources.add(name);return [{name}];
  },
  async addSecretVersion({parent,payload}){
   const version=String((sequence.get(parent)||0)+1);sequence.set(parent,Number(version));
   const name=parent+"/versions/"+version;
   versions.set(name,Buffer.from(payload.data));return [{name}];
  },
  async accessSecretVersion({name}){
   if(!versions.has(name)){const error=Error("missing version");error.code=5;throw error;}
   return [{payload:{data:versions.get(name)}}];
  },
  async destroySecretVersion({name}){versions.delete(name);return [{}];}
 };
}

test("Firestore Emulator verifies Calendar lease fencing, journaled credential pointer and secret isolation",{
 skip:!emulatorAvailable
},async()=>{
 const {initializeApp,deleteApp}=await import("firebase-admin/app");
 const {getFirestore}=await import("firebase-admin/firestore");
 const projectId=process.env.GCLOUD_PROJECT||"demo-google-calendar";
 const app=initializeApp({projectId},"google-calendar-infra-emulator-"+process.pid);
 const db=getFirestore(app);
 const suffix=process.pid+"_"+Date.now();
 const accountId="it_account_"+suffix;
 const connectionId="it_connection_"+suffix;
 const opaqueId="opaque_"+suffix;
 const operationId=randomUUID().replace(/-/g,"");
 const secretManager=fakeSecretManager();
 const infra=createGoogleCalendarCredentialInfrastructure({
  firestore:db,secretManager,projectId,now:()=>Date.now(),
  createLeaseOwnerId:()=>("lease_owner_"+suffix).slice(0,128),
  createCredentialId:()=>opaqueId
 });
 const pointerRef=db.doc("accounts/"+accountId+"/googleCalendarConnections/"+connectionId+
  "/credentialPointers/"+opaqueId);
 const leaseRef=db.doc("accounts/"+accountId+"/googleCalendarTokenLeases/"+connectionId);
 try{
  const resource=await infra.ensureSecretForConnection({accountId,connectionId});
  assert.equal(resource.created,true);
  const lease=await infra.leaseService.acquire({accountId,connectionId});
  const credential=await infra.initialCredentialVault.create({
   accountId,connectionId,provider:"google_calendar_api",
   secretMaterial:{
    accessToken:"synthetic-calendar-access-token",
    refreshToken:"synthetic-calendar-refresh-token",
    expiresAt:Date.now()+60_000,
    scopes:["https://www.googleapis.com/auth/calendar.events","openid","email"]
   },
   leaseProof:lease,operationId
  });
  assert.equal(credential.secretRef,"google-calendar/"+accountId+"/"+connectionId+"/"+opaqueId);
  const pointer=await pointerRef.get();
  assert.equal(pointer.exists,true);
  assert.equal(pointer.data().version,"1");
  assert.equal(pointer.data().provider,"google_calendar_api");
  assert.equal(JSON.stringify(pointer.data()).includes("synthetic-calendar"),false);

  const loaded=await infra.tokenLifecycleVault.loadSecret({secretRef:credential.secretRef});
  assert.equal(loaded.accessToken,"synthetic-calendar-access-token");
  assert.equal(loaded.refreshToken,"synthetic-calendar-refresh-token");
  assert.equal(loaded.version,"1");

  await infra.leaseService.release({accountId,connectionId,lease});
  const next=await infra.leaseService.acquire({accountId,connectionId});
  assert.ok(next.fencingToken>lease.fencingToken);
  await infra.leaseService.release({accountId,connectionId,lease:next});
 }finally{
  const collections=[
   db.collection("accounts/"+accountId+"/googleCalendarVaultOperations"),
   db.collection("accounts/"+accountId+"/googleCalendarVaultOperationRequests"),
   db.collection("accounts/"+accountId+"/googleCalendarVaultOperationReviews")
  ];
  for(const collection of collections){
   const snapshot=await collection.get();
   await Promise.all(snapshot.docs.map(doc=>doc.ref.delete()));
  }
  await Promise.all([pointerRef.delete(),leaseRef.delete()]);
  await deleteApp(app);
 }
});
