import test from "node:test";
import assert from "node:assert/strict";
import { calculateOtherWithholdings } from "../src/payroll-withholding-reconciliation.js";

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
