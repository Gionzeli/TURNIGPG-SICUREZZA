import test from "node:test";
import assert from "node:assert/strict";\nimport { createHash } from "node:crypto";
import { createMailboxConnectionService } from "../src/membership/mailbox-connection-service.js";

const base = {
  accountId: "synthetic-account",
  actorUid: "synthetic-uid",
  mode: "personal",
  provider: "imap",
  allowedSenders: ["turni@azienda.example"],
  authorizationPayload: { authorizationCode: "synthetic-only" }
};

function harness(overrides = {}) {
  const calls = { secrets: [], revoked: [], disabled: [], cleanupRecorded: [], cleanupCompleted: [], vaultReviews: [], saved: [], audits: [], exchanges: 0, pollingInitialized: [] };
  const principal = {
    accountId: base.accountId, uid: base.actorUid, status: "active",
    role: "member", employeeId: "synthetic-employee",
    email: "collaboratore@example.invalid",
    permissions: { manageSharedMailboxConnections: false }
  };
  const service = createMailboxConnectionService({
    authorizeActor: async () => principal,
    exchangeAuthorization: async ({ provider }) => {
      calls.exchanges++;
      return {
        provider, mailboxVerified: true, mailboxAddress: "collaboratore@example.invalid",
        secretMaterial: { accessToken: "synthetic-secret" }
      };
    },
    storeSecret: async input => { calls.secrets.push(input); return `mailbox/${input.accountId}/${input.connectionId}/syntheticopaqueid123`; },
    revokeSecret: async input => { calls.revoked.push(input); },
    disableRefresh: async input => { calls.disabled.push(input); return { status: "revocation_pending" }; },
    recordSecretCleanup: async input => { calls.cleanupRecorded.push(input); },
    recordVaultManualReview: async input => { calls.vaultReviews.push(input); },
    completeSecretCleanup: async input => { calls.cleanupCompleted.push(input); },
    saveConnection: async input => { calls.saved.push(input); },
    loadConnection: async () => calls.saved.at(-1)?.connection,
    writeAudit: async input => { calls.audits.push(input); },
    initializePollingState: async input => { calls.pollingInitialized.push(input); },
    createConnectionId: () => "synthetic-connection",
    now: () => 1795766400000,
    ...overrides
  });
  return { service, calls, principal };
}

test("personal connection binds verified mailbox to the employee and stores only a vault reference", async () => {
  const { service, calls } = harness();
  const result = await service.connect(base);
  assert.equal(result.status, "active");
  assert.equal(result.mode, "personal");
  const stored = calls.saved[0].connection;
  assert.equal(stored.ownerUid, "synthetic-uid");
  assert.equal(stored.ownerEmployeeId, "synthetic-employee");
  assert.equal(stored.credentialSecretRef, `mailbox/${base.accountId}/synthetic-connection/syntheticopaqueid123`);
  assert.equal(Object.hasOwn(stored, "secretMaterial"), false);
  assert.equal(Object.hasOwn(result, "credentialSecretRef"), false);
  assert.equal(calls.secrets.length, 1);
  assert.deepEqual(calls.pollingInitialized, [{ accountId: base.accountId, connectionId: "synthetic-connection", timestamp: 1795766400000 }]);
  assert.deepEqual(calls.secrets[0].secretMaterial, { accessToken: "synthetic-secret" });
});

test("invalid vault references persist a fingerprinted manual review and never create cleanup targets", async () => {
  for (const [badRef, classification] of [
    ["x".repeat(513), "malformed_reference"],
    ["mailbox/synthetic-account/another-connection/syntheticopaqueid123", "cross_scope_reference"],
    [null, "malformed_reference"]
  ]) {
    const { service, calls } = harness({ storeSecret: async () => badRef });
    await assert.rejects(service.connect(base), error => error.code === "failed-precondition");
    assert.equal(calls.vaultReviews.length, 1);
    const ticket = calls.vaultReviews[0];
    assert.equal(ticket.classification, classification);
    assert.equal(ticket.accountId, base.accountId);
    assert.equal(ticket.connectionId, "synthetic-connection");
    assert.equal(typeof ticket.referenceFingerprint, typeof badRef === "string" ? "string" : "object");
    if (typeof badRef === "string") {\n      assert.equal(ticket.referenceFingerprint.length, 64);\n      assert.equal(ticket.referenceFingerprint, createHash("sha256").update(badRef).digest("hex"));\n      assert.equal(ticket.referenceLength, Math.min(badRef.length, 1000000));\n    }
    else assert.equal(ticket.referenceFingerprint, null);\n      assert.equal(ticket.referenceLength, null);
    assert.equal(calls.cleanupRecorded.length, 0);
    assert.equal(calls.revoked.length, 0);
    assert.equal(calls.saved.length, 0);
  }
});

