import test from "node:test";
import assert from "node:assert/strict";
import { findPayrollLineCandidates } from "../src/payroll-line-candidates.js";

test("uses only the amount on the same line as the payroll label", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 2,
    text: "Paga base 1.468,88\nImponibile previdenziale 2.234,00"
  }]);
  assert.equal(rows.length, 2);
  assert.equal(rows.find(row => row.fieldKey === "base_pay").candidateValue, "1.468,88");
  assert.equal(rows.find(row => row.fieldKey === "taxable_social_security").candidateValue, "2.234,00");
});

test("does not interpret the word minimale alone as base salary", () => {
  const rows = findPayrollLineCandidates([{ pageNumber: 1, text: "MINIMALE 1.468,88" }]);
  assert.equal(rows.length, 0);
});

test("keeps multiple same-line amounts ambiguous", () => {
  const rows = findPayrollLineCandidates([{ pageNumber: 2, text: "Netto da pagare 1.200,00 1.350,00" }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].candidateValue, null);
  assert.deepEqual(rows[0].alternatives, ["1.200,00", "1.350,00"]);
});

test("preserves source precision when an amount has more than two decimals", () => {
  const rows = findPayrollLineCandidates([{ pageNumber: 2, text: "Paga base 1.468,88000" }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].candidateValue, "1.468,88000");
  assert.deepEqual(rows[0].alternatives, ["1.468,88000"]);
});

test("recognizes separate statutory and named deduction lines", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 2,
    text: [
      "INPS dipendente 9,19% 135,20",
      "Addizionale regionale Puglia 22,40",
      "Addizionale comunale Sannicandro 8,30",
      "Cessione del quinto 120,00",
      "Pignoramento 55,00",
      "TFR 98,75"
    ].join("\n")
  }]);
  const keys = rows.map(row => row.fieldKey);
  for (const key of ["employee_social_security", "regional_additional_tax", "municipal_additional_tax", "fifth_assignment", "garnishment", "tfr"]) {
    assert.ok(keys.includes(key), "missing " + key);
  }
  assert.equal(rows.find(row => row.fieldKey === "employee_social_security").candidateValue, "135,20");
});

test("distinguishes paid rest work from non-taken rest pay lines", () => {
  const rows = findPayrollLineCandidates([{ pageNumber: 1, text: [
    "RIPOSI NON GODUTI 40% 2,00000 GG 167,29",
    "RIPOSO LAVORATO 4,00 ORE 32,50"
  ].join("\n") }]);
  assert.equal(rows.find(row => row.fieldKey === "rest_not_taken_pay")?.ambiguous, true);
  assert.deepEqual(rows.find(row => row.fieldKey === "rest_not_taken_pay")?.alternatives, ["2,00000", "167,29"]);
  assert.equal(rows.find(row => row.fieldKey === "worked_rest_pay")?.ambiguous, true);
});

test("recognizes separately printed paid night and rest-work quantities", () => {
  const rows = findPayrollLineCandidates([{ pageNumber: 3, text: [
    "Ore notturne retribuite 16,00",
    "Ore riposo lavorate retribuite 4,00"
  ].join("\n") }]);
  assert.equal(rows.find(row => row.fieldKey === "paid_night_hours")?.candidateValue, "16,00");
  assert.equal(rows.find(row => row.fieldKey === "paid_worked_rest_hours")?.candidateValue, "4,00");
});


test("does not classify Securpol statino HH/MM quantities as decimal payroll hours", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 1,
    text: "GIORNO ORE ORDINARIE STRAORDINARIE GIUSTIFICATIVI TIMBRATURE\nOre ordinarie 94,15hm\nST STRAORDINARIO 40,30hm"
  }]);
  assert.equal(rows.some(row => ["paid_ordinary_hours", "paid_overtime_hours"].includes(row.fieldKey)), false);
});

test("reads Zucchetti ordinary and overtime hours when labels and values are on adjacent rows", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 3,
    text: [
      "Settimane Giorni Ore ordinarie Ore straordinarie Detrazioni CNEL HV17",
      "4 26 26 13 94,25 40,50 30"
    ].join("\n")
  }]);
  assert.equal(rows.find(row => row.fieldKey === "paid_ordinary_hours")?.candidateValue, "94,25");
  assert.equal(rows.find(row => row.fieldKey === "paid_overtime_hours")?.candidateValue, "40,50");
  assert.equal(rows.filter(row => ["paid_ordinary_hours", "paid_overtime_hours"].includes(row.fieldKey)).every(row => !row.ambiguous), true);
});


test("extracts Zucchetti overtime quantity before ORE, not the rate or euro amount", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 2,
    text: "* Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75"
  }]);
  const overtimeHours = rows.find(row => row.fieldKey === "paid_overtime_hours");
  assert.ok(overtimeHours);
  assert.equal(overtimeHours.candidateValue, "40,50000");
  assert.deepEqual(overtimeHours.alternatives, ["40,50000"]);
  assert.equal(overtimeHours.ambiguous, false);
});


