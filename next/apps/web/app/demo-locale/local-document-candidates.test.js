import test from "node:test";
import assert from "node:assert/strict";
import { extractLocalCandidates, groupLocalCandidates } from "./local-document-candidates.js";

test("extracts a single payroll amount with page evidence", () => {
  const rows = extractLocalCandidates([
    { pageNumber: 2, text: "Paga base 1.468,88 euro\nAddizionale regionale 67,49" }
  ], "payslip");
  assert.deepEqual(rows.map(row => [row.fieldKey, row.value]), [
    ["base_pay", "1.468,88"],
    ["regional_additional_tax", "67,49"]
  ]);
  assert.equal(rows.every(row => row.pageNumber === 2 && !row.ambiguous), true);
});

test("takes Zucchetti overtime quantity from the ORE column, not the euro amount", () => {
  const rows = extractLocalCandidates([
    { pageNumber: 2, text: "* Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75" }
  ], "payslip");
  assert.equal(rows.find(row => row.fieldKey === "overtime_pay").value, "472,75");
  assert.equal(rows.find(row => row.fieldKey === "paid_overtime_hours").value, "40,50000");
});

test("extracts ordinary and overtime paid hours from the Securpol payroll summary", () => {
  const rows = extractLocalCandidates([
    { pageNumber: 2, text: "Ore ordinarie 94,25 Ore straordinarie 40,50" }
  ], "payslip");
  assert.equal(rows.find(row => row.fieldKey === "paid_ordinary_hours").value, "94,25");
  assert.equal(rows.find(row => row.fieldKey === "paid_overtime_hours").value, "40,50");
  assert.equal(rows.filter(row => row.fieldKey === "paid_overtime_hours").length, 1);
});

test("does not choose between multiple possible net amounts", () => {
  const rows = extractLocalCandidates([
    { pageNumber: 3, text: "Netto da pagare 1.200,00 1.350,00 euro" }
  ], "payslip");
  const candidate = rows.find(row => row.fieldKey === "net_pay");
  assert.equal(candidate.value, null);
  assert.equal(candidate.ambiguous, true);
});

test("extracts dated split and overnight shifts", () => {
  const rows = extractLocalCandidates([
    { pageNumber: 1, text: "17/11/2026 06:00-10:00 18:00-22:00\n18/11/2026 22:00-06:00" }
  ], "shift_roster");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].date, "2026-11-17");
  assert.deepEqual(rows[0].shifts.map(x => x.start + "-" + x.end), ["06:00-10:00", "18:00-22:00"]);
  assert.equal(rows[1].shifts[0].end, "06:00");
});

test("resolves G4 day-number rows only against a printed period and matching weekday", () => {
  const rows = extractLocalCandidates([
    { pageNumber: 1, text: [
      "PROGRAMMA ORDINE DI SERVIZIO DAL 16/11/2026 AL 22/11/2026",
      "16 lun 08:00 16:00 POLICLINICO",
      "17 mar 06:00 14:00 POLICLINICO",
      "22 dom RIPOSO SEMPLICE"
    ].join("\n") }
  ], "shift_roster", 2026);
  assert.deepEqual(rows.map(row => row.date), ["2026-11-16", "2026-11-17", "2026-11-22"]);
  assert.equal(rows[2].restDay, true);
  assert.equal(rows.every(row => !row.ambiguous), true);
});

test("does not invent a year for a day/month shift without a reference year", () => {
  const rows = extractLocalCandidates([
    { pageNumber: 1, text: "17/11 06:00-14:00" }
  ], "shift_roster");
  assert.equal(rows[0].date, null);
  assert.equal(rows[0].ambiguous, true);
  assert.deepEqual(Object.keys(groupLocalCandidates(rows)), ["turni"]);
});

test("converts Securpol statino HH,MMhm into decimal hours without treating minutes as decimals", () => {
  const rows = extractLocalCandidates([
    { pageNumber: 1, text: [
      "GIORNO ORE GIUSTIFICATIVI TIMBRATURE",
      "Ore ordinarie 94,15hm FE FERIE 79,45hm ST STRAORDINARIO 40,30hm"
    ].join("\n") }
  ], "payslip");
  assert.equal(rows.find(row => row.fieldKey === "attendance_ordinary_hours").value, "94.25");
  assert.equal(rows.find(row => row.fieldKey === "attendance_overtime_hours").value, "40.50");
  assert.equal(rows.find(row => row.fieldKey === "attendance_leave_hours").value, "79.75");
  assert.equal(rows.find(row => row.fieldKey === "attendance_ordinary_hours").originalValue, "Ore ordinarie 94,15hm");
});

test("extracts Securpol total earnings, deductions and net pay from labeled totals", () => {
  const rows = extractLocalCandidates([
    { pageNumber: 3, text: "TOTALE COMPETENZE 2.234,43\nTOTALE TRATTENUTE 592,00\nNETTO DEL MESE 1.643,00 €" }
  ], "payslip");
  assert.equal(rows.find(row => row.fieldKey === "gross_total").value, "2.234,43");
  assert.equal(rows.find(row => row.fieldKey === "withholdings_total").value, "592,00");
  assert.equal(rows.find(row => row.fieldKey === "net_pay").value, "1.643,00");
});

test("extracts Securpol base pay and seniority from the labeled two-column header", () => {
  const rows = extractLocalCandidates([
    { pageNumber: 2, text: "Paga base Scatti\n1.468,88000 84,52000\nTOTALE 1.553,40000" }
  ], "payslip");
  assert.equal(rows.find(row => row.fieldKey === "base_pay").value, "1.468,88000");
  assert.equal(rows.find(row => row.fieldKey === "seniority_steps").value, "84,52000");
});

test("separates regional and municipal tax residuals from installments", () => {
  const rows = extractLocalCandidates([
    { pageNumber: 2, text: [
      "Addizionale regionale 2025 PUGLIA Residuo 67,49 33,75",
      "Addizionale comunale 2025 SANNICANDRO DI BAR Residuo 27,08 13,54",
      "Acconto addiz. comunale 2026 SANNICANDRO DI BAR Residuo 13,50 6,76"
    ].join("\n") }
  ], "payslip");
  assert.equal(rows.find(row => row.fieldKey === "regional_additional_tax_residual").value, "67,49");
  assert.equal(rows.find(row => row.fieldKey === "regional_additional_tax_installment").value, "33,75");
  assert.equal(rows.find(row => row.fieldKey === "municipal_additional_tax_residual").value, "27,08");
  assert.equal(rows.find(row => row.fieldKey === "municipal_additional_tax_installment").value, "13,54");
  assert.equal(rows.find(row => row.fieldKey === "municipal_advance_tax_residual").value, "13,50");
  assert.equal(rows.find(row => row.fieldKey === "municipal_advance_tax_installment").value, "6,76");
});
