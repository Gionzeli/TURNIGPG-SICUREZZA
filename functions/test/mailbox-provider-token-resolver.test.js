import test from "node:test";
import assert from "node:assert/strict";
import { createMailboxProviderTokenResolver } from "../src/membership/mailbox-provider-token-resolver.js";

const connection = {
  accountId: "account-1", connectionId: "mailbox-1", provider: "gmail_api",
  status: "active", credentialSecretRef: "mailbox/account-1/mailbox-1/abcdefghijklmnop"
};

test("token resolver verifies connection scope and delegates refresh to lifecycle coordinator", async () => {
  const calls = [];
  const resolver = createMailboxProviderTokenResolver({
    loadConnection: async scope => { calls.push(["connection", scope]); return connection; },
    loadProviderOAuthConfig: async scope => { calls.push(["config", scope]); return { clientId: "synthetic-client-id", clientSecret: "synthetic-secret" }; },
    tokenLifecycle: { ensureFresh: async input => {
      calls.push(["refresh", input]);
      return { status: "active", accessToken: "synthetic_access_token_123456" };
    } }
  });
  const token = await resolver({ accountId: "account-1", connectionId: "mailbox-1", provider: "gmail_api" });
  assert.equal(token, "synthetic_access_token_123456");
  assert.deepEqual(calls.map(call => call[0]), ["connection", "config", "refresh"]);
  assert.equal(calls[2][1].secretRef, connection.credentialSecretRef);
  assert.equal(calls[2][1].clientSecret, "synthetic-secret");
});

test("token resolver rejects cross-account secret references before refresh", async () => {
  let refreshed = false;
  const resolver = createMailboxProviderTokenResolver({
    loadConnection: async () => ({ ...connection, credentialSecretRef: "mailbox/other-account/mailbox-1/abcdefghijklmnop" }),
    loadProviderOAuthConfig: async () => ({ clientId: "synthetic-client-id", clientSecret: "synthetic-secret" }),
    tokenLifecycle: { ensureFresh: async () => { refreshed = true; return {}; } }
  });
  await assert.rejects(resolver({ accountId: "account-1", connectionId: "mailbox-1", provider: "gmail_api" }),
    { code: "failed-precondition" });
  assert.equal(refreshed, false);
});

test("token resolver refuses revoked and mismatched-provider connections", async () => {
  for (const patch of [{ status: "revoked" }, { provider: "microsoft_graph" }]) {
    const resolver = createMailboxProviderTokenResolver({
      loadConnection: async () => ({ ...connection, ...patch }),
      loadProviderOAuthConfig: async () => ({ clientId: "synthetic-client-id", clientSecret: "synthetic-secret" }),
      tokenLifecycle: { ensureFresh: async () => ({ status: "active", accessToken: "synthetic_access_token_123456" }) }
    });
    await assert.rejects(resolver({ accountId: "account-1", connectionId: "mailbox-1", provider: "gmail_api" }),
      { code: "failed-precondition" });
  }
});