test("extracts worked-rest hours before ORE separately from the payment amount", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 2,
    text: "RIPOSO LAVORATO 4,00 ORE 32,50"
  }]);
  const workedRestHours = rows.find(row => row.fieldKey === "paid_worked_rest_hours");
  assert.ok(workedRestHours);
  assert.equal(workedRestHours.candidateValue, "4,00");
  assert.deepEqual(workedRestHours.alternatives, ["4,00"]);
  assert.equal(workedRestHours.ambiguous, false);
});


test("pairs Zucchetti base salary and seniority values printed below their shared header", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 2,
    text: ["Paga base Scatti", "1.468,88000 84,52000"].join("\n")
  }]);
  assert.equal(rows.filter(row => row.fieldKey === "base_pay").length, 1);
  assert.equal(rows.find(row => row.fieldKey === "base_pay").candidateValue, "1.468,88000");
  assert.equal(rows.filter(row => row.fieldKey === "seniority_steps").length, 1);
  assert.equal(rows.find(row => row.fieldKey === "seniority_steps").candidateValue, "84,52000");
});

test("recognizes G4 abbreviated payroll rows and sums only explicitly percentage-coded overtime quantities", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 2,
    text: [
      "CODICE DESCRIZIONE VOCE ORE/GIORNI BASE COMPETENZE TRATTENUTE DATI STATISTICI",
      "8016 STRAOR. DOMEN./FEST. 50% 4,00 11,24072 44,96",
      "8034 LAV.DOMEN. solo magg. 15% 32,00 1,12407 35,97",
      "8019 LAV. STRAORD. NOTT.35% 8,00 10,11665 80,93",
      "8025 LAVORO STRAORD. 25% 1,00 9,36727 9,37",
      "9117 RATA ADDIZ.REGIONALE A.P. 26,27",
      "9119 RATA ADD.COMUNALE A.P. 10,74",
      "TOTALE TRATTENUTE IRPEF 47,09"
    ].join("\n")
  }]);
  const overtime = rows.filter(row => row.fieldKey === "paid_overtime_hours");
  assert.equal(overtime.length, 1);
  assert.equal(overtime[0].candidateValue, "13,00");
  assert.ok(rows.some(row => row.fieldKey === "night_pay"));
  assert.ok(rows.some(row => row.fieldKey === "sunday_pay"));
  assert.equal(rows.find(row => row.fieldKey === "regional_additional_tax")?.candidateValue, "26,27");
  assert.equal(rows.find(row => row.fieldKey === "municipal_additional_tax")?.candidateValue, "10,74");
  assert.equal(rows.find(row => row.fieldKey === "irpef_withholding")?.candidateValue, "47,09");
});


test("extracts G4 totals printed on the row below their labels without confusing total IRPEF with total deductions", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 2,
    text: [
      "CONTRIBUTO IVS 2.234,00 9,19000% 205,31",
      "TOTALE CONTRIBUTI SOCIALI",
      "1.593,38 1.593,00 155,48 2,78 158,26",
      "TOTALE TRATTENUTE IRPEF T.S.",
      "12,70",
      "TOTALE TRATTENUTE IRPEF",
      "1.183,93 272,30 225,21 47,09",
      "TOTALE TRATTENUTE",
      "12,81 0,88 0,54 37,01 268,75",
      "NETTO BUSTA ATTUALE",
      "0,54 1.382,00",
      "9117 RATA ADDIZ.REGIONALE A.P. 26,27",
      "9119 RATA ADD.COMUNALE A.P. 10,74",
      "TRATT. SINDACALE 0,88"
    ].join("\n")
  }]);
  const value = key => rows.find(row => row.fieldKey === key)?.candidateValue;
  assert.equal(value("employee_social_security"), "205,31");
  assert.equal(value("social_security_contributions"), "158,26");
  assert.equal(value("substitute_tax_withholding"), "12,70");
  assert.equal(value("irpef_withholding"), "47,09");
  assert.equal(value("other_withholdings_total"), "268,75");
  assert.equal(value("net_pay"), "1.382,00");
  assert.equal(value("regional_additional_tax"), "26,27");
  assert.equal(value("municipal_additional_tax"), "10,74");
  assert.equal(value("union_dues"), "0,88");
  assert.equal(rows.filter(row => row.fieldKey === "other_withholdings_total").length, 1);
});


test("pairs G4 P.B.T.C. with seniority steps from the following value row", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 2,
    text: ["P.B.T.C. SCATTI ANZ", "1.281,43 15,00"].join("\n")
  }]);
  assert.equal(rows.find(row => row.fieldKey === "base_pay")?.candidateValue, "1.281,43");
  assert.equal(rows.find(row => row.fieldKey === "seniority_steps")?.candidateValue, "15,00");
  assert.equal(rows.filter(row => row.fieldKey === "seniority_steps").length, 1);
});


test("recognizes Securpol Netto del mese", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 3,
    text: "NETTO DEL MESE 1.643,00 €"
  }]);
  assert.equal(rows.find(row => row.fieldKey === "net_pay")?.candidateValue, "1.643,00");
});
