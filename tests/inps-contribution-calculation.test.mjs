import test from "node:test";
import assert from "node:assert/strict";
import { calculateInpsContributions, INPS_LIMITS_2026 } from "../src/core/payroll/inps-contribution-calculation.mjs";

const profile = {
  status: "source_verified", validFrom: "2026-01-01", validTo: "2026-12-31",
  source: "Profilo UniEmens aziendale verificato",
  rates: [{ code: "IVS", label: "IVS", employeeRate: 0.0919, employerRate: 0.2381 }]
};

test("INPS calculation keeps employee and employer shares separate", () => {
  const result = calculateInpsContributions({ taxableBase: 2000, competenceDate: "2026-06-01", profile, yearToDateContributionBase: 0 });
  assert.equal(result.status, "calculated");
  assert.equal(result.employeeTotal, 183.8);
  assert.equal(result.employerTotal, 476.2);
  assert.equal(result.combinedTotal, 660);
  assert.equal(result.additionalEmployeeAmount, 0);
});

test("missing employer profile blocks invented contribution rates", () => {
  const result = calculateInpsContributions({ taxableBase: 2000, competenceDate: "2026-06-01" });
  assert.equal(result.status, "incomplete");
  assert.equal(result.employeeTotal, null);
  assert.ok(result.reasons.includes("employer_specific_inps_profile_not_verified"));
  assert.ok(result.reasons.includes("year_to_date_contribution_base_required_for_2026_annual_ceiling"));
});

test("profile validity is checked against competence date", () => {
  const result = calculateInpsContributions({ taxableBase: 2000, competenceDate: "2025-12-01", profile, yearToDateContributionBase: 0 });
  assert.ok(result.reasons.includes("inps_profile_not_valid_for_competence_date"));
});

test("2026 INPS limits are explicit and dated", () => {
  assert.equal(INPS_LIMITS_2026.dailyMinimumCents, 5813);
  assert.equal(INPS_LIMITS_2026.annualContributionMaximumCents, 12229500);
  assert.equal(INPS_LIMITS_2026.additionalEmployeeRateThresholdCents, 5622400);
});
