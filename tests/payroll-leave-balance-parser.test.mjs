import test from "node:test";
import assert from "node:assert/strict";
import { __test } from "../shift-document-reader.js";

test("extracts explicit vacation balances from the payslip", () => {
  const result = __test.parsePayroll(
    "FERIE A.P. 34,25 MATURATE 21,08 GODUTE 15,00 RESIDUE 40,33 ORE"
  );
  assert.deepEqual(result.leave.ferie, {
    opening: 34.25, maturate: 21.08, godute: 15, residue: 40.33, unit: "ore"
  });
});

test("extracts explicit paid-leave balances from the payslip", () => {
  const result = __test.parsePayroll(
    "PERMESSI A.P. 10,00 MATURATI 8,00 GODUTI 2,00 RESIDUI 16,00 ORE"
  );
  assert.deepEqual(result.leave.permessi, {
    opening: 10, maturate: 8, godute: 2, residue: 16, unit: "ore"
  });
});

test("does not invent leave balances when labels or quantities are missing", () => {
  const result = __test.parsePayroll("FERIE E PERMESSI");
  assert.equal(result.leave, null);
});
