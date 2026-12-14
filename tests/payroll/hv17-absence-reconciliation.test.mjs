import test from "node:test";
import assert from "node:assert/strict";
import { reconcileHv17Absences } from "../../src/payroll/hv17-absence-reconciliation.js";

function input({ shifts = [], attendance = null, leave = null } = {}) {
  return {
    shiftResult: { shifts },
    payrollResult: { payroll_items: [], attendance, leave }
  };
}

test("matches explicit vacation days between shift PDF and payroll attendance", () => {
  const result = reconcileHv17Absences(input({
    shifts: [{ date: "2026-12-03", type: "ferie", post: "" }],
    attendance: {
      days: [{ date: "2026-12-03", ordinary_hours: null, overtime_hours: null, ferie_hours: 7, codes: ["FE"] }]
    },
    leave: { ferie: { maturate: 18, godute: 3, residue: 15 }, permessi: { maturate: null, godute: null, residue: null } }
  }));
  assert.equal(result.dailyComparison[0].status, "match");
  assert.equal(result.discrepancies.length, 0);
  assert.equal(result.leaveBalances.ferie.accrued, 18);
  assert.equal(result.leaveBalances.ferie.balanceFormulaChecked, false);
  assert.equal(result.leaveBalances.permessi.accrued, null);
  assert.equal(result.hoursConversionPerformed, false);
});

test("flags absence present in shifts but absent from payroll attendance", () => {
  const result = reconcileHv17Absences(input({
    shifts: [{ date: "2026-12-04", type: "permesso", post: "" }],
    attendance: { days: [{ date: "2026-12-04", codes: [], ferie_hours: null }] }
  }));
  assert.equal(result.discrepancies[0].status, "missing-from-payroll");
});

test("flags absence present in payroll but absent from shift PDF", () => {
  const result = reconcileHv17Absences(input({
    shifts: [],
    attendance: { days: [{ date: "2026-12-05", codes: ["MAL"], ferie_hours: null }] }
  }));
  assert.equal(result.discrepancies[0].category, "malattia");
  assert.equal(result.discrepancies[0].status, "missing-from-shifts");
});

test("does not interpret missing attendance calendar as zero absences", () => {
  const result = reconcileHv17Absences(input({
    shifts: [{ date: "2026-12-06", type: "ferie", post: "" }]
  }));
  assert.equal(result.comparisonComplete, false);
  assert.equal(result.dailyComparison.length, 1);
  assert.equal(result.dailyComparison[0].status, "missing-from-payroll");
  assert.ok(result.warnings.some(x => x.reason.includes("calendario presenze")));
});

test("preserves rest days separately and rejects malformed rows without dropping evidence", () => {
  const result = reconcileHv17Absences(input({
    shifts: [
      { date: "2026-12-07", type: "riposo", post: "" },
      { date: "bad-date", type: "ferie", post: "" },
      { date: "2026-12-08", type: "permesso speciale", post: "" }
    ],
    attendance: { days: [] }
  }));
  assert.equal(result.shiftAbsences.length, 1);
  assert.equal(result.shiftAbsences[0].category, "riposo");
  assert.equal(result.warnings.length >= 2, true);
});

test("validates the protected reader output contract", () => {
  assert.throws(() => reconcileHv17Absences({ shiftResult: {}, payrollResult: { payroll_items: [] } }), /lettore turni/);
  assert.throws(() => reconcileHv17Absences({ shiftResult: { shifts: [] }, payrollResult: {} }), /lettore cedolino/);
});


test("keeps compensatory rest distinct from ordinary rest", () => {
  const result = reconcileHv17Absences(input({
    shifts: [{ date: "2026-12-09", type: "riposo_compensativo", post: "" }],
    attendance: { days: [{ date: "2026-12-09", codes: [], ferie_hours: null }] }
  }));
  assert.equal(result.shiftAbsences[0].category, "riposo_compensativo");
  assert.equal(result.dailyComparison[0].status, "missing-from-payroll");
  assert.equal(result.warnings.some(x => x.reason.includes("non riconosciuta")), false);
});

test("recognizes protected payroll reader absence codes without treating overtime as absence", () => {
  const result = reconcileHv17Absences(input({
    attendance: {
      days: [
        { date: "2026-12-10", codes: ["PE", "ROL"], ferie_hours: null },
        { date: "2026-12-11", codes: ["ST"], ferie_hours: null }
      ]
    }
  }));
  assert.equal(result.payrollAbsences.length, 2);
  assert.deepEqual(result.payrollAbsences.map(row => row.category), ["permessi", "rol"]);
  assert.deepEqual(result.dailyComparison.map(row => row.date), ["2026-12-10", "2026-12-10"]);
});


test("compares explicit compensatory rest and ordinary rest separately from leave balances", () => {
  const result = reconcileHv17Absences(input({
    shifts: [
      { date: "2026-12-12", type: "riposo_compensativo" },
      { date: "2026-12-13", type: "riposo" }
    ],
    attendance: { days: [
      { date: "2026-12-12", absence_type: "riposo_compensativo", codes: [] },
      { date: "2026-12-13", type: "riposo", codes: [] }
    ] }
  }));
  assert.deepEqual(result.dailyComparison.map(row => row.status), ["match", "match"]);
  assert.equal(result.leaveBalances.ferie, undefined);
});

