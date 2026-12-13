import test from "node:test";
import assert from "node:assert/strict";
import { extractSecurpolLeaveBalancesFromPages } from "../../src/payroll/securpol-leave-balance-extractor.js";

const header = "                                                                                                                                                                             Residuo AP                 Maturato                                  Goduto                       Saldo";
const row = "                                                                                                                       Ferie                                                 34,25000                   17,25000                                  13,00000                     38,50000        GG.";

test("extracts Securpol vacation balances and validates the printed arithmetic", () => {
  const result = extractSecurpolLeaveBalancesFromPages([{ pageNumber: 3, text: header + "\n" + row }]);
  assert.equal(result.status, "extracted");
  assert.equal(result.pageNumber, 3);
  assert.equal(result.balances.ferie.opening, 34.25);
  assert.equal(result.balances.ferie.accrued, 17.25);
  assert.equal(result.balances.ferie.used, 13);
  assert.equal(result.balances.ferie.residual, 38.5);
  assert.equal(result.balances.ferie.unit, "days");
  assert.equal(result.balances.ferie.balanceFormulaStatus, "match");
  assert.equal(result.leave.ferie.maturate, 17.25);
});

test("flags a printed Securpol balance formula mismatch without correcting it", () => {
  const result = extractSecurpolLeaveBalancesFromPages([header + "\n" + row.replace("38,50000", "39,00000")]);
  assert.equal(result.status, "extracted");
  assert.equal(result.balances.ferie.residual, 39);
  assert.equal(result.balances.ferie.balanceFormulaStatus, "mismatch");
});

test("rejects ambiguous or missing Securpol balance grids", () => {
  assert.equal(extractSecurpolLeaveBalancesFromPages(["ordinary text"]).status, "not-found");
  assert.equal(extractSecurpolLeaveBalancesFromPages([]).status, "not-provided");
  assert.equal(extractSecurpolLeaveBalancesFromPages([header + "\n" + row, header + "\n" + row]).status, "ambiguous");
  assert.equal(extractSecurpolLeaveBalancesFromPages([header + "\nFerie                 34,25 17,25 13,00 GG"]).status, "ambiguous");
});
