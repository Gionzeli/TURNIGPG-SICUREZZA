import test from "node:test";
import assert from "node:assert/strict";
import { createMailboxOAuthGrantService } from "../src/membership/mailbox-oauth-grant-service.js";

const response = data => ({
  ok: true, text: async () => JSON.stringify(data)
});

test("OAuth grant binds PKCE exchange and provider identity to canonical member email", async () => {
  const calls = [];
  const service = createMailboxOAuthGrantService({
    transactionService: { consume: async input => {
      calls.push(["consume", input]);
      return { codeVerifier: "v".repeat(43) };
    } },
    tokenExchange: { exchange: async input => {
      calls.push(["exchange", input]);
      return { accessToken: "synthetic_access_token_123456", refreshToken: "synthetic_refresh_token_123456",
        expiresInSeconds: 3600, scope: "openid email https://www.googleapis.com/auth/gmail.readonly" };
    } },
    loadProviderOAuthConfig: async () => ({
      clientId: "synthetic-client-id", clientSecret: "synthetic-client-secret",
      redirectUri: "https://example.test/mailbox/callback"
    }),
    loadVerifiedMemberEmail: async () => "Collaborator@Example.test",
    fetchImpl: async (url, options) => {
      calls.push(["identity", String(url), options]);
      return response({ sub: "google-user-1", email: "collaborator@example.test", email_verified: true });
    },
    now: () => 1_800_000_000_000
  });
  const result = await service.exchangeAuthorization({
    accountId: "account-1", actorUid: "uid-1", provider: "gmail_api",
    authorizationPayload: { state: "s".repeat(43), code: "synthetic-auth-code" }
  });
  assert.equal(result.mailboxVerified, true);
  assert.equal(result.mailboxAddress, "collaborator@example.test");
  assert.equal(result.secretMaterial.accessToken, "synthetic_access_token_123456");
  assert.equal(result.secretMaterial.refreshToken, "synthetic_refresh_token_123456");
  assert.equal(result.secretMaterial.expiresAt, 1_800_003_600_000);
  assert.deepEqual(calls.map(call => call[0]), ["consume", "exchange", "identity"]);
  assert.equal(calls[1][1].codeVerifier, "v".repeat(43));
  assert.equal(calls[2][2].redirect, "error");
});

test("OAuth grant rejects a provider identity that differs from canonical member email", async () => {
  const service = createMailboxOAuthGrantService({
    transactionService: { consume: async () => ({ codeVerifier: "v".repeat(43) }) },
    tokenExchange: { exchange: async () => ({
      accessToken: "synthetic_access_token_123456", expiresInSeconds: 3600, scope: "email"
    }) },
    loadProviderOAuthConfig: async () => ({
      clientId: "synthetic-client-id", clientSecret: "synthetic-client-secret",
      redirectUri: "https://example.test/mailbox/callback"
    }),
    loadVerifiedMemberEmail: async () => "collaborator@example.test",
    fetchImpl: async () => response({
      sub: "google-user-1", email: "other@example.test", email_verified: true
    })
  });
  await assert.rejects(service.exchangeAuthorization({
    accountId: "account-1", actorUid: "uid-1", provider: "gmail_api",
    authorizationPayload: { state: "s".repeat(43), code: "synthetic-auth-code" }
  }));
});

test("OAuth grant rejects extra browser-supplied payload fields", async () => {
  let consumed = false;
  const service = createMailboxOAuthGrantService({
    transactionService: { consume: async () => { consumed = true; return {}; } },
    tokenExchange: { exchange: async () => ({}) },
    loadProviderOAuthConfig: async () => ({}),
    loadVerifiedMemberEmail: async () => "collaborator@example.test",
    fetchImpl: async () => response({})
  });
  await assert.rejects(service.exchangeAuthorization({
    accountId: "account-1", actorUid: "uid-1", provider: "gmail_api",
    authorizationPayload: { state: "s".repeat(43), code: "auth-code", email: "attacker@example.test" }
  }), { code: "invalid-argument" });
  assert.equal(consumed, false);
});
