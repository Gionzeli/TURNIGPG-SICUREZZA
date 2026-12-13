import test from "node:test";
import assert from "node:assert/strict";
import { adaptHv17ReaderResults } from "../../src/payroll/hv17-reader-adapter.js";

function inputs({ shifts = [], payroll_items = [], profile = {} } = {}, weeklyRestDates = []) {
  return {
    shiftResult: { shifts },
    payrollResult: { payroll_items, profile },
    weeklyRestDates
  };
}

test("adapts split shift posts without merging times or locations", () => {
  const result = adaptHv17ReaderResults(inputs({
    shifts: [
      { date: "2026-12-01", type: "turno", post: "RONDA", start_time: "06:00", end_time: "14:00", hours: 8 },
      { date: "2026-12-01", type: "turno", post: "ENNIO", start_time: "14:00", end_time: "18:00", hours: 4 }
    ]
  }));
  assert.equal(result.shifts.length, 2);
  assert.deepEqual(result.shifts.map(x => x.post), ["RONDA", "ENNIO"]);
  assert.deepEqual(result.shifts.map(x => x.durationMinutes), [480, 240]);
});

test("uses only explicitly supplied weekly-rest dates and keeps absence rows separate", () => {
  const result = adaptHv17ReaderResults(inputs({
    shifts: [
      { date: "2026-12-06", type: "turno", post: "RONDA", start_time: "06:00", end_time: "14:00" },
      { date: "2026-12-07", type: "riposo", post: "", start_time: "", end_time: "", hours: 0 },
      { date: "2026-12-08", type: "ferie", post: "", start_time: "", end_time: "", hours: 0 }
    ]
  }, ["2026-12-06"]));
  assert.equal(result.shifts[0].kind, "rest");
  assert.deepEqual(result.absences.map(x => x.type), ["riposo", "ferie"]);
});

test("recognizes national holiday and Sunday independently, and keeps 4 November separate", () => {
  const result = adaptHv17ReaderResults(inputs({
    shifts: [
      { date: "2027-08-15", type: "turno", post: "POSTO FISSO", start_time: "06:00", end_time: "14:00" },
      { date: "2026-11-04", type: "turno", post: "RONDA", start_time: "06:00", end_time: "14:00" }
    ]
  }));
  assert.equal(result.shifts[0].kind, "holiday");
  assert.equal(result.shifts[0].isSunday, true);
  assert.equal(result.shifts[1].kind, "ordinary");
  assert.equal(result.shifts[1].fourthNovemberContractLeave, true);
  assert.ok(result.warnings.some(x => String(x.reason).includes("4 novembre")));
});

test("flags a weekly rest coinciding with a public holiday for manual review", () => {
  const result = adaptHv17ReaderResults(inputs({
    shifts: [{ date: "2026-12-25", type: "turno", post: "RONDA", start_time: "06:00", end_time: "14:00" }]
  }, ["2026-12-25"]));
  assert.equal(result.shifts[0].kind, "rest");
  assert.equal(result.shifts[0].manualReview, true);
  assert.ok(result.warnings.some(x => String(x.reason).includes("coincide")));
});

test("G4 sample payroll labels remain conservative: days are not converted into hours", () => {
  const result = adaptHv17ReaderResults(inputs({ profile: { company: "G4 VIGILANZA" }, payroll_items: [
    { code: "8002", label: "LAVORO ORDINARIO (giorni)", competence: 1296.43, evidence: "8002 LAVORO ORDINARIO (giorni) 22,00 58,92864 1.296,43" },
    { code: "8016", label: "STRAOR. DOMEN./FEST. 50%", competence: 44.96, evidence: "8016 STRAOR. DOMEN./FEST. 50% 4,00 11,24072 44,96" },
    { code: "8034", label: "LAV.DOMEN. solo magg. 15%", competence: 35.97, evidence: "8034 LAV.DOMEN. solo magg. 15% 32,00 1,12407 35,97" },
    { code: "8019", label: "LAV. STRAORD. NOTT.35%", competence: 80.93, evidence: "8019 LAV. STRAORD. NOTT.35% 8,00 10,11665 80,93" },
    { code: "866", label: "INDENNITA' SESTO GIORNO", competence: 17.68, evidence: "866 INDENNITA' SESTO GIORNO 3,00 5,89286 17,68" }
  ] }));
  assert.equal(result.payrollLines[0].category, "ordinary");
  assert.equal(result.payrollLines[0].quantityCandidate, 22);
  assert.equal(result.payrollLines[0].quantityUnit, "days");
  assert.equal(result.payrollLines[0].hours, null);
  assert.equal(result.payrollLines[1].category, null);
  assert.equal(result.payrollLines[2].category, "sunday");
  assert.equal(result.payrollLines[2].quantityUnit, "hours");
  assert.equal(result.payrollLines[2].hours, 32);
  assert.equal(result.payrollLines[2].quantityUnitSource, "G4-layout-sample-v1");
  assert.equal(result.payrollLines[3].category, "night");
  assert.equal(result.payrollLines[3].quantityUnit, "hours");
  assert.equal(result.payrollLines[3].hours, 8);
  assert.equal(result.payrollLines[4].category, null);
  assert.equal(result.payrollLines[4].quantityUnit, "days");
  assert.equal(result.comparisonReady, false);
  assert.equal(result.monetaryComparisonPerformed, false);
});