test("duplicate absence rows are not misreported as a missing payroll absence", () => {
  const result = reconcileHv17Absences(input({
    shifts: [
      { date: "2026-12-14", type: "ferie" },
      { date: "2026-12-14", type: "ferie" }
    ],
    attendance: { days: [{ date: "2026-12-14", codes: ["FE"], ferie_hours: 7 }] }
  }));
  assert.equal(result.dailyComparison[0].status, "match");
  assert.equal(result.duplicateEvidence.length, 1);
  assert.equal(result.comparisonComplete, false);
  assert.ok(result.warnings.some(item => item.reason.includes("duplicat")));
});


test("exposes G4 balance formula status in the monthly absence review", () => {
  const result = reconcileHv17Absences(input({
    attendance: { days: [] },
    leave: {
      ferie: {
        apertura: 10, maturate: 5, godute: 3, residue: 15,
        unit: "reader-unit-unverified",
        balanceFormulaChecked: true,
        balanceFormulaStatus: "mismatch"
      },
      permessi: {
        apertura: null, maturate: 4, godute: null, residue: 4,
        balanceFormulaChecked: false,
        balanceFormulaStatus: "not-checkable-incomplete-values"
      }
    }
  }));
  assert.equal(result.leaveBalances.ferie.balanceFormulaStatus, "mismatch");
  assert.equal(result.leaveBalances.permessi.balanceFormulaStatus, "not-checkable-incomplete-values");
  assert.ok(result.warnings.some(item => item.formulaMismatches?.includes("ferie")));
});

test("reconciles explicitly labeled protected leave and injury causals without inferring pay treatment", () => {
  const result = reconcileHv17Absences({
    shiftResult: {
      shifts: [
        { date: "2026-12-02", type: "Legge 104" },
        { date: "2026-12-03", type: "congedo parentale" },
        { date: "2026-12-04", type: "infortunio sul lavoro" }
      ]
    },
    payrollResult: {
      payroll_items: [],
      attendance: {
        days: [
          { date: "2026-12-02", absence_type: "104" },
          { date: "2026-12-03", absence_type: "parentale" },
          { date: "2026-12-04", absence_type: "infortunio" }
        ]
      }
    }
  });
  assert.deepEqual(result.dailyComparison.map(row => row.category), [
    "legge_104", "congedo_parentale", "infortunio"
  ]);
  assert.equal(result.dailyComparison.every(row => row.status === "match"), true);
  assert.equal(result.monetaryCalculationPerformed, false);
});


test("reconciles monthly vacation usage only when attendance quantity and balance unit are explicit", () => {
  const result = reconcileHv17Absences(input({
    attendance: {
      days: [
        { date: "2026-12-01", codes: ["FE"], ferie_days: 1 },
        { date: "2026-12-02", codes: ["FE"], ferie_days: 1 }
      ]
    },
    leave: {
      ferie: { apertura: 4, maturate: 2, godute: 2, residue: 4, unit: "days" }
    }
  }));
  const ferie = result.leaveMovementComparison.find(row => row.category === "ferie");
  assert.equal(ferie.status, "match");
  assert.equal(ferie.balanceUsed, 2);
  assert.equal(ferie.recordedUsed, 2);
  assert.equal(ferie.difference, 0);
});

test("does not convert attendance days into hours or assume an unknown balance unit", () => {
  const result = reconcileHv17Absences(input({
    attendance: {
      days: [{ date: "2026-12-01", codes: ["FE"], ferie_days: 1 }]
    },
    leave: {
      ferie: { apertura: 20, maturate: 2, godute: 8, residue: 14, unit: "reader-unit-unverified" }
    }
  }));
  const ferie = result.leaveMovementComparison.find(row => row.category === "ferie");
  assert.equal(ferie.status, "balance-unit-unverified");
  assert.equal(ferie.recordedUsed, null);
  assert.equal(ferie.difference, null);
});


test("reconciles ROL independently from ordinary permissions and their monthly balance", () => {
  const result = reconcileHv17Absences(input({
    shifts: [{ date: "2026-12-15", type: "ROL" }],
    attendance: {
      days: [{ date: "2026-12-15", codes: ["ROL"], rol_days: 2 }]
    },
    leave: {
      rol: { apertura: 4, maturate: 2, godute: 2, residue: 4, unit: "days" }
    }
  }));
  assert.equal(result.dailyComparison.length, 1);
  assert.equal(result.dailyComparison[0].category, "rol");
  assert.equal(result.dailyComparison[0].status, "match");
  const rol = result.leaveMovementComparison.find(row => row.category === "rol");
  assert.equal(rol.status, "match");
  assert.equal(rol.recordedUsed, 2);
  assert.equal(rol.balanceUsed, 2);
});
