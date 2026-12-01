import test from "node:test";
import assert from "node:assert/strict";
import { createMailboxOAuthAuthorizationUrlBuilder } from "../src/membership/mailbox-oauth-authorization-url-builder.js";
import { createMailboxOAuthTransactionService } from "../src/membership/mailbox-oauth-transaction-service.js";
import { createMailboxOAuthTokenExchange } from "../src/membership/mailbox-oauth-token-exchange.js";
import { createMailboxOAuthRefreshService } from "../src/membership/mailbox-oauth-refresh-service.js";
import { verifyMailboxOwnerIdentity } from "../src/membership/mailbox-owner-identity-verifier.js";

const builder = createMailboxOAuthAuthorizationUrlBuilder();
const common = {
  clientId: "synthetic-client-id.apps.example.invalid",
  redirectUri: "https://app.example.invalid/calendar/oauth/callback",
  state: "a".repeat(43),
  codeChallenge: "b".repeat(43)
};

test("Calendar authorization requests only calendar.events plus OpenID identity scopes", () => {
  const url = new URL(builder.build({ ...common, provider: "google_calendar_api" }));
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.pathname, "/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), common.codeChallenge);
  assert.equal(url.searchParams.get("redirect_uri"), common.redirectUri);
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("prompt"), "consent");
  const scopes = url.searchParams.get("scope").split(" ");
  assert.deepEqual(scopes, [
    "https://www.googleapis.com/auth/calendar.events", "openid", "email"
  ]);
  assert.ok(!scopes.some(scope => scope.includes("gmail")));
});

test("Calendar provider participates in one-time actor-bound PKCE transactions", async () => {
  let stored;
  const service = createMailboxOAuthTransactionService({
    saveTransaction: async ({ transaction }) => { stored = transaction; },
    consumeTransaction: async () => { const value = stored; stored = null; return value; },
    now: () => 1_800_000_000_000
  });
  const started = await service.begin({
    accountId: "account_1", actorUid: "user_1", provider: "google_calendar_api"
  });
  assert.equal(started.codeChallengeMethod, "S256");
  const consumed = await service.consume({
    state: started.state, accountId: "account_1", actorUid: "user_1", provider: "google_calendar_api"
  });
  assert.equal(consumed.provider, "google_calendar_api");
  await assert.rejects(() => service.consume({
    state: started.state, accountId: "account_1", actorUid: "user_1", provider: "google_calendar_api"
  }), error => error.code === "permission-denied");
});

test("Calendar authorization-code exchange uses Google's fixed token endpoint", async () => {
  let request;
  const exchange = createMailboxOAuthTokenExchange({
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        headers: { get: () => "application/json" },
        text: async () => JSON.stringify({
          access_token: "x".repeat(32), refresh_token: "r".repeat(32),
          expires_in: 3600, token_type: "Bearer",
          scope: "https://www.googleapis.com/auth/calendar.events openid email"
        })
      };
    }
  });
  const result = await exchange.exchange({
    provider: "google_calendar_api", code: "authorization-code",
    codeVerifier: "v".repeat(43), clientId: common.clientId,
    clientSecret: "synthetic-secret", redirectUri: common.redirectUri
  });
  assert.equal(request.url, "https://oauth2.googleapis.com/token");
  assert.equal(request.options.method, "POST");
  assert.equal(result.refreshToken, "r".repeat(32));
});

test("Calendar refresh uses Google's fixed token endpoint", async () => {
  let request;
  const refresh = createMailboxOAuthRefreshService({
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        headers: { get: () => "application/json" },
        text: async () => JSON.stringify({
          access_token: "x".repeat(32), expires_in: 3600, token_type: "Bearer",
          scope: "https://www.googleapis.com/auth/calendar.events"
        })
      };
    }
  });
  const result = await refresh.refresh({
    provider: "google_calendar_api", refreshToken: "r".repeat(32),
    clientId: common.clientId, clientSecret: "synthetic-secret"
  });
  assert.equal(request.url, "https://oauth2.googleapis.com/token");
  assert.equal(result.accessToken, "x".repeat(32));
});

test("Calendar identity is verified against Google's fixed OpenID userinfo endpoint", async () => {
  let requested;
  const identity = await verifyMailboxOwnerIdentity({
    provider: "google_calendar_api", accessToken: "a".repeat(32),
    expectedEmail: "Guard@example.com",
    fetchImpl: async (url, options) => {
      requested = { url, options };
      return {
        ok: true,
        text: async () => JSON.stringify({
          sub: "google-subject-123", email: "guard@example.com", email_verified: true
        })
      };
    }
  });
  assert.equal(requested.url, "https://openidconnect.googleapis.com/v1/userinfo");
  assert.equal(identity.verifiedEmail, "guard@example.com");
});

test("Calendar authorization rejects untrusted provider and redirect inputs", () => {
  assert.throws(() => builder.build({ ...common, provider: "arbitrary_google_api" }),
    error => error.code === "invalid-argument");
  assert.throws(() => builder.build({ ...common, provider: "google_calendar_api", redirectUri: "http://localhost/callback" }),
    error => error.code === "invalid-argument");
  assert.throws(() => builder.build({ ...common, provider: "google_calendar_api", state: "short" }),
    error => error.code === "invalid-argument");
});
