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


test("maps the documented Securpol Zucchetti sample by exact company, code and description", () => {
  const rows = [
    { code: "Z00001", label: "Retribuzione", competence: "896,19", evidence: "Z00001 Retribuzione 59,74615 15,00000 GG 896,19" },
    { code: "Z00250", label: "Ferie godute", competence: "657,21", evidence: "Z00250 Ferie godute 59,74615 11,00000 GG 657,21" },
    { code: "Z40030", label: "Straordinario 30%", competence: "472,75", evidence: "Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75" },
    { code: "000293", label: "IND.LAV.DOMENICA", competence: "11,36", evidence: "000293 IND.LAV.DOMENICA 0,71000 16,00000 ORE 11,36" },
    { code: "001226", label: "Buoni pasto CIT BARI BAT", benefit: "68,77", evidence: "001226 Buoni pasto CIT BARI BAT 5,29000 13,00000 GG (68,77)" },
    { code: "001367", label: "RIPOSI NON GODUTI 40%", competence: "167,29", evidence: "001367 RIPOSI NON GODUTI 40% 83,64462 2,00000 GG 167,29" },
    { code: "004095", label: "PIANT.FISSO DIURNO", competence: "4,55", evidence: "004095 PIANT.FISSO DIURNO 0,65000 7,00000 GG 4,55" },
    { code: "004096", label: "IND.LAV.NOTT. (SNPF)", competence: "25,08", evidence: "004096 IND.LAV.NOTT. (SNPF) 4,18000 6,00000 GG 25,08" },
    { code: "400033", label: "Cessione salari", withholding: "64,00", evidence: "400033 Cessione salari Residuo 5.184,00 64,00" },
    { code: "ZP9960", label: "Arrotond. mese pr.", competence: "0,71", evidence: "ZP9960 Arrotond. mese pr. 0,71" },
    { code: "ZPS000", label: "Trattenuta sindacale", withholding: "14,69", evidence: "ZPS000 Trattenuta sindacale 1,00000 14,69" },
    { code: "000729", label: "Fondo assistenza sanitaria", benefit: "10,00", evidence: "000729 Fondo assistenza sanitaria C/Ditta (10,00)" },
    { code: "Z00000", label: "Contributo IVS", withholding: "205,31", evidence: "Z00000 Contributo IVS 2.234,00 9,19000% 205,31" },
    { code: "F02000", label: "Imponibile IRPEF", tax_base: "1.993,82", evidence: "F02000 Imponibile IRPEF 1.993,82" },
    { code: "F02010", label: "IRPEF lorda", competence: "458,58", evidence: "F02010 IRPEF lorda 458,58" },
    { code: "F02500", label: "Detrazioni lav.dip.", competence: "140,68", evidence: "F02500 Detrazioni lav.dip. 140,68" },
    { code: "F02801", label: "Ulteriore detrazione L.207/24", competence: "82,19", evidence: "F02801 Ulteriore detrazione L.207/24 82,19" },
    { code: "F03020", label: "Ritenute IRPEF", withholding: "235,71", evidence: "F03020 Ritenute IRPEF 235,71" },
    { code: "F03321", label: "Imponibile magg/ind. L.199/25 c10", tax_base: "22,63", evidence: "F03321 Imponibile magg/ind. L.199/25 c10 22,63" },
    { code: "F03326", label: "Imposta sostitutiva L.199/25 c10", withholding: "3,39", evidence: "F03326 Imposta sostitutiva L.199/25 c10 3,39" },
    { code: "F09110", label: "Addizionale regionale", withholding: "33,75", evidence: "F09110 Addizionale regionale 2025 PUGLIA Residuo 67,49 33,75" },
    { code: "F09130", label: "Addizionale comunale", withholding: "13,54", evidence: "F09130 Addizionale comunale 2025 SANNICANDRO DI BAR Residuo 27,08 13,54" }
  ];
  const result = adaptHv17ReaderResults(inputs({ profile: { company: "SECURPOL SPA" }, payroll_items: rows }));
  const byCode = Object.fromEntries(result.payrollLines.map(line => [line.code, line]));
  assert.equal(byCode.Z40030.quantityCandidate, 40.5);
  assert.equal(byCode.Z40030.quantityUnit, "hours");
  assert.equal(byCode.Z40030.payrollRole, "overtime-30");
  assert.equal(byCode["000293"].quantityCandidate, 16);
  assert.equal(byCode["000293"].category, "sunday");
  assert.equal(byCode["001367"].quantityCandidate, 2);
  assert.equal(byCode["001367"].category, "rest");
  assert.equal(byCode["004096"].quantityUnit, "days");
  assert.equal(byCode["400033"].accountingCategory, "withholding");
  assert.equal(byCode.ZP9960.payrollRole, "previous-month-rounding");
  assert.equal(result.unknownPayrollItems.length, 0);
  assert.equal(byCode["000729"].accountingCategory, "employer-contribution");
  assert.equal(byCode.F02000.accountingCategory, "tax-base");
  assert.equal(byCode.Z00000.base, 2234);
  assert.equal(byCode.Z00000.rate, 9.19);
  assert.equal(byCode.Z00000.baseSource, "SECURPOL-ZUCCHETTI-IVS-explicit-evidence-v1");
  assert.equal(byCode.Z00000.rateSource, "SECURPOL-ZUCCHETTI-IVS-explicit-evidence-v1");
  assert.equal(byCode.F03020.accountingCategory, "withholding");
  assert.equal(result.payrollLedger.rows.find(row => row.code === "F02010").category, "tax");
  assert.equal(result.payrollLedger.rows.find(row => row.code === "F02010").amountKind, "tax");
  assert.equal(result.payrollLedger.rows.find(row => row.code === "F02010").amountSourceField, "competence");
  assert.equal(result.payrollLedger.totals.tax.amount, 461.97);
  assert.equal(result.payrollLedger.totals["tax-deduction"].amount, 222.87);
  assert.equal(byCode.F09110.payrollRole, "regional-additional-tax");
  assert.equal(byCode.F09130.payrollRole, "municipal-additional-tax");
  assert.equal(byCode.Z40030.hours, null);
  assert.equal(result.monetaryComparisonPerformed, false);
  assert.equal(result.payrollLedger.totals.competence.includedRows, 7);
  assert.equal(result.payrollLedger.totals.withholding.includedRows, 5);
  assert.equal(result.payrollLedger.totals.withholding.amount, 361.69);
  assert.equal(result.payrollLedger.totals["employee-social-contribution"].amount, 205.31);
  assert.equal(result.payrollLedger.totals["employer-contribution"].amount, 10);
  assert.equal(result.payrollLedger.totals["tax"].amount, 461.97);
  assert.equal(result.payrollLedger.totals["tax-deduction"].amount, 222.87);
  assert.equal(result.payrollLedger.totals["tax-base"].amount, 2016.45);
  assert.equal(result.payrollLedger.totals["employer-contribution"].amount, 10);
  assert.equal(result.payrollLedger.totals["tax-base"].includedRows, 2);
  assert.equal(result.payrollLedger.totalsByRole["regional-additional-tax"].amount, 33.75);
  assert.equal(result.payrollLedger.totalsByRole["municipal-additional-tax"].amount, 13.54);
  assert.equal(result.payrollLedger.totalsByRole["ivs-employee-contribution"].amount, 205.31);
  assert.equal(result.payrollLedger.totalsByRole["net-irpef-withheld"].amount, 235.71);
  assert.equal(result.payrollLedger.totalsByRole["substitute-tax"].amount, 3.39);
  assert.equal(result.payrollLedger.netPay, null);
});

