import test from "node:test";
import assert from "node:assert/strict";
import { calculateOtherWithholdings, buildPayrollWithholdingSummary } from "../src/payroll-withholding-reconciliation.js";

test("subtracts only confirmed itemized deductions from the total", () => {
  const result = calculateOtherWithholdings({
    totalWithholdings: "500,00",
    itemizedWithholdings: [
      { id: "inps-1", fieldKey: "employee_social_security", amount: "135,20", confirmed: true, isWithholding: true },
      { id: "reg-1", fieldKey: "regional_additional_tax", amount: "22,40", confirmed: true, isWithholding: true },
      { id: "pending", fieldKey: "fifth_assignment", amount: "120,00", confirmed: false, isWithholding: true },
      { id: "earning", fieldKey: "custom_withholding", amount: "100,00", confirmed: true, isWithholding: false }
    ]
  });
  assert.deepEqual(result, {
    status: "reconciled",
    total: "500,00",
    itemizedTotal: "157,60",
    residual: "342,40",
    excess: "0,00",
    countedIds: ["inps-1", "reg-1"]
  });
});

test("does not double count a repeated row ID", () => {
  const result = calculateOtherWithholdings({
    totalWithholdings: "200,00",
    itemizedWithholdings: [
      { id: "same", fieldKey: "fifth_assignment", amount: "100,00", confirmed: true, isWithholding: true },
      { id: "same", fieldKey: "fifth_assignment", amount: "100,00", confirmed: true, isWithholding: true }
    ]
  });
  assert.equal(result.itemizedTotal, "100,00");
  assert.equal(result.residual, "100,00");
});

test("flags itemized deductions that exceed the document total", () => {
  const result = calculateOtherWithholdings({
    totalWithholdings: "100,00",
    itemizedWithholdings: [
      { id: "inps", fieldKey: "employee_social_security", amount: "120,00", confirmed: true, isWithholding: true }
    ]
  });
  assert.equal(result.status, "over_itemized");
  assert.equal(result.residual, "0,00");
  assert.equal(result.excess, "20,00");
});

test("uses exact decimal arithmetic for five-place source values", () => {
  const result = calculateOtherWithholdings({
    totalWithholdings: "1.000,12345",
    itemizedWithholdings: [
      { id: "a", fieldKey: "regional_additional_tax", amount: "0,12345", confirmed: true, isWithholding: true }
    ]
  });
  assert.equal(result.residual, "1.000,00");
});

test("returns unavailable when the document total is absent", () => {
  assert.equal(calculateOtherWithholdings({}).status, "unavailable");
});


test("builds the residual from confirmed payroll database rows only", () => {
  const result = buildPayrollWithholdingSummary([
    { id: "total", field_key: "other_withholdings_total", field_value: { candidate: "500,00" }, verification_status: "confirmed" },
    { id: "inps", field_key: "employee_social_security", field_value: { candidate: "135,20" }, verification_status: "confirmed" },
    { id: "regional", field_key: "regional_additional_tax", field_value: "22,40", verification_status: "corrected" },
    { id: "fifth", field_key: "fifth_assignment", field_value: { candidate: "120,00" }, verification_status: "pending" },
    { id: "earn", field_key: "night_pay", field_value: { candidate: "80,00" }, verification_status: "confirmed" }
  ]);
  assert.equal(result.status, "reconciled");
  assert.equal(result.itemizedTotal, "157,60");
  assert.equal(result.residual, "342,40");
  assert.deepEqual(result.countedIds, ["inps", "regional"]);
});

test("does not produce a residual when the total is missing or duplicated", () => {
  assert.equal(buildPayrollWithholdingSummary([]).status, "unavailable");
  assert.equal(buildPayrollWithholdingSummary([
    { id: "a", field_key: "other_withholdings_total", field_value: "100,00", verification_status: "confirmed" },
    { id: "b", field_key: "other_withholdings_total", field_value: "100,00", verification_status: "confirmed" }
  ]).status, "ambiguous_total");
});

test("prefers specific INPS and IRPEF deductions over generic duplicate labels", () => {
  const result = buildPayrollWithholdingSummary([
    { id: "total", field_key: "other_withholdings_total", field_value: "500,00", verification_status: "confirmed" },
    { id: "inps-specific", field_key: "employee_social_security", field_value: "135,20", verification_status: "confirmed" },
    { id: "inps-generic", field_key: "social_security_contributions", field_value: "135,20", verification_status: "confirmed" },
    { id: "irpef-specific", field_key: "irpef_withholding", field_value: "80,00", verification_status: "confirmed" },
    { id: "irpef-net", field_key: "irpef_net", field_value: "80,00", verification_status: "confirmed" }
  ]);
  assert.equal(result.status, "reconciled");
  assert.equal(result.itemizedTotal, "215,20");
  assert.equal(result.residual, "284,80");
  assert.deepEqual(result.countedIds, ["inps-specific", "irpef-specific"]);
});


test("reconciles G4 totals with social contributions, both IRPEF taxes and addizionali separately", () => {
  const result = buildPayrollWithholdingSummary([
    { id: "total", field_key: "other_withholdings_total", field_value: "268,75", verification_status: "confirmed" },
    { id: "social", field_key: "social_security_contributions", field_value: "158,26", verification_status: "confirmed" },
    { id: "irpef", field_key: "irpef_withholding", field_value: "47,09", verification_status: "confirmed" },
    { id: "substitute", field_key: "substitute_tax_withholding", field_value: "12,70", verification_status: "confirmed" },
    { id: "regional", field_key: "regional_additional_tax", field_value: "26,27", verification_status: "confirmed" },
    { id: "municipal", field_key: "municipal_additional_tax", field_value: "10,74", verification_status: "confirmed" },
    { id: "union", field_key: "union_dues", field_value: "0,88", verification_status: "confirmed" }
  ]);
  assert.equal(result.status, "reconciled");
  assert.equal(result.total, "268,75");
  assert.equal(result.itemizedTotal, "255,94");
  assert.equal(result.residual, "12,81");
});
