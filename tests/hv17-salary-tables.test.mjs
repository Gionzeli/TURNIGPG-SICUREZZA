import test from "node:test";
import assert from "node:assert/strict";
import { getHv17SalaryComponents } from "../src/core/payroll/hv17-salary-tables.mjs";

test("GPG level 4 minimum changes on the scheduled 2026 tranches", () => {
  const april = getHv17SalaryComponents({ section: "gpg", level: "4", date: "2026-09-18" });
  const december = getHv17SalaryComponents({ section: "gpg", level: "4", date: "2026-12-01" });
  assert.equal(april.find(x => x.code === "base_pay").amountCents, 146888);
  assert.equal(december.find(x => x.code === "base_pay").amountCents, 152888);
  assert.equal(april[0].status, "source_verified");
});

test("older competence uses the historical table, not the current minimum", () => {
  const old = getHv17SalaryComponents({ section: "gpg", level: "4", date: "2026-03-31" });
  assert.equal(old[0].amountCents, 141888);
  const april = getHv17SalaryComponents({ section: "gpg", level: "4", date: "2026-04-01" });
  assert.equal(april[0].amountCents, 146888);
});

test("security and portierato use the distinct A-E table", () => {
  const security = getHv17SalaryComponents({ section: "security", level: "D", date: "2026-12-01" });
  const portierato = getHv17SalaryComponents({ section: "portierato", level: "D", date: "2026-12-01" });
  assert.equal(security[0].amountCents, 130000);
  assert.equal(portierato[0].amountCents, 130000);
  const securityDecember2025 = getHv17SalaryComponents({ section: "security", level: "D", date: "2025-12-01" });
  const fiduciaryDecember2025 = getHv17SalaryComponents({ section: "portierato", level: "D", date: "2025-12-01" });
  assert.equal(securityDecember2025.find(x => x.code === "base_pay").amountCents, 126286);
  assert.equal(fiduciaryDecember2025.find(x => x.code === "base_pay").amountCents, 126286);
  assert.equal(getHv17SalaryComponents({ section: "security", level: "4", date: "2026-12-01" }).length, 0);
});

test("seniority steps are calculated only when an explicit count is provided", () => {
  const none = getHv17SalaryComponents({ section: "gpg", level: "4", date: "2026-09-01" });
  const four = getHv17SalaryComponents({ section: "gpg", level: "4", date: "2026-09-01", senioritySteps: 4 });
  assert.equal(none.find(x => x.code === "seniority_step").status, "pending_verification");
  assert.equal(none.find(x => x.code === "fixed_allowance").status, "pending_verification");
  assert.equal(four.find(x => x.code === "seniority_step").amountCents, 8452);
});


test("security and fiduciary seniority steps use their own six-triennial values", () => {
  const security = getHv17SalaryComponents({ section: "security", level: "D", date: "2026-12-01", senioritySteps: 2 });
  const fiduciary = getHv17SalaryComponents({ section: "portierato", level: "D", date: "2026-12-01", senioritySteps: 2 });
  assert.equal(security.find(x => x.code === "seniority_step").amountCents, 3000);
  assert.equal(fiduciary.find(x => x.code === "seniority_step").amountCents, 3000);
});

test("conditional additional EDR is never assumed without employer fund status", () => {
  const unknown = getHv17SalaryComponents({ section: "gpg", level: "4", date: "2026-12-01" });
  const unpaid = getHv17SalaryComponents({ section: "gpg", level: "4", date: "2026-12-01", fasivContributionStatus: false });
  const paid = getHv17SalaryComponents({ section: "gpg", level: "4", date: "2026-12-01", fasivContributionStatus: true });
  assert.equal(unknown.find(x => x.code === "fixed_allowance").status, "pending_verification");
  assert.equal(unpaid.find(x => x.code === "fixed_allowance").amountCents, 3000);
  assert.equal(paid.find(x => x.code === "fixed_allowance").amountCents, 0);
});

test("unknown levels and invalid dates never create a guessed salary", () => {
  assert.equal(getHv17SalaryComponents({ section: "gpg", level: "X", date: "2026-12-01" }).length, 0);
  assert.throws(() => getHv17SalaryComponents({ section: "gpg", level: "4", date: "2026-02-30" }), /date/);
});
