import test from "node:test";
import assert from "node:assert/strict";
import {createGoogleCalendarSecretManagerClient} from "../src/membership/google-calendar-secret-manager-client.js";

test("exposes only the required Secret Manager methods and preserves SDK receiver",async()=>{
 const calls=[];
 const client={};
 for(const name of ["getSecret","createSecret","accessSecretVersion","addSecretVersion","destroySecretVersion"]) {
  client[name]=async function(args){assert.equal(this,client);calls.push([name,args]);return [[name]];};
 }
 client.deleteSecret=()=>{throw new Error("must not be exposed");};
 const adapter=createGoogleCalendarSecretManagerClient({client});
 assert.deepEqual(Object.keys(adapter).sort(),["accessSecretVersion","addSecretVersion","createSecret","destroySecretVersion","getSecret"].sort());
 const args={name:"projects/demo/secrets/x"};
 for(const name of Object.keys(adapter)) assert.deepEqual(await adapter[name](args),[[name]]);
 assert.equal(calls.length,5);
 assert.equal("deleteSecret" in adapter,false);
});

test("rejects incomplete SDK clients",()=>{
 assert.throws(()=>createGoogleCalendarSecretManagerClient({client:{accessSecretVersion(){}}}),/incomplete/);
});
