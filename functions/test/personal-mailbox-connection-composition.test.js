import test from "node:test";
import assert from "node:assert/strict";
import { createPersonalMailboxConnectionComposition } from "../src/membership/personal-mailbox-connection-composition.js";

function fixture() {
  const calls = [];
  const dependencies = {
    authorizeActor: async input => {
      calls.push(["authorize", input]);
      return { accountId: input.accountId, uid: input.actorUid, status: "active",
        role: "member", employeeId: "employee-1", email: "collaborator@example.test" };
    },
    transactionStore: {
      saveTransaction: async value => calls.push(["saveTransaction", value]),
      consumeTransaction: async () => null
    },
    connectionPersistence: {
      saveConnection: async value => calls.push(["saveConnection", value]),
      loadConnection: async () => null,
      writeAudit: async value => calls.push(["audit", value]),
      recordVaultManualReview: async value => calls.push(["manualReview", value]),
      recordSecretCleanup: async value => calls.push(["cleanup", value]),
      completeSecretCleanup: async value => calls.push(["cleanupComplete", value])
    },
    credentialVault: {
      storeSecret: async () => "mailbox/account-1/connection-1/abcdefghijklmnop",
      revokeSecret: async () => {}
    },
    refreshGate: { disableRefresh: async () => ({ status: "revocation_pending" }) },
    pollingPersistence: { initializePollingState: async () => ({ status: "initialized" }) },
    tokenExchange: { exchange: async () => { throw new Error("not used"); } },
    loadProviderOAuthConfig: async ({ provider }) => ({
      clientId: provider === "gmail_api" ? "google-client-id" : "microsoft-client-id",
      clientSecret: "synthetic-client-secret",
      redirectUri: "https://example.test/mailbox/callback",
      tenant: "organizations"
    }),
    loadVerifiedMemberEmail: async () => "collaborator@example.test",
    fetchImpl: async () => { throw new Error("not used"); },
    now: () => 1_800_000_000_000
  };
  return { composition: createPersonalMailboxConnectionComposition(dependencies), calls };
}

test("personal mailbox composition creates a provider-specific PKCE consent URL", async () => {
  const { composition, calls } = fixture();
  const result = await composition.beginAuthorization({
    accountId: "account-1", actorUid: "uid-1", provider: "gmail_api"
  });
  const url = new URL(result.authorizationUrl);
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("scope").includes("gmail.readonly"), true);
  assert.equal(url.searchParams.get("state").length >= 40, true);
  assert.equal(calls.filter(call => call[0] === "saveTransaction").length, 1);
  assert.equal(JSON.stringify(result).includes("codeVerifier"), false);
});

test("personal mailbox composition rejects shared mailbox mode", async () => {
  const { composition } = fixture();
  await assert.rejects(composition.beginAuthorization({
    accountId: "account-1", actorUid: "uid-1", provider: "gmail_api", mode: "shared"
  }), { code: "invalid-argument" });
});

test("personal mailbox composition rejects non-member principals", async () => {
  const { composition } = fixture();
  // Actor authorization is independently required by the composition.
  const broken = createPersonalMailboxConnectionComposition({
    authorizeActor: async () => ({ accountId: "account-1", uid: "uid-1", status: "active", role: "admin" }),
    transactionStore: { saveTransaction: async () => {}, consumeTransaction: async () => null },
    connectionPersistence: {
      saveConnection: async () => {}, loadConnection: async () => null, writeAudit: async () => {},
      recordVaultManualReview: async () => {}, recordSecretCleanup: async () => {}, completeSecretCleanup: async () => {}
    },
    credentialVault: { storeSecret: async () => "mailbox/account-1/connection-1/abcdefghijklmnop", revokeSecret: async () => {} },
    refreshGate: { disableRefresh: async () => ({ status: "revocation_pending" }) },
    pollingPersistence: { initializePollingState: async () => ({}) },
    tokenExchange: { exchange: async () => ({}) },
    loadProviderOAuthConfig: async () => ({ clientId: "google-client-id", clientSecret: "secret", redirectUri: "https://example.test/callback" }),
    loadVerifiedMemberEmail: async () => "collaborator@example.test",
    fetchImpl: async () => ({})
  });
  await assert.rejects(broken.beginAuthorization({
    accountId: "account-1", actorUid: "uid-1", provider: "gmail_api"
  }), { code: "permission-denied" });
});