test("personal mailbox cannot be connected when provider identity differs from verified member email", async () => {
  const { service, calls } = harness({
    exchangeAuthorization: async () => ({
      provider: "imap", mailboxVerified: true, mailboxAddress: "other@example.invalid",
      secretMaterial: { accessToken: "synthetic-secret" }
    })
  });
  await assert.rejects(service.connect(base), error => error.code === "permission-denied");
  assert.equal(calls.secrets.length, 0);
  assert.equal(calls.saved.length, 0);
});

test("shared connection requires explicit mailbox-management permission", async () => {
  const { service, calls } = harness();
  await assert.rejects(service.connect({
    ...base, mode: "shared", allowedSenders: ["turni@azienda.example"]
  }), error => error.code === "permission-denied");
  assert.equal(calls.exchanges, 0);
});

test("shared connection stores no personal employee ownership", async () => {
  const principal = {
    accountId: base.accountId, uid: base.actorUid, status: "active",
    role: "organization_manager", permissions: { manageSharedMailboxConnections: true }
  };
  const { service, calls } = harness({
    authorizeActor: async () => principal,
    exchangeAuthorization: async ({ provider }) => ({
      provider, mailboxVerified: true, mailboxAddress: "turni@azienda.example",
      secretMaterial: { refreshToken: "synthetic-secret" }
    })
  });
  const result = await service.connect({ ...base, mode: "shared" });
  assert.equal(result.mode, "shared");
  assert.equal(calls.saved[0].connection.ownerUid, null);
  assert.equal(calls.saved[0].connection.ownerEmployeeId, null);
});

test("connection persistence failure revokes newly stored secret", async () => {
  const { service, calls } = harness({
    saveConnection: async () => { throw new Error("synthetic persistence failure"); }
  });
  await assert.rejects(service.connect(base), /synthetic persistence failure/);
  assert.equal(calls.secrets.length, 1);
  assert.equal(calls.revoked.length, 1);
});

test("personal mailbox can be revoked only by its bound employee and is fail-closed during revocation", async () => {
  const { service, calls } = harness();
  await service.connect(base);
  const result = await service.revoke({
    accountId: base.accountId, actorUid: base.actorUid, connectionId: "synthetic-connection"
  });
  assert.equal(result.status, "revoked");
  assert.deepEqual(calls.saved.map(item => item.connection.status), ["active", "revocation_pending", "revoked"]);
  assert.equal(calls.disabled.length, 1);
  assert.equal(calls.revoked.length, 1);
  assert.equal(calls.saved.at(-1).connection.credentialSecretRef, null);
});

test("failed vault revocation leaves connection in non-active revocation_pending state", async () => {
  const { service, calls } = harness({
    revokeSecret: async () => { throw new Error("synthetic vault outage"); }
  });
  await service.connect(base);
  await assert.rejects(service.revoke({
    accountId: base.accountId, actorUid: base.actorUid, connectionId: "synthetic-connection"
  }), /synthetic vault outage/);
  assert.equal(calls.saved.at(-1).connection.status, "revocation_pending");
  assert.equal(calls.disabled.length, 1);
});


test("failed refresh disable gate prevents credential deletion", async () => {
  const { service, calls } = harness({
    disableRefresh: async () => { throw new Error("synthetic gate outage"); }
  });
  await service.connect(base);
  await assert.rejects(service.revoke({
    accountId: base.accountId, actorUid: base.actorUid, connectionId: "synthetic-connection"
  }), /synthetic gate outage/);
  assert.equal(calls.revoked.length, 0);
  assert.equal(calls.saved.at(-1).connection.status, "revocation_pending");
});

test("durable cleanup ticket is recorded before attempting the revocation gate", async () => {
  const order = [];
  const { service } = harness({
    recordSecretCleanup: async () => { order.push("ticket"); },
    disableRefresh: async () => { order.push("disable"); return { status: "revocation_pending" }; },
    revokeSecret: async () => { order.push("revoke"); }
  });
  await service.connect(base);
  await service.revoke({
    accountId: base.accountId, actorUid: base.actorUid, connectionId: "synthetic-connection"
  });
  assert.deepEqual(order, ["ticket", "disable", "revoke"]);
});

