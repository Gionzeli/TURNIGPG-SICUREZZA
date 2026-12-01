import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarCredentialVault } from "../src/membership/google-calendar-credential-vault.js";

const common = {
  accountId: "account_1",
  connectionId: "connection_1",
  provider: "google_calendar_api",
  secretMaterial: {
    accessToken: "synthetic-access-token-123456",
    refreshToken: "synthetic-refresh-token-123456",
    expiresAt: 1_900_000_000_000,
    scopes: ["https://www.googleapis.com/auth/calendar.events", "openid", "email"]
  }
};

test("stores Calendar credentials under an isolated namespace without returning token material", async () => {
  let written;
  const vault = createGoogleCalendarCredentialVault({
    backend: { putSecret: async value => { written = value; }, deleteSecret: async () => {} },
    now: () => 1_800_000_000_000,
    createId: () => "abcdefghijklmnop"
  });
  const ref = await vault.storeSecret(common);
  assert.equal(ref, "google-calendar/account_1/connection_1/abcdefghijklmnop");
  assert.equal(written.payload.provider, "google_calendar_api");
  assert.equal(written.payload.accessToken, common.secretMaterial.accessToken);
  assert.deepEqual(written.labels, {
    provider: "google_calendar_api", accountId: "account_1",
    connectionId: "connection_1", purpose: "calendar-oauth"
  });
  assert.ok(!ref.includes("mailbox/"));
});

test("rejects mailbox providers, malformed identifiers and invalid token material", async () => {
  const vault = createGoogleCalendarCredentialVault({
    backend: { putSecret: async () => {}, deleteSecret: async () => {} }
  });
  await assert.rejects(() => vault.storeSecret({ ...common, provider: "gmail_api" }));
  await assert.rejects(() => vault.storeSecret({ ...common, accountId: "../other" }));
  await assert.rejects(() => vault.storeSecret({
    ...common, secretMaterial: { accessToken: "short" }
  }));
});

test("revocation is confined to the matching Calendar account and connection", async () => {
  const deleted = [];
  const vault = createGoogleCalendarCredentialVault({
    backend: { putSecret: async () => {}, deleteSecret: async value => { deleted.push(value.secretRef); } }
  });
  const ref = "google-calendar/account_1/connection_1/abcdefghijklmnop";
  await vault.revokeSecret({ secretRef: ref, accountId: "account_1", connectionId: "connection_1" });
  assert.deepEqual(deleted, [ref]);
  await assert.rejects(() => vault.revokeSecret({
    secretRef: "mailbox/account_1/connection_1/abcdefghijklmnop",
    accountId: "account_1", connectionId: "connection_1"
  }));
  await assert.rejects(() => vault.revokeSecret({
    secretRef: ref, accountId: "account_2", connectionId: "connection_1"
  }));
});

test("repeated revocation tolerates an already absent secret", async () => {
  const vault = createGoogleCalendarCredentialVault({
    backend: {
      putSecret: async () => {},
      deleteSecret: async () => { const error = new Error("missing"); error.code = "not-found"; throw error; }
    }
  });
  await vault.revokeSecret({
    secretRef: "google-calendar/account_1/connection_1/abcdefghijklmnop",
    accountId: "account_1", connectionId: "connection_1"
  });
});