test("Securpol mappings require exact company and exact code-description pair", () => {
  const result = adaptHv17ReaderResults(inputs({
    profile: { company: "ALTRO DATORE" },
    payroll_items: [{ code: "Z40030", label: "Straordinario 30%", competence: "472,75",
      evidence: "Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75" }]
  }));
  assert.equal(result.payrollLines[0].payrollRole, null);
  assert.equal(result.payrollLines[0].mappingStatus, "unmapped");
  assert.equal(result.payrollLines[0].quantityCandidate, 40.5);
  assert.equal(result.payrollLines[0].quantityUnit, "hours");
});


test("fixed-pay salary and tax lines do not block an otherwise complete time comparison", () => {
  const result = adaptHv17ReaderResults(inputs({
    profile: { company: "SECURPOL SPA" },
    shifts: [{ date: "2026-12-01", type: "turno", post: "RONDA", start_time: "06:00", end_time: "14:00" }],
    payroll_items: [
      { code: "Z00001", label: "Retribuzione", competence: "896,19", evidence: "Z00001 Retribuzione 59,74615 15,00000 GG 896,19" },
      { code: "F02000", label: "Imponibile IRPEF", tax_base: "1.993,82", evidence: "F02000 Imponibile IRPEF 1.993,82" },
      { code: "A-ORD", label: "LAVORO ORDINARIO", competence: "100,00", evidence: "LAVORO ORDINARIO 8,00000 ORE 100,00" }
    ]
  }));
  assert.equal(result.comparisonEligibleLines, 1);
  assert.equal(result.comparisonReady, true);
});


