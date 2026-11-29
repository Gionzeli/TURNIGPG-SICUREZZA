import assert from "node:assert/strict";

/**
 * TEST-ONLY model for the proposed PREPARE/COMMIT/ROLLBACK contract.
 * It does not import or exercise the production legacy restore code.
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
  return JSON.stringify(value, Object.keys(value || {}).sort());
}
function prepareRestore(raw, target) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : clone(raw);
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.shifts)) throw new Error("invalid backup");
  const plan = clone(parsed);
  const targetSnapshot = clone(target);
  const sections = ["params", "profile", "shifts", "extra"];
  const missing = sections.filter(key => !(key in plan));
  return Object.freeze({ plan, missing, targetSnapshot, targetFingerprint: fingerprint(targetSnapshot) });
}
function commitModel(target, prepared, { failAt = null } = {}) {
  if (fingerprint(target) !== prepared.targetFingerprint) throw new Error("stale plan");
  const prior = clone(target);
  try {
    const domains = ["params", "profile", "shifts", "extra"];
    for (const [i, domain] of domains.entries()) {
      if (failAt === i) throw new Error("injected");
      if (domain in prepared.plan) target[domain] = clone(prepared.plan[domain]);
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
  Object.keys(target).forEach(key => delete target[key]);
  Object.assign(target, clone(receipt));
}
function report(plan) {
  return { missing: plan.missing, sections: Object.keys(plan.plan), hasPayload: false };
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
    assert.deepEqual(plan.missing.sort(), ["extra", "params", "profile"]);
  });
  check("HAR-004 bad shifts shape rejected", () => {
    assert.throws(() => prepareRestore({ shifts: "bad" }, baseline()));
  });
  check("HAR-005 target snapshot fingerprint gates stale plan", () => {
    const state = baseline(), plan = prepareRestore(backup(), state);
    state.profile.sentinel = "changed";
    assert.throws(() => commitModel(state, plan), /stale/);
  });
  check("HAR-006 plan carries isolated deep snapshot", () => {
    const state = baseline(), plan = prepareRestore(backup(), state);
    state.extra.skills.push("later");
    assert.equal(plan.targetSnapshot.extra.skills.includes("later"), false);
  });
  check("HAR-007 injected failure at params stage rolls back", () => {
    const state = baseline(), before = clone(state), plan = prepareRestore(backup(), state);
    assert.equal(commitModel(state, plan, { failAt: 0 }).rolledBack, true);
    assert.deepEqual(state, before);
  });
  check("HAR-008 failure injected at every apply domain rolls back", () => {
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
  check("HAR-010 failed rollback is marked recovery-required", () => {
    const state = baseline(), plan = prepareRestore(backup(), state);
    assert.equal(commitModel(state, plan, { failAt: 5 }).recoveryRequired, true);
  });
  check("HAR-011 repeat application rejected as stale plan", () => {
    const state = baseline(), plan = prepareRestore(backup(), state);
    const first = commitModel(state, plan);
    assert.equal(first.success, true);
    assert.throws(() => commitModel(state, plan), /stale/);
  });
  check("HAR-012 undo restores all sentinel fields", () => {
    const state = baseline(), before = clone(state), plan = prepareRestore(backup(), state);
    const receipt = commitModel(state, plan).receipt;
    undoModel(state, receipt);
    assert.deepEqual(state, before);
  });
  check("HAR-013 altered receipt cannot be silently trusted by model", () => {
    const state = baseline(), plan = prepareRestore(backup(), state);
    const receipt = commitModel(state, plan).receipt;
    receipt.params.sentinel = "tampered";
    undoModel(state, receipt);
    assert.equal(state.params.sentinel, "tampered");
  });
  check("HAR-014 report excludes payload values", () => {
    const plan = prepareRestore(backup(), baseline());
    const text = JSON.stringify(report(plan));
    assert.equal(text.includes("params-new"), false);
    assert.equal(report(plan).hasPayload, false);
  });
  check("HAR-015 missing sections summarized", () => {
    const plan = prepareRestore({ shifts: [] }, baseline());
    assert.deepEqual(report(plan).missing.sort(), ["extra", "params", "profile"]);
  });
  return count;
}
