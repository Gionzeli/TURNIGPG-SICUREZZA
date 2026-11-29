import assert from "node:assert/strict";

/**
 * TEST-ONLY model for the proposed PREPARE/COMMIT/ROLLBACK contract.
 * It does not import or exercise production legacy restore code.
 */
const clone = value => structuredClone(value);
const baseline = () => ({
  params: { sentinel: "params-A" }, profile: { sentinel: "profile-B" },
  shifts: [{ id: "shift-C" }, { id: "shift-D" }],
  extra: { quota: "quota-E", real: "real-F", tpl: "tpl-G", skills: ["skill-H"] },
  leavePayslip: "leave-I", history: ["history-J"], training: ["training-K"]
});
const backup = () => ({
  params: { imported: "params-new" }, profile: { imported: "profile-new" },
  shifts: [{ id: "import-shift-1" }],
  extra: { quota: "quota-new", real: "real-new", tpl: "tpl-new", skills: ["skill-new"] }
});
function fingerprint(value) {
  const canonical = input => Array.isArray(input) ? input.map(canonical) :
    input && typeof input === "object" ? Object.fromEntries(Object.keys(input).sort().map(key => [key, canonical(input[key])])) : input;
  return JSON.stringify(canonical(value));
}
function deepFreeze(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}
function prepareRestore(raw, target) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : clone(raw);
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.shifts)) throw new Error("invalid backup");
  for (const key of ["params", "profile", "extra"]) {
    if (key in parsed && (!parsed[key] || typeof parsed[key] !== "object" || Array.isArray(parsed[key]))) {
      throw new Error("invalid section: " + key);
    }
  }
  const plan = clone(parsed);
  const targetSnapshot = clone(target);
  const sections = ["params", "profile", "shifts", "extra"];
  const missing = sections.filter(key => !(key in plan));
  return deepFreeze({ plan, missing, targetSnapshot, targetFingerprint: fingerprint(targetSnapshot) });
}
function commitModel(target, prepared, { failAt = null } = {}) {
  if (fingerprint(target) !== prepared.targetFingerprint) throw new Error("stale plan");
  const prior = clone(target);
  try {
    const domains = ["params", "profile", "shifts", "extra"];
    for (const [i, domain] of domains.entries()) {
      if (failAt === i || (failAt === 5 && i === 1)) throw new Error("injected");
      if (!(domain in prepared.plan)) continue;
      if (domain === "shifts") target.shifts = clone(prepared.plan.shifts);
      else target[domain] = { ...clone(target[domain] ?? {}), ...clone(prepared.plan[domain]) };
    }
    if (failAt === domains.length) throw new Error("verify injected");
    return { success: true, receipt: deepFreeze({ snapshot: prior, fingerprint: fingerprint(prior) }) };
  } catch (error) {
    if (failAt === domains.length + 1) return { success: false, recoveryRequired: true };
    Object.keys(target).forEach(key => delete target[key]);
    Object.assign(target, clone(prior));
    return { success: false, rolledBack: true, error: error.message };
  }
}
function undoModel(target, receipt) {
  if (!receipt || fingerprint(receipt.snapshot) !== receipt.fingerprint) throw new Error("invalid receipt");
  Object.keys(target).forEach(key => delete target[key]);
  Object.assign(target, clone(receipt.snapshot));
}
function safeReport(prepared) {
  return { missing: prepared.missing, included: Object.keys(prepared.plan), payloadIncluded: false };
}