test("preserves explicit payroll quantity, base, rate and amount without guessing missing columns", () => {
  const result = adaptHv17ReaderResults(inputs({
    payroll_items: [
      {
        code: "X01",
        label: "STRAORDINARIO",
        competence: "150,00",
        quantity: "5,00",
        unit: "ORE",
        base: "20,00",
        rate: "150,00",
        evidence: "X01 STRAORDINARIO 5,00 ORE 20,00 150,00"
      },
      {
        code: "X02",
        label: "RIMBORSO",
        competence: "12,00",
        evidence: "X02 RIMBORSO 12,00"
      }
    ]
  }));
  const [complete, sparse] = result.payrollLines;
  assert.equal(complete.quantity, 5);
  assert.equal(complete.base, 20);
  assert.equal(complete.rate, 150);
  assert.equal(complete.amount, 150);
  assert.equal(complete.accountingType, "competence");
  assert.equal(sparse.quantity, null);
  assert.equal(sparse.base, null);
  assert.equal(sparse.rate, null);
});


test("preserves accounting negative signs in parenthesized payroll amounts", () => {
  const result = adaptHv17ReaderResults(inputs({ profile: { company: "SECURPOL SPA" }, payroll_items: [
    { code: "400033", label: "Cessione salari", withholding: "(64,00)", evidence: "400033 Cessione salari (64,00)" },
    { code: "ZPS000", label: "Trattenuta sindacale", withholding: "-14,69", evidence: "ZPS000 Trattenuta sindacale -14,69" },
    { code: "F02000", label: "Imponibile IRPEF", tax_base: "(1.993,82)", evidence: "F02000 Imponibile IRPEF (1.993,82)" },
    { code: "X01", label: "Voce", competence: "(1.234,56)", evidence: "X01 Voce (1.234,56)" },
    { code: "X02", label: "Voce", competence: "(dato)", evidence: "X02 Voce (dato)" }
  ] }));
  assert.deepEqual(result.payrollLines.map(line => line.amount), [-64, -14.69, -1993.82, -1234.56, null]);
  assert.equal(result.payrollLines[0].accountingCategory, "withholding");
  assert.equal(result.payrollLines[2].accountingCategory, "tax-base");
  assert.equal(result.payrollLines[4].amountParseStatus, "unparsed");
});


test("Securpol IVS evidence is accepted only when company, code, label and printed amount agree", () => {
  const validProfile = { company: "SECURPOL SPA" };
  const valid = adaptHv17ReaderResults(inputs({
    profile: validProfile,
    payroll_items: [{
      code: "Z00000",
      label: "Contributo IVS",
      withholding: "205,31",
      evidence: "Z00000 Contributo IVS 2.234,00 9,19000% 205,31"
    }]
  }));
  assert.equal(valid.payrollLines[0].base, 2234);
  assert.equal(valid.payrollLines[0].rate, 9.19);

  const wrongAmount = adaptHv17ReaderResults(inputs({
    profile: validProfile,
    payroll_items: [{
      code: "Z00000",
      label: "Contributo IVS",
      withholding: "204,00",
      evidence: "Z00000 Contributo IVS 2.234,00 9,19000% 205,31"
    }]
  }));
  assert.equal(wrongAmount.payrollLines[0].base, null);
  assert.equal(wrongAmount.payrollLines[0].rate, null);

  const otherCompany = adaptHv17ReaderResults(inputs({
    profile: { company: "G4 VIGILANZA" },
    payroll_items: [{
      code: "Z00000",
      label: "Contributo IVS",
      withholding: "205,31",
      evidence: "Z00000 Contributo IVS 2.234,00 9,19000% 205,31"
    }]
  }));
  assert.equal(otherCompany.payrollLines[0].base, null);
  assert.equal(otherCompany.payrollLines[0].rate, null);
});