test("refresh is disabled before vault revocation is attempted", async () => {
  const order = [];
  const { service } = harness({
    disableRefresh: async () => { order.push("disable"); return { status: "revocation_pending" }; },
    revokeSecret: async () => { order.push("revoke"); }
  });
  await service.connect(base);
  await service.revoke({
    accountId: base.accountId, actorUid: base.actorUid, connectionId: "synthetic-connection"
  });
  assert.deepEqual(order, ["disable", "revoke"]);
});

test("sender allowlist rejects malformed and duplicate addresses", async () => {
  const { service, calls } = harness();
  await assert.rejects(service.connect({ ...base, allowedSenders: ["bad-address"] }),
    error => error.code === "invalid-argument");
  await assert.rejects(service.connect({ ...base, allowedSenders: ["A@EXAMPLE.COM", "a@example.com"] }),
    error => error.code === "invalid-argument");
  assert.equal(calls.exchanges, 0);
});


test("does not enqueue or delete an oversized secret reference", async () => {
  const malformedRef = "x".repeat(513);
  const { service, calls } = harness({ storeSecret: async () => malformedRef });
  await assert.rejects(service.connect(base), error => error.code === "failed-precondition");
  assert.equal(calls.saved.length, 0);
  assert.equal(calls.revoked.length, 0);
  assert.equal(calls.disabled.length, 0);
  assert.equal(calls.cleanupRecorded.length, 0);
  assert.equal(calls.cleanupCompleted.length, 0);
});

test("rejects a syntactically valid secret reference belonging to another connection", async () => {
  const { service, calls } = harness({
    storeSecret: async input => `mailbox/${input.accountId}/another-connection/syntheticopaqueid123`
  });
  await assert.rejects(service.connect(base), error => error.code === "failed-precondition");
  assert.equal(calls.saved.length, 0);
  assert.equal(calls.revoked.length, 0);
  assert.equal(calls.cleanupRecorded.length, 0);
});


test("failed vault deletion leaves a durable cleanup ticket pending", async () => {
  const { service, calls } = harness({
    revokeSecret: async input => {
      calls.revoked.push(input);
      throw new Error("synthetic vault outage");
    }
  });
  await service.connect(base);
  await assert.rejects(service.revoke({
    accountId: base.accountId, actorUid: base.actorUid, connectionId: "synthetic-connection"
  }), /synthetic vault outage/);
  assert.equal(calls.cleanupRecorded.length, 1);
  assert.equal(calls.cleanupRecorded[0].reason, "connection_revoked");
  assert.equal(calls.cleanupCompleted.length, 0);
  assert.equal(calls.saved.at(-1).connection.status, "revocation_pending");
});


test("revocation completion timestamp is sampled after slow vault deletion", async () => {
  let clock = 1000;
  const { service, calls } = harness({
    now: () => clock,
    revokeSecret: async input => {
      calls.revoked.push(input);
      clock = 9000;
    }
  });
  await service.connect(base);
  clock = 2000;
  await service.revoke({
    accountId: base.accountId, actorUid: base.actorUid,
    connectionId: "synthetic-connection"
  });
  const revoked = calls.saved.at(-1).connection;
  assert.equal(revoked.status, "revoked");
  assert.equal(revoked.revokedAt, 9000);
  assert.equal(revoked.updatedAt, 9000);
  assert.equal(calls.audits.at(-1).timestamp, 9000);
});


test("audit failure keeps revocation pending and a later retry can finish it", async () => {
  let auditAttempts = 0;
  const { service, calls } = harness({
    writeAudit: async input => {
      auditAttempts++;
      if (auditAttempts === 2) throw new Error("synthetic audit outage");
      calls.audits.push(input);
    }
  });
  await service.connect(base);
  await assert.rejects(service.revoke({
    accountId: base.accountId, actorUid: base.actorUid, connectionId: "synthetic-connection"
  }), /synthetic audit outage/);
  assert.equal(calls.saved.at(-1).connection.status, "revocation_pending");
  assert.equal(calls.saved.at(-1).connection.credentialSecretRef, "mailbox/synthetic-account/synthetic-connection/syntheticopaqueid123");

  const retry = await service.revoke({
    accountId: base.accountId, actorUid: base.actorUid, connectionId: "synthetic-connection"
  });
  assert.equal(retry.status, "revoked");
  assert.equal(calls.saved.at(-1).connection.status, "revoked");
  assert.equal(calls.saved.at(-1).connection.credentialSecretRef, null);
  assert.equal(auditAttempts, 3);
});