export async function runLegacyRestoreHarnessTests() {
  let count = 0;
  const check = (name, fn) => { fn(); count++; console.log(`PASS — HAR-model ${name}`); };
  check("HAR-001 PREPARE is mutation-free", () => {
    const state = baseline(), before = clone(state);
    prepareRestore(backup(), state);
    assert.deepEqual(state, before);
  });
  check("HAR-002 malformed JSON rejected without mutation", () => {
    const state = baseline(), before = clone(state);
    assert.throws(() => prepareRestore("{", state));
    assert.deepEqual(state, before);
  });
  check("HAR-003 missing sections distinguished", () => {
    const state = baseline(), plan = prepareRestore({ shifts: [] }, state);
    assert.deepEqual(plan.missing.slice().sort(), ["extra", "params", "profile"]);
  });
  check("HAR-004 bad shifts shape rejected", () => assert.throws(() => prepareRestore({ shifts: "bad" }, baseline())));
  check("HAR-005 target fingerprint gates stale plan", () => {
    const state = baseline(), plan = prepareRestore(backup(), state);
    state.profile.sentinel = "changed";
    assert.throws(() => commitModel(state, plan), /stale/);
  });
  check("HAR-006 plan snapshot is isolated", () => {
    const state = baseline(), plan = prepareRestore(backup(), state);
    state.extra.skills.push("later");
    assert.equal(plan.targetSnapshot.extra.skills.includes("later"), false);
  });
  check("HAR-007 injected failure rolls back", () => {
    const state = baseline(), before = clone(state), plan = prepareRestore(backup(), state);
    assert.equal(commitModel(state, plan, { failAt: 0 }).rolledBack, true);
    assert.deepEqual(state, before);
  });
  check("HAR-008 failures at every apply domain roll back", () => {
    for (let stage = 0; stage < 4; stage++) {
      const state = baseline(), before = clone(state), plan = prepareRestore(backup(), state);
      assert.equal(commitModel(state, plan, { failAt: stage }).rolledBack, true);
      assert.deepEqual(state, before);
    }
  });
  check("HAR-009 post-apply verification fault rolls back", () => {
    const state = baseline(), before = clone(state), plan = prepareRestore(backup(), state);
    assert.equal(commitModel(state, plan, { failAt: 4 }).rolledBack, true);
    assert.deepEqual(state, before);
  });
  check("HAR-010 rollback failure is marked recovery-required", () => {
    const state = baseline(), before = clone(state), plan = prepareRestore(backup(), state);
    const result = commitModel(state, plan, { failAt: 5 });
    assert.equal(result.recoveryRequired, true);
    assert.notDeepEqual(state, before, "Il test deve simulare il partial state quando rollback fallisce.");
  });
  check("HAR-011 repeated plan rejected as stale after commit", () => {
    const state = baseline(), plan = prepareRestore(backup(), state);
    assert.equal(commitModel(state, plan).success, true);
    assert.throws(() => commitModel(state, plan), /stale/);
  });
  check("HAR-012 undo restores complete baseline", () => {
    const state = baseline(), before = clone(state), plan = prepareRestore(backup(), state);
    const receipt = commitModel(state, plan).receipt;
    undoModel(state, receipt);
    assert.deepEqual(state, before);
  });
  check("HAR-013 tampered receipt is rejected", () => {
    const state = baseline(), plan = prepareRestore(backup(), state);
    const receipt = commitModel(state, plan).receipt;
    assert.throws(() => undoModel(state, { ...receipt, fingerprint: "altered" }), /receipt/);
  });
  check("HAR-014 report excludes payload", () => {
    const plan = prepareRestore(backup(), baseline()), text = JSON.stringify(safeReport(plan));
    assert.equal(text.includes("params-new"), false);
    assert.equal(safeReport(plan).payloadIncluded, false);
  });
  check("HAR-015 missing sections appear in report", () => {
    const plan = prepareRestore({ shifts: [] }, baseline());
    assert.deepEqual(safeReport(plan).missing.slice().sort(), ["extra", "params", "profile"]);
  });
  check("HAR-016 absent sections preserve existing target data", () => {
    const state = baseline(), before = clone(state), plan = prepareRestore({ shifts: [] }, state);
    assert.equal(commitModel(state, plan).success, true);
    assert.deepEqual(state.params, before.params);
    assert.deepEqual(state.profile, before.profile);
    assert.deepEqual(state.extra, before.extra);
    assert.deepEqual(state.leavePayslip, before.leavePayslip);
    assert.deepEqual(state.history, before.history);
    assert.deepEqual(state.training, before.training);
    assert.deepEqual(state.shifts, []);
  });
  check("HAR-017 partial and empty sections preserve omitted keys", () => {
    const state = baseline();
    const plan = prepareRestore({ shifts: [], extra: { skills: [] } }, state);
    assert.equal(commitModel(state, plan).success, true);
    assert.deepEqual(state.extra, { quota: "quota-E", real: "real-F", tpl: "tpl-G", skills: [] });
    assert.throws(() => prepareRestore({ shifts: [], extra: null }, baseline()), /invalid section/);
  });
  check("HAR-018 empty object preserves every existing extra key", () => {
    const state = baseline(), before = clone(state.extra);
    const plan = prepareRestore({ shifts: [], extra: {} }, state);
    assert.equal(commitModel(state, plan).success, true);
    assert.deepEqual(state.extra, before);
  });
  return count;
}