test("maps exact G4 sample payroll rows into separate accounting roles", () => {
  const rows = [
    { code: "8002", label: "LAVORO ORDINARIO (giorni)", competence: "1.296,43", evidence: "8002 LAVORO ORDINARIO (giorni) 22,00 58,92864 1.296,43" },
    { code: "8016", label: "STRAOR. DOMEN./FEST. 50%", competence: "44,96", evidence: "8016 STRAOR. DOMEN./FEST. 50% 4,00 11,24072 44,96" },
    { code: "8034", label: "LAV.DOMEN. solo magg. 15%", competence: "35,97", evidence: "8034 LAV.DOMEN. solo magg. 15% 32,00 1,12407 35,97" },
    { code: "8019", label: "LAV. STRAORD. NOTT.35%", competence: "80,93", evidence: "8019 LAV. STRAORD. NOTT.35% 8,00 10,11665 80,93" },
    { code: "866", label: "INDENNITA' SESTO GIORNO", competence: "17,68", evidence: "866 INDENNITA' SESTO GIORNO 3,00 5,89286 17,68" },
    { code: "8025", label: "LAVORO STRAORD. 25%", competence: "9,37", evidence: "8025 LAVORO STRAORD. 25% 1,00 9,36727 9,37" },
    { code: "173", label: "QUATTORDICESIMA RES.MESE", competence: "108,04", evidence: "173 QUATTORDICESIMA RES.MESE 1,00 108,03583 108,04" },
    { code: "9191", label: "QUOTA TFR MESE INPS", evidence: "9191 QUOTA TFR MESE INPS 96,07" },
    { code: "9824", label: "SOMMA ART.1 C.4 L.207/24", competence: "56,83", evidence: "9824 SOMMA ART.1 C.4 L.207/24 56,83" },
    { code: "9117", label: "RATA ADDIZ.REGIONALE A.P.", withholding: "26,27", evidence: "9117 RATA ADDIZ.REGIONALE A.P. 26,27" },
    { code: "9119", label: "RATA ADD.COMUNALE A.P.", withholding: "10,74", evidence: "9119 RATA ADD.COMUNALE A.P. 10,74" },
    { code: "9835", label: "INCREM. ASSOG.5% L.199/25", tax_base: "253,97", evidence: "9835 INCREM. ASSOG.5% L.199/25 253,97" },
    { code: "9837", label: "IMPONIBILE 5% L.199/25", tax_base: "253,97", evidence: "9837 IMPONIBILE 5% L.199/25 253,97" },
    { code: "9838", label: "IMPOSTA SOST. 5% L.199/25", withholding: "12,70", evidence: "9838 IMPOSTA SOST. 5% L.199/25 12,70" },
    { code: "9999", label: "CTR C/AZIE FASIV antic. f", competence: "10,00", evidence: "9999 CTR C/AZIE FASIV antic. f 10,00" }
  ];
  const result = adaptHv17ReaderResults(inputs({
    profile: { company: "G4 VIGILANZA" },
    payroll_items: rows
  }));
  const byCode = Object.fromEntries(result.payrollLines.map(line => [line.code, line]));
  assert.equal(byCode["8002"].payrollRole, "ordinary-pay-days");
  assert.equal(byCode["8002"].accountingCategory, "competence");
  assert.equal(byCode["8016"].payrollRole, "sunday-holiday-premium-50");
  assert.equal(byCode["8016"].category, null);
  assert.equal(byCode["8034"].payrollRole, "sunday-premium-15");
  assert.equal(byCode["8019"].payrollRole, "night-overtime-35");
  assert.equal(byCode["866"].payrollRole, "sixth-day-allowance");
  assert.equal(byCode["8025"].payrollRole, "overtime-25");
  assert.equal(byCode["173"].payrollRole, "fourteenth-month-accrual");
  assert.equal(byCode["173"].accountingCategory, "informational");
  assert.equal(byCode["9191"].accountingCategory, "informational");
  assert.equal(byCode["9824"].accountingCategory, "benefit");
  assert.equal(byCode["9117"].payrollRole, "regional-additional-tax-prior-year");
  assert.equal(byCode["9119"].payrollRole, "municipal-additional-tax-prior-year");
  assert.equal(byCode["9835"].accountingCategory, "tax-base");
  assert.equal(byCode["9837"].accountingCategory, "tax-base");
  assert.equal(byCode["9838"].accountingCategory, "tax");
  assert.equal(byCode["9999"].accountingCategory, "employer-contribution");
  assert.equal(result.unknownPayrollItems.length, 0);
});