test("setup failure never deletes credentials while persisted metadata remains active", async () => {
  let saves = 0;
  const { service, calls } = harness({
    saveConnection: async input => {
      saves++;
      calls.saved.push(input);
      if (input.connection.status === "revocation_pending") {
        throw Object.assign(new Error("synthetic transition failure"), { code: "failed-precondition" });
      }
    },
    loadConnection: async () => ({
      accountId: base.accountId, connectionId: "synthetic-connection",
      provider: "imap", mode: "personal", status: "active",
      credentialSecretRef: "mailbox/synthetic-account/synthetic-connection/syntheticopaqueid123",
      ownerUid: base.actorUid, ownerEmployeeId: "synthetic-employee"
    }),
    writeAudit: async () => { throw new Error("synthetic audit outage"); }
  });
  await assert.rejects(service.connect(base), /synthetic audit outage/);
  assert.equal(saves, 2);
  assert.equal(calls.disabled.length, 1, "refresh is fenced even while metadata remains active");
  assert.equal(calls.revoked.length, 0, "active metadata blocks immediate deletion");
  assert.equal(calls.cleanupRecorded.length, 1, "the blocked cleanup intent remains durable");
  assert.equal(calls.cleanupRecorded[0].reason, "connection_setup_failed");
});


test("malformed vault reference is rejected without invoking the refresh gate", async () => {
  const malformedRef = "x".repeat(513);
  const { service, calls } = harness({
    storeSecret: async () => malformedRef,
    disableRefresh: async () => { throw new Error("synthetic gate outage"); }
  });
  await assert.rejects(service.connect(base), error => error.code === "failed-precondition");
  assert.equal(calls.disabled.length, 0);
  assert.equal(calls.revoked.length, 0);
  assert.equal(calls.cleanupRecorded.length, 0);
  assert.equal(calls.cleanupCompleted.length, 0);
});


test("missing or malformed refresh gate confirmation prevents credential deletion", async () => {
  for (const result of [undefined, false, { status: "active" }]) {
    const { service, calls } = harness({
      disableRefresh: async input => { calls.disabled.push(input); return result; }
    });
    await service.connect(base);
    await assert.rejects(service.revoke({
      accountId: base.accountId, actorUid: base.actorUid, connectionId: "synthetic-connection"
    }), error => error.code === "failed-precondition");
    assert.equal(calls.revoked.length, 0);
    assert.equal(calls.cleanupRecorded.length, 1, "cleanup intent survives a failed revocation gate");
    assert.equal(calls.saved.at(-1).connection.status, "revocation_pending");
  }
});

test("polling initialization failure triggers fail-closed connection cleanup", async () => {
  const { service, calls } = harness({
    initializePollingState: async () => { const error = new Error("synthetic polling init failure"); error.code = "unavailable"; throw error; }
  });
  await assert.rejects(service.connect(base), /synthetic polling init failure/);
  assert.equal(calls.saved[0].connection.status, "active");
  assert.equal(calls.saved.at(-1).connection.status, "revoked");
  assert.equal(calls.saved.at(-1).connection.credentialSecretRef, null);
  assert.equal(calls.disabled.length, 1);
  assert.equal(calls.revoked.length, 1);
  assert.equal(calls.cleanupCompleted.length, 1);
  assert.equal(calls.audits.at(-1).action, "mailbox_connection_revoked");
});


test("unreadable connection state defers cleanup without deleting a possibly active credential", async () => {
  const original = new Error("synthetic audit outage");
  const { service, calls } = harness({
    saveConnection: async input => {
      if (input.connection.status === "revocation_pending") {
        throw new Error("synthetic metadata write outage");
      }
      calls.saved.push(input);
    },
    loadConnection: async () => { throw new Error("synthetic metadata read outage"); },
    writeAudit: async () => { throw original; }
  });
  await assert.rejects(service.connect(base), error => error === original);
  assert.equal(calls.cleanupRecorded.length, 1);
  assert.equal(calls.cleanupRecorded[0].reason, "connection_setup_failed");
  assert.equal(calls.disabled.length, 1);
  assert.equal(calls.revoked.length, 0, "unknown metadata state must never trigger immediate deletion");
  assert.equal(calls.cleanupCompleted.length, 0);
});
