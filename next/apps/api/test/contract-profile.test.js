import test from "node:test";
import assert from "node:assert/strict";
import { resolveContractProfile, validateContractProfiles } from "../src/contract-profile.js";

const profile = {
  contractId: "example-security-contract",
  name: "Profilo dimostrativo vigilanza",
  version: "2026-A",
  effectiveFrom: "2026-01-01",
  effectiveTo: "2026-12-31",
  source: { title: "Documento contrattuale verificato", reference: "Articolo e pagina da verificare" },
  levels: [{ code: "LIV-A", label: "Livello dimostrativo" }],
  premiums: [{ code: "night", factor: "1.25", sourceReference: "Articolo 10, comma 2" }]
};

test("resolves the only profile effective on the requested date", () => {
  const result = resolveContractProfile([profile], {
    contractId: profile.contractId, date: "2026-09-30"
  });
  assert.equal(result.status, "resolved");
  assert.equal(result.profile.version, "2026-A");
});

test("does not guess a profile outside its validity interval", () => {
  const result = resolveContractProfile([profile], {
    contractId: profile.contractId, date: "2027-01-01"
  });
  assert.deepEqual(result, { status: "unresolved", reason: "no_profile_for_period" });
});

test("rejects overlapping versions of the same contract", () => {
  assert.throws(() => validateContractProfiles([
    profile,
    { ...profile, version: "2026-B", effectiveFrom: "2026-06-01", effectiveTo: null }
  ]), /sovrapposti/);
});

test("requires explicit documentary source for contract rules", () => {
  assert.throws(() => validateContractProfiles([
    { ...profile, source: { title: "Documento" } }
  ]), /Riferimento alla fonte/);
  assert.throws(() => validateContractProfiles([
    { ...profile, premiums: [{ code: "night", factor: "1.25" }] }
  ]), /Riferimento fonte/);
});

test("rejects invalid date ranges and unverified numeric factors", () => {
  assert.throws(() => validateContractProfiles([
    { ...profile, effectiveFrom: "2026-02-30" }
  ]), /Data iniziale/);
  assert.throws(() => validateContractProfiles([
    { ...profile, premiums: [{ code: "night", factor: "25%", sourceReference: "Art. 1" }] }
  ]), /Coefficiente/);
});