test("G4 accounting mappings require exact company, code and label", () => {
  const result = adaptHv17ReaderResults(inputs({
    profile: { company: "G4 VIGILANZA" },
    payroll_items: [
      { code: "8019", label: "STRAORDINARIO NON VERIFICATO", competence: "80,93" },
      { code: "8002", label: "LAVORO ORDINARIO", competence: "1.296,43" }
    ]
  }));
  assert.equal(result.payrollLines[0].payrollRole, null);
  assert.equal(result.payrollLines[0].accountingCategory, null);
  assert.equal(result.payrollLines[1].payrollRole, null);
});


test("extracts G4 printed quantities and unit rates only from exact verified line evidence", () => {
  const rows = [
    { code: "8002", label: "LAVORO ORDINARIO (giorni)", competence: "1.296,43", evidence: "8002 LAVORO ORDINARIO (giorni) 22,00 58,92864 1.296,43" },
    { code: "8016", label: "STRAOR. DOMEN./FEST. 50%", competence: "44,96", evidence: "8016 STRAOR. DOMEN./FEST. 50% 4,00 11,24072 44,96" },
    { code: "8034", label: "LAV.DOMEN. solo magg. 15%", competence: "35,97", evidence: "8034 LAV.DOMEN. solo magg. 15% 32,00 1,12407 35,97" },
    { code: "8019", label: "LAV. STRAORD. NOTT.35%", competence: "80,93", evidence: "8019 LAV. STRAORD. NOTT.35% 8,00 10,11665 80,93" },
    { code: "866", label: "INDENNITA' SESTO GIORNO", competence: "17,68", evidence: "866 INDENNITA' SESTO GIORNO 3,00 5,89286 17,68" },
    { code: "8025", label: "LAVORO STRAORD. 25%", competence: "9,37", evidence: "8025 LAVORO STRAORD. 25% 1,00 9,36727 9,37" }
  ];
  const result = adaptHv17ReaderResults(inputs({
    profile: { company: "G4 VIGILANZA" },
    payroll_items: rows
  }));
  const byCode = Object.fromEntries(result.payrollLines.map(line => [line.code, line]));
  for (const code of ["8002", "8016", "8034", "8019", "866", "8025"]) {
    assert.equal(byCode[code].calculation.mode, "unit-rate");
    assert.equal(byCode[code].calculation.quantity, byCode[code].quantity);
    assert.ok(byCode[code].calculation.base > 0);
  }
  assert.equal(byCode["8016"].quantity, 4);
  assert.equal(byCode["8016"].quantityUnit, "hours");
  assert.equal(byCode["8034"].quantity, 32);
  assert.equal(byCode["8034"].hours, 32);
  assert.equal(byCode["8019"].hours, 8);
  assert.equal(byCode["8002"].quantity, 22);
  assert.equal(byCode["8002"].quantityUnit, "days");
  assert.equal(byCode["8002"].hours, null);
  assert.equal(byCode["866"].quantityUnit, "days");
  assert.equal(byCode["8025"].hours, null);
});

test("does not derive G4 unit-rate calculations when printed amount conflicts with evidence", () => {
  const result = adaptHv17ReaderResults(inputs({
    profile: { company: "G4 VIGILANZA" },
    payroll_items: [{
      code: "8019", label: "LAV. STRAORD. NOTT.35%", competence: "81,00",
      evidence: "8019 LAV. STRAORD. NOTT.35% 8,00 10,11665 80,93"
    }]
  }));
  assert.equal(result.payrollLines[0].calculation, null);
  assert.equal(result.payrollLines[0].quantity, null);
});


