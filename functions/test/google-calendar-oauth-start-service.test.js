import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarOAuthStartService } from "../src/membership/google-calendar-oauth-start-service.js";

function fixture(overrides={}) {
  const calls={};
  const service=createGoogleCalendarOAuthStartService({
    transactionService:{begin:async value=>{calls.transaction=value;return {
      state:"s".repeat(43),codeChallenge:"c".repeat(43),expiresAt:600000
    };}},
    authorizationUrlBuilder:{build:value=>{
      calls.builder=value;
      const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");
      for(const [key,item] of Object.entries({
        client_id:value.clientId,redirect_uri:value.redirectUri,
        response_type:"code",scope:"https://www.googleapis.com/auth/calendar.events openid email",
        state:value.state,code_challenge:value.codeChallenge,code_challenge_method:"S256",
        access_type:"offline",prompt:"consent"
      }))url.searchParams.set(key,item);
      return url.href;
    }},
    loadProviderOAuthConfig:async value=>{calls.config=value;return {
      clientId:"google-client-id-123",
      redirectUri:"https://app.example.test/oauth/google-calendar/callback",
      clientSecret:"never-return-this"
    };},
    ...overrides
  });
  return {service,calls};
}

test("starts a fixed-provider Calendar OAuth flow with server configuration",async()=>{
  const {service,calls}=fixture();
  const result=await service.begin({accountId:"account_1",actorUid:"member_1"});
  assert.equal(result.provider,"google_calendar_api");
  assert.equal(new URL(result.authorizationUrl).origin,"https://accounts.google.com");
  assert.equal(new URL(result.authorizationUrl).searchParams.get("scope"),
    "https://www.googleapis.com/auth/calendar.events openid email");
  assert.equal(new URL(result.authorizationUrl).searchParams.get("access_type"),"offline");
  assert.equal(calls.transaction.provider,"google_calendar_api");
  assert.equal(calls.builder.clientId,"google-client-id-123");
  assert.equal(calls.builder.redirectUri,"https://app.example.test/oauth/google-calendar/callback");
  assert.equal(JSON.stringify(result).includes("never-return-this"),false);
});

test("rejects malformed actor context and missing server configuration",async()=>{
  const {service}=fixture();
  await assert.rejects(()=>service.begin({accountId:"../x",actorUid:"member_1"}),{code:"invalid-argument"});
  const missing=fixture({loadProviderOAuthConfig:async()=>({clientId:"id"})}).service;
  await assert.rejects(()=>missing.begin({accountId:"account_1",actorUid:"member_1"}),{code:"failed-precondition"});
});

test("rejects an authorization URL outside the fixed Google endpoint",async()=>{
  const {service}=fixture({
    authorizationUrlBuilder:{build:()=> "https://attacker.example/oauth"}
  });
  await assert.rejects(()=>service.begin({accountId:"account_1",actorUid:"member_1"}),{code:"failed-precondition"});
});
