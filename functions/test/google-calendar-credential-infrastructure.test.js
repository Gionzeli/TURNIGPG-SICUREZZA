import test from "node:test";
import assert from "node:assert/strict";
import {createGoogleCalendarCredentialInfrastructure} from "../src/membership/google-calendar-credential-infrastructure.js";

function fakeFirestore(){
 const docs=new Map();
 const firestore={
  doc:path=>({
   path,
   get:async()=>({exists:docs.has(path),data:()=>docs.get(path)})
  }),
  runTransaction:async callback=>{
   const writes=[];
   const tx={
    get:async ref=>({exists:docs.has(ref.path),data:()=>docs.get(ref.path)}),
    create:(ref,value)=>writes.push(["create",ref.path,value]),
    update:(ref,value)=>writes.push(["update",ref.path,value]),
    delete:ref=>writes.push(["delete",ref.path])
   };
   const result=await callback(tx);
   for(const [kind,path,value] of writes){
    if(kind==="create"){
     if(docs.has(path)){const error=Error("already exists");error.code=6;throw error;}
     docs.set(path,value);
    }else if(kind==="update"){
     if(!docs.has(path))throw Error("missing document");
     docs.set(path,{...docs.get(path),...value});
    }else docs.delete(path);
   }
   return result;
  }
 };
 return {firestore,docs};
}

function fakeSecretManager(){
 const resources=new Set(),versions=new Map(),sequence=new Map();
 return {
  resources,versions,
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
   versions.set(name,Buffer.from(payload.data));
   return [{name}];
  },
  async accessSecretVersion({name}){
   if(!versions.has(name)){const error=Error("missing version");error.code=5;throw error;}
   return [{payload:{data:versions.get(name)}}];
  },
  async destroySecretVersion({name}){
   if(!versions.has(name)){const error=Error("missing version");error.code=5;throw error;}
   versions.delete(name);return [{}];
  }
 };
}

test("assembled Calendar infrastructure provisions an isolated secret and round-trips the first credential",async()=>{
 const {firestore,docs}=fakeFirestore();
 const secretManager=fakeSecretManager();
 const infra=createGoogleCalendarCredentialInfrastructure({
  firestore,secretManager,projectId:"turnigpg-prod1",now:()=>1000,
  createLeaseOwnerId:()=>"calendar_lease_owner_0001",
  createCredentialId:()=>"abcdefghijklmnop"
 });
 const accountId="account_1",connectionId="connection_identifier_1";
 const provision=await infra.ensureSecretForConnection({accountId,connectionId});
 assert.equal(provision.created,true);
 const lease=await infra.leaseService.acquire({accountId,connectionId});
 const credential=await infra.initialCredentialVault.create({
  accountId,connectionId,provider:"google_calendar_api",
  secretMaterial:{
   accessToken:"synthetic-calendar-access-token",
   refreshToken:"synthetic-calendar-refresh-token",
   expiresAt:900000,
   scopes:["https://www.googleapis.com/auth/calendar.events","openid","email"]
  },
  leaseProof:lease,operationId:"1".repeat(32)
 });
 const loaded=await infra.tokenLifecycleVault.loadSecret({secretRef:credential.secretRef});
 assert.equal(loaded.accessToken,"synthetic-calendar-access-token");
 assert.equal(loaded.refreshToken,"synthetic-calendar-refresh-token");
 assert.equal(loaded.version,"1");
 const pointerPath="accounts/"+accountId+"/googleCalendarConnections/"+connectionId+
  "/credentialPointers/abcdefghijklmnop";
 assert.equal(docs.has(pointerPath),true);
 assert.equal(JSON.stringify(docs.get(pointerPath)).includes("synthetic-calendar"),false);
 assert.equal(secretManager.resources.size,1);
 await infra.leaseService.release({accountId,connectionId,lease});
});

test("infrastructure assembly rejects incomplete clients before exposing adapters",()=>{
 assert.throws(()=>createGoogleCalendarCredentialInfrastructure({
  firestore:{doc(){},runTransaction(){}},secretManager:{},projectId:"turnigpg-prod1"
 }),/clients are incomplete/);
});