test("preserves unknown payroll lines instead of dropping or guessing them", () => {
  const result = adaptHv17ReaderResults(inputs({ payroll_items: [
    { code: "X99", label: "VOCE NON RICONOSCIUTA", competence: 12.34, evidence: "X99 VOCE NON RICONOSCIUTA 12,34" }
  ] }));
  assert.equal(result.unknownPayrollItems.length, 1);
  assert.equal(result.unknownPayrollItems[0].label, "VOCE NON RICONOSCIUTA");
  assert.equal(result.unknownPayrollItems[0].amount, 12.34);
});


test("does not mark comparison ready when a shift is incomplete or rest overlaps a holiday", () => {
  const validPayroll = [{
    code: "H01",
    label: "LAVORO ORDINARIO ORE",
    competence: 100,
    evidence: "H01 LAVORO ORDINARIO ORE 8,00 12,50 100,00"
  }];
  const overlap = adaptHv17ReaderResults(inputs({
    shifts: [{ date: "2026-12-25", type: "turno", post: "RONDA", start_time: "06:00", end_time: "14:00" }],
    payroll_items: validPayroll
  }, ["2026-12-25"]));
  assert.equal(overlap.comparisonReady, false);
  const incomplete = adaptHv17ReaderResults(inputs({
    shifts: [{ date: "2026-12-01", type: "turno", post: "", start_time: "06:00", end_time: "14:00" }],
    payroll_items: validPayroll
  }));
  assert.equal(incomplete.comparisonReady, false);
});

test("rejects malformed reader payloads and incomplete shifts without deleting the source", () => {
  assert.throws(() => adaptHv17ReaderResults({ shiftResult: {}, payrollResult: { payroll_items: [] } }), /lettore turni/);
  const result = adaptHv17ReaderResults(inputs({
    shifts: [{ date: "2026-12-01", type: "turno", post: "", start_time: "06:00", end_time: "14:00" }]
  }));
  assert.equal(result.shifts.length, 0);
  assert.equal(result.warnings[0].reason.includes("incompleto"), true);
});


test("parses payroll amounts in Italian and decimal-point formats without changing numeric values", () => {
  const result = adaptHv17ReaderResults(inputs({ payroll_items: [
    { code: "A1", label: "RIMBORSO", competence: "1.234,56", evidence: "A1 RIMBORSO 1.234,56" },
    { code: "A2", label: "RIMBORSO", competence: "1234.56", evidence: "A2 RIMBORSO 1.234,56" },
    { code: "A3", label: "RIMBORSO", competence: 1234.56, evidence: "A3 RIMBORSO 1.234,56" },
    { code: "A4", label: "RIMBORSO", competence: "dato-non-numerico", evidence: "A4 RIMBORSO" }
  ] }));
  assert.deepEqual(result.payrollLines.map(x => x.amount), [1234.56, 1234.56, 1234.56, null]);
  assert.deepEqual(result.payrollLines.map(x => x.amountParseStatus), ["parsed", "parsed", "parsed", "unparsed"]);
});

test("G4 code mappings do not leak to Securpol or mismatched G4 descriptions", () => {
  const securpol = adaptHv17ReaderResults(inputs({
    profile: { company: "SECURPOL" },
    payroll_items: [{ code: "8034", label: "LAV.DOMEN. solo magg. 15%", competence: 35.97,
      evidence: "8034 LAV.DOMEN. solo magg. 15% 32,00 1,12407 35,97" }]
  }));
  assert.equal(securpol.payrollLines[0].category, "sunday");
  assert.equal(securpol.payrollLines[0].quantityUnit, "unknown");
  assert.equal(securpol.payrollLines[0].hours, null);

  const mismatch = adaptHv17ReaderResults(inputs({
    profile: { company: "G4 VIGILANZA" },
    payroll_items: [{ code: "8034", label: "INDENNITA' NON VERIFICATA", competence: 35.97,
      evidence: "8034 INDENNITA' NON VERIFICATA 32,00 1,12407 35,97" }]
  }));
  assert.equal(mismatch.payrollLines[0].quantityUnit, "unknown");
  assert.equal(mismatch.payrollLines[0].hours, null);
});
