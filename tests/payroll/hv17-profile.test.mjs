import test from "node:test";
import assert from "node:assert/strict";
import { normalizeHv17EmploymentProfile } from "../../src/payroll/hv17-profile.js";

const validGpg = {
  section: "private-security",
  level: "4",
  role: "Guardia particolare giurata",
  employmentType: "full-time",
  scheduleType: "6+1+1",
  weeklyContractMinutes: 2400,
  effectiveDate: "2026-12-01",
  seniorityStartDate: "2020-03-15",
  edrStatus: "fund-paid",
  province: "BA",
  municipality: "Bari"
};

test("normalizes a complete GPG profile without inferring the contract section", () => {
  const profile = normalizeHv17EmploymentProfile(validGpg);
  assert.equal(profile.ccnl, "HV17");
  assert.equal(profile.level, "4");
  assert.equal(profile.partTimeRatio, 1);
  assert.equal(profile.dailyOrdinaryMinutes, 435);
  assert.equal(profile.warnings.length, 0);
});

test("portierato under security services requires a compatible level and schedule", () => {
  const profile = normalizeHv17EmploymentProfile({
    ...validGpg,
    section: "security-services",
    level: "D",
    role: "Portierato",
    scheduleType: "weekly40"
  });
  assert.equal(profile.section, "security-services");
  assert.equal(profile.level, "D");
});

test("rejects a GPG level in the services section", () => {
  assert.throws(() => normalizeHv17EmploymentProfile({
    ...validGpg,
    section: "security-services",
    level: "4",
    scheduleType: "weekly40"
  }), /Livello non valido/);
});

test("part-time profile requires an explicit valid ratio", () => {
  assert.throws(() => normalizeHv17EmploymentProfile({
    ...validGpg,
    employmentType: "part-time"
  }), /Percentuale part-time non valida/);
  const profile = normalizeHv17EmploymentProfile({
    ...validGpg,
    employmentType: "part-time",
    partTimeRatio: 0.5
  });
  assert.equal(profile.partTimeRatio, 0.5);
});

test("flags missing municipality/province and unresolved EDR condition", () => {
  const profile = normalizeHv17EmploymentProfile({
    ...validGpg,
    province: "",
    municipality: "",
    edrStatus: "unknown"
  });
  assert.equal(profile.warnings.length, 2);
});

test("rejects impossible effective dates", () => {
  assert.throws(() => normalizeHv17EmploymentProfile({
    ...validGpg,
    effectiveDate: "2026-02-30"
  }), /effectiveDate non valida/);
});