test("extracts Securpol Zucchetti unit rates and quantities from exact printed evidence", () => {
  const rows = [
    { code: "Z00001", label: "Retribuzione", competence: "896,19", evidence: "Z00001 Retribuzione 59,74615 15,00000 GG 896,19" },
    { code: "Z00250", label: "Ferie godute", competence: "657,21", evidence: "Z00250 Ferie godute 59,74615 11,00000 GG 657,21" },
    { code: "Z40030", label: "Straordinario 30%", competence: "472,75", evidence: "Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75" },
    { code: "000293", label: "IND.LAV.DOMENICA", competence: "11,36", evidence: "000293 IND.LAV.DOMENICA 0,71000 16,00000 ORE 11,36" },
    { code: "001226", label: "Buoni pasto CIT BARI BAT", benefit: "68,77", evidence: "001226 Buoni pasto CIT BARI BAT 5,29000 13,00000 GG (68,77)" },
    { code: "001367", label: "RIPOSI NON GODUTI 40%", competence: "167,29", evidence: "001367 RIPOSI NON GODUTI 40% 83,64462 2,00000 GG 167,29" },
    { code: "004095", label: "PIANT.FISSO DIURNO", competence: "4,55", evidence: "004095 PIANT.FISSO DIURNO 0,65000 7,00000 GG 4,55" },
    { code: "004096", label: "IND.LAV.NOTT. (SNPF)", competence: "25,08", evidence: "004096 IND.LAV.NOTT. (SNPF) 4,18000 6,00000 GG 25,08" }
  ];
  const result = adaptHv17ReaderResults(inputs({
    profile: { company: "SECURPOL SPA" },
    payroll_items: rows
  }));
  for (const line of result.payrollLines) {
    assert.equal(line.calculation.mode, "unit-rate", line.code);
    assert.equal(line.rate, null, "unit price must not be confused with percentage rate: " + line.code);
    assert.ok(line.unitRate > 0, line.code);
    assert.equal(line.unitRateSource, "SECURPOL-ZUCCHETTI-exact-line-evidence-v1");
    assert.ok(line.calculation.base > 0, line.code);
    assert.equal(line.calculation.quantity, line.quantity, line.code);
  }
  const byCode = Object.fromEntries(result.payrollLines.map(line => [line.code, line]));
  assert.equal(byCode.Z40030.quantity, 40.5);
  assert.equal(byCode.Z40030.quantityUnit, "hours");
  assert.equal(byCode["000293"].hours, 16);
  assert.equal(byCode["001367"].quantityUnit, "days");
  assert.equal(byCode["001226"].amount, 68.77);
  assert.equal(byCode["001226"].calculation.quantity, 13);
});

test("does not derive Securpol unit-rate arithmetic when printed and parsed amounts conflict", () => {
  const result = adaptHv17ReaderResults(inputs({
    profile: { company: "SECURPOL SPA" },
    payroll_items: [{
      code: "Z40030", label: "Straordinario 30%", competence: "470,00",
      evidence: "Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75"
    }]
  }));
  assert.equal(result.payrollLines[0].calculation, null);
  // Quantity and unit remain explicit in the printed evidence; only the amount formula is blocked.
  assert.equal(result.payrollLines[0].quantity, 40.5);
  assert.equal(result.payrollLines[0].hours, null);
});


test("lists recognized G4 pay rows that cannot be compared directly with shift hours", () => {
  const result = adaptHv17ReaderResults(inputs({
    profile: { company: "G4 VIGILANZA" },
    payroll_items: [
      { code: "8002", label: "LAVORO ORDINARIO (giorni)", competence: 1296.43,
        evidence: "8002 LAVORO ORDINARIO (giorni) 22,00 58,92864 1.296,43" },
      { code: "8016", label: "STRAOR. DOMEN./FEST. 50%", competence: 44.96,
        evidence: "8016 STRAOR. DOMEN./FEST. 50% 4,00 11,24072 44,96" },
      { code: "8019", label: "LAV. STRAORD. NOTT.35%", competence: 80.93,
        evidence: "8019 LAV. STRAORD. NOTT.35% 8,00 10,11665 80,93" },
      { code: "866", label: "INDENNITA' SESTO GIORNO", competence: 17.68,
        evidence: "866 INDENNITA' SESTO GIORNO 3,00 5,89286 17,68" }
    ]
  }));
  assert.equal(result.hoursComparisonExcludedItems.length, 4);
  assert.ok(result.hoursComparisonExcludedItems.some(row => row.role === "ordinary-pay-days" && row.quantityUnit === "days"));
  assert.ok(result.hoursComparisonExcludedItems.some(row => row.role === "night-overtime-35" && row.quantityUnit === "hours"));
  assert.ok(result.warnings.some(row => row.reason.includes("non sono confrontabili direttamente")));
});
