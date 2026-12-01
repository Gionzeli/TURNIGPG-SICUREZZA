import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarOAuthCallableHandlers } from "../src/membership/google-calendar-oauth-callable-handlers.js";

const token = "synthetic-firebase-id-token";
const authRequest = data => ({
  data,
  rawRequest: { headers: { authorization: "Bearer " + token } }
});
function fixture(overrides = {}) {
  const calls = {};
  const handlers = createGoogleCalendarOAuthCallableHandlers({
    verifyToken: async (value, checkRevoked) => {
      assert.equal(value, token);
      assert.equal(checkRevoked, true);
      return { uid: "member_1", email: "guard@example.test", email_verified: true };
    },
    authorizeActor: async value => {
      calls.authorize = value;
      return { uid: value.actorUid, accountId: value.accountId, status: "active" };
    },
    oauthStartService: { begin: async value => {
      calls.start = value;
      return { provider: "google_calendar_api",
        authorizationUrl: "https://accounts.google.com/o/oauth2/v2/auth?state=synthetic",
        expiresAt: 600000 };
    } },
    oauthGrantService: { exchangeAuthorization: async value => {
      calls.exchange = value;
      return { provider: "google_calendar_api", calendarVerified: true,
        calendarAddress: "guard@example.test",
        secretMaterial: { accessToken: "secret-access-token", refreshToken: "secret-refresh-token" } };
    } },
    persistVerifiedGrant: async value => {
      calls.persist = value;
      return { connectionId: "calendar_connection_1", status: "active" };
    },
    ...overrides
  });
  return { handlers, calls };
}

test("start requires verified Firebase identity and active canonical membership", async () => {
  const { handlers, calls } = fixture();
  const result = await handlers.start(authRequest({ accountId: "account_1" }));
  assert.equal(result.provider, "google_calendar_api");
  assert.match(result.authorizationUrl, /^https:\/\/accounts\.google\.com\//);
  assert.deepEqual(calls.start, { accountId: "account_1", actorUid: "member_1" });
  assert.equal(calls.authorize.accountId, "account_1");
});

test("rejects malformed selectors, extra caller fields and missing bearer token", async () => {
  const { handlers } = fixture();
  await assert.rejects(handlers.start(authRequest({ accountId: "../other" })), { code: "invalid-argument" });
  await assert.rejects(handlers.start(authRequest({ accountId: "account_1", provider: "gmail_api" })), { code: "invalid-argument" });
  await assert.rejects(handlers.start({ data: { accountId: "account_1" }, rawRequest: { headers: {} } }), { code: "unauthenticated" });
});

test("rejects inactive or cross-account canonical membership", async () => {
  const { handlers } = fixture({ authorizeActor: async () => ({
    uid: "member_1", accountId: "other_account", status: "active"
  }) });
  await assert.rejects(handlers.start(authRequest({ accountId: "account_1" })), { code: "permission-denied" });
});

test("callback persists verified grant server-side and returns no credential material", async () => {
  const { handlers, calls } = fixture();
  const result = await handlers.complete(authRequest({
    accountId: "account_1", state: "s".repeat(43), code: "authorization-code"
  }));
  assert.deepEqual(calls.exchange, {
    accountId: "account_1", actorUid: "member_1", provider: "google_calendar_api",
    authorizationPayload: { state: "s".repeat(43), code: "authorization-code" }
  });
  assert.equal(calls.persist.grant.secretMaterial.refreshToken, "secret-refresh-token");
  assert.equal(result.status, "active");
  assert.equal(result.connectionId, "calendar_connection_1");
  assert.equal(JSON.stringify(result).includes("secret-refresh-token"), false);
  assert.equal(JSON.stringify(result).includes("secret-access-token"), false);
});

test("does not claim success when grant persistence is incomplete", async () => {
  const { handlers } = fixture({ persistVerifiedGrant: async () => ({
    connectionId: "calendar_connection_1", status: "provisioning"
  }) });
  await assert.rejects(handlers.complete(authRequest({
    accountId: "account_1", state: "s".repeat(43), code: "authorization-code"
  })), { code: "unavailable" });
});

test("rejects an unverified grant before persistence", async () => {
  let persisted = false;
  const { handlers } = fixture({
    oauthGrantService: { exchangeAuthorization: async () => ({
      provider: "google_calendar_api", calendarVerified: false,
      calendarAddress: "guard@example.test", secretMaterial: {}
    }) },
    persistVerifiedGrant: async () => { persisted = true; return null; }
  });
  await assert.rejects(handlers.complete(authRequest({
    accountId: "account_1", state: "s".repeat(43), code: "authorization-code"
  })), { code: "permission-denied" });
  assert.equal(persisted, false);
});


test("rejects Firebase identities without a verified email before membership lookup", async () => {
  let membershipLookups = 0;
  const { handlers } = fixture({
    verifyToken: async (_value, checkRevoked) => {
      assert.equal(checkRevoked, true);
      return { uid: "member_1", email: "guard@example.test", email_verified: false };
    },
    authorizeActor: async () => { membershipLookups++; return null; }
  });
  await assert.rejects(handlers.start(authRequest({ accountId: "account_1" })),
    { code: "unauthenticated" });
  assert.equal(membershipLookups, 0);
});

test("rejects malformed OAuth callback fields without exchanging an authorization code", async () => {
  let exchanges = 0;
  const { handlers } = fixture({
    oauthGrantService: { exchangeAuthorization: async () => { exchanges++; return null; } }
  });
  await assert.rejects(handlers.complete(authRequest({
    accountId: "account_1", state: "short", code: "authorization-code"
  })), { code: "invalid-argument" });
  await assert.rejects(handlers.complete(authRequest({
    accountId: "account_1", state: "s".repeat(43), code: "authorization-code",
    refreshToken: "caller-controlled"
  })), { code: "invalid-argument" });
  assert.equal(exchanges, 0);
});

test("does not return a successful connection when vault persistence throws", async () => {
  const { handlers } = fixture({
    persistVerifiedGrant: async () => {
      const error = new Error("Vault unavailable");
      error.code = "unavailable";
      throw error;
    }
  });
  await assert.rejects(handlers.complete(authRequest({
    accountId: "account_1", state: "s".repeat(43), code: "authorization-code"
  })), { code: "unavailable" });
});
