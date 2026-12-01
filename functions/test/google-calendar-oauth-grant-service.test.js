import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarOAuthGrantService } from "../src/membership/google-calendar-oauth-grant-service.js";

const scope = "https://www.googleapis.com/auth/calendar.events openid email";
function setup(overrides = {}) {
  const calls = {};
  const service = createGoogleCalendarOAuthGrantService({
    transactionService: { consume: async value => { calls.transaction = value; return { codeVerifier: "v".repeat(43) }; } },
    tokenExchange: { exchange: async value => { calls.exchange = value; return {
      accessToken: "synthetic-access-token-value",
      refreshToken: "synthetic-refresh-token-value",
      expiresInSeconds: 3600, scope
    }; } },
    loadProviderOAuthConfig: async value => { calls.config = value; return {
      clientId: "google-client-id-123", clientSecret: "synthetic-client-secret",
      redirectUri: "https://example.test/oauth/google-calendar/callback"
    }; },
    loadVerifiedMemberEmail: async () => "guard@example.test",
    fetchImpl: async (url, options) => {
      calls.identityUrl = url;
      assert.equal(options.headers.Authorization, "Bearer synthetic-access-token-value");
      return { ok: true, text: async () => JSON.stringify({
        sub: "google-subject-123", email: "guard@example.test", email_verified: true
      }) };
    },
    now: () => 100000,
    ...overrides
  });
  return { service, calls };
}
const payload = { state: "state-value-that-is-long-enough-for-the-test", code: "authorization-code" };

test("exchanges and verifies a Calendar-only grant with offline refresh credentials", async () => {
  const { service, calls } = setup();
  const result = await service.exchangeAuthorization({
    accountId: "account_1", actorUid: "member_1",
    provider: "google_calendar_api", authorizationPayload: payload
  });
  assert.equal(result.provider, "google_calendar_api");
  assert.equal(result.calendarAddress, "guard@example.test");
  assert.equal(result.calendarId, "primary");
  assert.equal(result.calendarVerified, true);
  assert.equal(result.secretMaterial.refreshToken, "synthetic-refresh-token-value");
  assert.equal(result.secretMaterial.expiresAt, 3700000);
  assert.deepEqual(calls.transaction, {
    state: payload.state, accountId: "account_1", actorUid: "member_1",
    provider: "google_calendar_api"
  });
  assert.equal(calls.exchange.provider, "google_calendar_api");
  assert.equal(calls.exchange.codeVerifier, "v".repeat(43));
});

test("rejects mailbox provider and unexpected callback fields", async () => {
  const { service } = setup();
  await assert.rejects(() => service.exchangeAuthorization({
    accountId: "account_1", actorUid: "member_1", provider: "gmail_api",
    authorizationPayload: payload
  }), { code: "invalid-argument" });
  await assert.rejects(() => service.exchangeAuthorization({
    accountId: "account_1", actorUid: "member_1", provider: "google_calendar_api",
    authorizationPayload: { ...payload, email: "attacker@example.test" }
  }), { code: "invalid-argument" });
});

test("rejects a Google identity that does not match the verified member", async () => {
  const { service } = setup({
    fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify({
      sub: "google-subject-123", email: "other@example.test", email_verified: true
    }) })
  });
  await assert.rejects(() => service.exchangeAuthorization({
    accountId: "account_1", actorUid: "member_1",
    provider: "google_calendar_api", authorizationPayload: payload
  }));
});

test("rejects missing Calendar consent scope", async () => {
  const { service } = setup({
    tokenExchange: { exchange: async () => ({
      accessToken: "synthetic-access-token-value",
      refreshToken: "synthetic-refresh-token-value",
      expiresInSeconds: 3600, scope: "openid email"
    }) }
  });
  await assert.rejects(() => service.exchangeAuthorization({
    accountId: "account_1", actorUid: "member_1",
    provider: "google_calendar_api", authorizationPayload: payload
  }), { code: "permission-denied" });
});

test("rejects grants without a refresh token for background sync", async () => {
  const { service } = setup({
    tokenExchange: { exchange: async () => ({
      accessToken: "synthetic-access-token-value",
      expiresInSeconds: 3600, scope
    }) }
  });
  await assert.rejects(() => service.exchangeAuthorization({
    accountId: "account_1", actorUid: "member_1",
    provider: "google_calendar_api", authorizationPayload: payload
  }), { code: "unavailable" });
});
