import test from "node:test";
import assert from "node:assert/strict";
import {createGoogleCalendarOAuthConfigLoader} from "../src/membership/google-calendar-oauth-config-loader.js";

const secretName="projects/demo-project/secrets/calendar-oauth-client/versions/7";
const secret="synthetic-google-oauth-client-secret";

function fixture({encoded=Buffer.from(secret),throwRead=false}={}){
 const calls=[];
 const loader=createGoogleCalendarOAuthConfigLoader({
  secretManager:{accessSecretVersion:async value=>{
   calls.push(value);
   if(throwRead)throw new Error("synthetic provider failure");
   return [{name:secretName,payload:{data:encoded}}];
  }},
  clientId:"synthetic-client-id.apps.googleusercontent.com",
  redirectUri:"https://example.test/oauth/google/calendar/callback",
  clientSecretVersionName:secretName
 });
 return {loader,calls};
}

test("loads only the pinned Secret Manager version for the Calendar provider",async()=>{
 const {loader,calls}=fixture();
 const config=await loader.loadProviderOAuthConfig({provider:"google_calendar_api"});
 assert.deepEqual(calls,[{name:secretName}]);
 assert.equal(config.clientId,"synthetic-client-id.apps.googleusercontent.com");
 assert.equal(config.clientSecret,secret);
 assert.equal(config.redirectUri,"https://example.test/oauth/google/calendar/callback");
 assert.equal(Object.isFrozen(config),true);
});

test("rejects any other OAuth provider without reading a secret",async()=>{
 const {loader,calls}=fixture();
 await assert.rejects(loader.loadProviderOAuthConfig({provider:"gmail_api"}),{code:"invalid-argument"});
 assert.deepEqual(calls,[]);
});

test("fails closed and does not expose provider errors or secret contents",async()=>{
 const {loader}=fixture({throwRead:true});
 await assert.rejects(loader.loadProviderOAuthConfig({provider:"google_calendar_api"}),error=>{
  assert.equal(error.code,"unavailable");
  assert.equal(error.message.includes("synthetic provider failure"),false);
  assert.equal(error.message.includes(secret),false);
  return true;
 });
});

test("rejects malformed or undersized secret payloads",async()=>{
 const {loader}=fixture({encoded:Buffer.from("short")});
 await assert.rejects(loader.loadProviderOAuthConfig({provider:"google_calendar_api"}),
  {code:"failed-precondition"});
});

test("requires an exact numeric secret version and fixed HTTPS redirect at construction",()=>{
 const secretManager={accessSecretVersion:async()=>[]};
 const base={secretManager,clientId:"synthetic-client-id",redirectUri:"https://example.test/callback",clientSecretVersionName:secretName};
 assert.throws(()=>createGoogleCalendarOAuthConfigLoader({...base,clientSecretVersionName:secretName.replace("/7","/latest")}));
 assert.throws(()=>createGoogleCalendarOAuthConfigLoader({...base,redirectUri:"http://example.test/callback"}));
 assert.throws(()=>createGoogleCalendarOAuthConfigLoader({...base,redirectUri:"https://example.test/callback?next=evil"}));
});


test("rejects a Secret Manager response for a different version",async()=>{
 const loader=createGoogleCalendarOAuthConfigLoader({
  secretManager:{accessSecretVersion:async()=>[{name:secretName.replace("/7","/8"),payload:{data:Buffer.from(secret)}}]},
  clientId:"synthetic-client-id.apps.googleusercontent.com",
  redirectUri:"https://example.test/oauth/google/calendar/callback",
  clientSecretVersionName:secretName
 });
 await assert.rejects(loader.loadProviderOAuthConfig({provider:"google_calendar_api"}),
  {code:"failed-precondition"});
});
