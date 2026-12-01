import test from "node:test";
import assert from "node:assert/strict";
import {createGoogleCalendarSecretResourceMappers} from "../src/membership/google-calendar-secret-resource-mappers.js";

function fixture({exists=false,createError=null}={}){
 const calls=[];
 let stored=exists;
 const firestore={doc:path=>({path})};
 const secretManager={
  getSecret:async({name})=>{calls.push(["get",name]);if(!stored){const error=Error("missing");error.code=5;throw error;}return [{name}];},
  createSecret:async value=>{calls.push(["create",value]);if(createError){if(createError.code===6)stored=true;throw createError;}stored=true;return [{name:value.parent+"/secrets/"+value.secretId}];}
 };
 return {mappers:createGoogleCalendarSecretResourceMappers({projectId:"turnigpg-prod1",firestore,secretManager}),calls};
}

test("maps Calendar refs to deterministic account-connection secret resources and isolated pointer docs",()=>{
 const {mappers}=fixture();
 const parts={accountId:"account_1",connectionId:"connection_identifier_1",opaqueId:"abcdefghijklmnop"};
 const name=mappers.secretNameForRef(parts);
 assert.match(name,/^projects\/turnigpg-prod1\/secrets\/google-calendar-[a-f0-9]{40}$/);
 assert.equal(name,mappers.secretNameForRef(parts));
 assert.equal(mappers.pointerRefForRef(parts).path,
  "accounts/account_1/googleCalendarConnections/connection_identifier_1/credentialPointers/abcdefghijklmnop");
 assert.notEqual(name,mappers.secretNameForRef({...parts,connectionId:"another_connection_2"}));
});

test("creates a missing Secret Manager resource with automatic replication and fixed labels",async()=>{
 const {mappers,calls}=fixture();
 const result=await mappers.ensureSecretForConnection({accountId:"account_1",connectionId:"connection_identifier_1"});
 assert.equal(result.created,true);
 assert.match(result.name,/^projects\/turnigpg-prod1\/secrets\/google-calendar-/);
 const create=calls.find(x=>x[0]==="create")[1];
 assert.deepEqual(create.secret.replication,{automatic:{}});
 assert.deepEqual(create.secret.labels,{application:"turnigpg",provider:"google-calendar-api"});
});

test("reuses an existing Secret Manager resource without creating another",async()=>{
 const {mappers,calls}=fixture({exists:true});
 const result=await mappers.ensureSecretForConnection({accountId:"account_1",connectionId:"connection_identifier_1"});
 assert.equal(result.created,false);
 assert.equal(calls.some(x=>x[0]==="create"),false);
});

test("handles a concurrent create race by confirming the existing resource",async()=>{
 const error=Error("already exists");error.code=6;
 const {mappers,calls}=fixture({createError:error});
 // Simulate the concurrent creator making the resource visible before our retry read.
 const result=await mappers.ensureSecretForConnection({accountId:"account_1",connectionId:"connection_identifier_1"});
 assert.equal(result.created,false);
 assert.equal(calls.filter(x=>x[0]==="get").length,2);
});

test("rejects malformed project, account and credential-reference identities",()=>{
 assert.throws(()=>createGoogleCalendarSecretResourceMappers({projectId:"../project",firestore:{doc(){}},secretManager:{getSecret(){},createSecret(){}}}));
 const {mappers}=fixture();
 assert.throws(()=>mappers.secretNameForRef({accountId:"../x",connectionId:"connection_identifier_1",opaqueId:"abcdefghijklmnop"}),{code:"invalid-argument"});
 assert.throws(()=>mappers.pointerRefForRef({accountId:"account_1",connectionId:"connection_identifier_1",opaqueId:"short"}),{code:"invalid-argument"});
});
