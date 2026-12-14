import test from "node:test";
import assert from "node:assert/strict";
import { extractG4LeaveBalancesFromPages } from "../../src/payroll/g4-leave-balance-extractor.js";

const header = "                                                                                                FERIE A.P.            FERIE MAT.      FERIE GOD.            FERIE RES.         PERMESSI A.P.       PERMESSI MAT.     PERMESSI GOD.     PERMESSI RES.      ROL A.P.            ROL MAT.             ROL. GOD.           ROL. RES.";
const values = "                                                                                                                          16,51                8,56                7,95                              36,00                                 36,00";

test("extracts G4 leave balances by printed column positions and preserves blanks", () => {
  const result = extractG4LeaveBalancesFromPages(["page 1", header + "\n\n" + values]);
  assert.equal(result.status, "extracted");
  assert.equal(result.pageNumber, 2);
  assert.equal(result.balances.ferie.accrued, 16.51);
  assert.equal(result.balances.ferie.used, 8.56);
  assert.equal(result.balances.ferie.residual, 7.95);
  assert.equal(result.balances.permessi.accrued, 36);
  assert.equal(result.balances.permessi.residual, 36);
  assert.equal(result.balances.permessi.used, null);
  assert.equal(result.balances.rol.accrued, null);
  assert.equal(result.unit, "reader-unit-unverified");
});

test("rejects multiple G4 leave grids instead of choosing one", () => {
  const result = extractG4LeaveBalancesFromPages([header + "\n" + values, header + "\n" + values]);
  assert.equal(result.status, "ambiguous");
});

test("does not infer leave balances when the G4 grid is absent", () => {
  assert.equal(extractG4LeaveBalancesFromPages(["ordinary payroll text"]).status, "not-found");
  assert.equal(extractG4LeaveBalancesFromPages([]).status, "not-provided");
});

test("rejects values that cannot be mapped to a unique G4 balance column", () => {
  const result = extractG4LeaveBalancesFromPages([header + "\n" + "1,00 2,00 3,00 4,00 5,00 6,00 7,00 8,00 9,00 10,00 11,00 12,00 13,00"]);
  assert.equal(result.status, "ambiguous");
});


test("checks G4 monthly balance arithmetic only when all four printed columns are explicit", () => {
  const completeHeader = "FERIE A.P.     FERIE MAT.     FERIE GOD.     FERIE RES.     PERMESSI A.P.     PERMESSI MAT.     PERMESSI GOD.     PERMESSI RES.     ROL A.P.     ROL MAT.     ROL. GOD.     ROL. RES.";
  const completeValues = "10,00          5,00           3,00           12,00          0,00               4,00                1,00                3,00";
  const result = extractG4LeaveBalancesFromPages([completeHeader + "\\n" + completeValues]);
  assert.equal(result.status, "extracted");
  assert.equal(result.balances.ferie.balanceFormulaChecked, true);
  assert.equal(result.balances.ferie.balanceFormulaStatus, "match");
  assert.equal(result.balances.permessi.balanceFormulaStatus, "match");
  assert.equal(result.balances.rol.balanceFormulaStatus, "not-checkable-incomplete-values");
});

test("flags G4 monthly balance arithmetic mismatch without changing printed values", () => {
  const completeHeader = "FERIE A.P.     FERIE MAT.     FERIE GOD.     FERIE RES.     PERMESSI A.P.     PERMESSI MAT.     PERMESSI GOD.     PERMESSI RES.     ROL A.P.     ROL MAT.     ROL. GOD.     ROL. RES.";
  const completeValues = "10,00          5,00           3,00           15,00";
  const result = extractG4LeaveBalancesFromPages([completeHeader + "\\n" + completeValues]);
  assert.equal(result.status, "extracted");
  assert.equal(result.balances.ferie.residual, 15);
  assert.equal(result.balances.ferie.balanceFormulaChecked, true);
  assert.equal(result.balances.ferie.balanceFormulaStatus, "mismatch");
});
