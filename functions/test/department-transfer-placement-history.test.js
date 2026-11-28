import test from "node:test";
import assert from "node:assert/strict";
import { transferDepartment } from "../src/membership/department-transfer-service.js";

test("department transfer fails closed when any employee placement history references it", async () => {
  const accountId = "account-1";
  const departmentId = "department-1";
  const sourceSiteId = "site-1";
  const destinationSiteId = "site-2";
  const records = new Map([
    [`accounts/${accountId}`, { accountId, status: "active", schemaVersion: 1, version: 1 }],
    [`accounts/${accountId}/departments/${departmentId}`, { accountId, departmentId, siteId: sourceSiteId, status: "active", version: 1 }],
    [`accounts/${accountId}/sites/${sourceSiteId}`, { accountId, siteId: sourceSiteId, status: "active", version: 1 }],
    [`accounts/${accountId}/sites/${destinationSiteId}`, { accountId, siteId: destinationSiteId, status: "active", version: 1 }]
  ]);
  const ref = path => ({ path, id: path.split("/").at(-1) });
  const auditRef = { path: `accounts/${accountId}/organizationAudit/generated`, id: "generated" };
  const placementQuery = { kind: "placement-query" };
  const db = {
    doc: ref,
    collection: name => ({ doc: () => auditRef }),
    collectionGroup: name => ({
      where: () => ({
        where: () => ({
          limit: () => placementQuery
        })
      })
    }),
    runTransaction: callback => callback({
      get: async target => {
        if (target === placementQuery) return { empty: false, size: 1, docs: [{ id: "historical-placement" }] };
        if (target === auditRef) return { exists: false, id: auditRef.id };
        const data = records.get(target.path);
        return { exists: Boolean(data), id: target.id, data: () => data };
      },
      update: () => assert.fail("department must not be updated"),
      create: () => assert.fail("audit must not be created")
    })
  };

  await assert.rejects(
    transferDepartment({
      db, accountId, departmentId, sourceSiteId, destinationSiteId,
      expectedVersion: 1, actorUid: "admin-1", reasonCode: "site-reorganization",
      now: () => 1_800_000_000_000,
      authorizeActor: async () => {}
    }),
    error => error.code === "failed-precondition" &&
      /placement history/.test(error.message)
  );
});

test("department transfer remains available when no employee placement references the department", async () => {
  const accountId = "account-1";
  const departmentId = "department-1";
  const sourceSiteId = "site-1";
  const destinationSiteId = "site-2";
  const records = new Map([
    [`accounts/${accountId}`, { accountId, status: "active", schemaVersion: 1, version: 1 }],
    [`accounts/${accountId}/departments/${departmentId}`, { accountId, departmentId, siteId: sourceSiteId, status: "active", version: 4 }],
    [`accounts/${accountId}/sites/${sourceSiteId}`, { accountId, siteId: sourceSiteId, status: "active", version: 1 }],
    [`accounts/${accountId}/sites/${destinationSiteId}`, { accountId, siteId: destinationSiteId, status: "active", version: 1 }]
  ]);
  const ref = path => ({ path, id: path.split("/").at(-1) });
  const auditRef = { path: `accounts/${accountId}/organizationAudit/generated`, id: "generated" };
  const placementQuery = { kind: "placement-query" };
  let updated = null;
  let audited = null;
  const db = {
    doc: ref,
    collection: () => ({ doc: () => auditRef }),
    collectionGroup: () => ({ where: () => ({ where: () => ({ limit: () => placementQuery }) }) }),
    runTransaction: callback => callback({
      get: async target => {
        if (target === placementQuery) return { empty: true, size: 0, docs: [] };
        if (target === auditRef) return { exists: false, id: auditRef.id };
        const data = records.get(target.path);
        return { exists: Boolean(data), id: target.id, data: () => data };
      },
      update: (target, patch) => { updated = { target, patch }; },
      create: (target, value) => { audited = { target, value }; }
    })
  };
  const result = await transferDepartment({
    db, accountId, departmentId, sourceSiteId, destinationSiteId,
    expectedVersion: 4, actorUid: "admin-1", reasonCode: "site-reorganization",
    now: () => 1_800_000_000_000,
    authorizeActor: async () => {}
  });
  assert.equal(result.version, 5);
  assert.equal(updated.patch.siteId, destinationSiteId);
  assert.equal(updated.patch.version, 5);
  assert.equal(audited.value.action, "department.transferred");
});
