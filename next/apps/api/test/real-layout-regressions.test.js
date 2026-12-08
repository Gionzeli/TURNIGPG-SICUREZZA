import test from "node:test";
import assert from "node:assert/strict";
import { findAttendanceCandidates } from "../src/attendance-candidates.js";
import { findPayrollLineCandidates } from "../src/payroll-line-candidates.js";
import { findShiftCandidates } from "../src/shift-candidates.js";

// Redacted layout excerpts transcribed from the user's Securpol and G4 samples.
// No names, tax codes, addresses, account details or original PDFs are committed.

test("Securpol statino layout: keeps HH,MMhm totals separate from decimal payroll hours", () => {
  const page = {
    pageNumber: 1,
    text: [
      "PERIODO DI RIFERIMENTO Settembre 2026",
      "GIORNO ORE ORDINARIE STRAORDINARIE CODICE HH/MM GIUSTIFICATIVI TIMBRATURE",
      "MA 1 FE 7,15",
      "ME 2",
      "GI 3",
      "VE 4 FE 7,15",
      "ME 16 7,15 0,45 ST 0,45",
      "GI 17 7,15 4,45 ST 4,45",
      "VE 18 7,15 1,30 ST 1,30",
      "SA 19",
      "DO 20 7,15 0,45 ST 0,45",
      "Ore ordinarie 94,15hm",
      "FE FERIE 79,45hm",
      "ST STRAORDINARIO 40,30hm"
    ].join("\n")
  };
  const rows = findAttendanceCandidates([page]);
  const summary = rows.find(row => row.fieldKey === "attendance_summary");
  const day16 = rows.find(row => row.fieldKey === "attendance_day" && row.candidateValue.date === "2026-09-16");
  const blankDay = rows.find(row => row.fieldKey === "attendance_day" && row.sourceExcerpt.startsWith("SA 19"));
  assert.equal(summary.candidateValue.ordinaryMinutes, 5655);
  assert.deepEqual(summary.candidateValue.codeTotals.map(item => [item.code, item.minutes]), [
    ["FE", 4785], ["ST", 2430]
  ]);
  assert.equal(day16.candidateValue.ordinaryMinutes, 435);
  assert.equal(day16.candidateValue.overtimeMinutes, 45);
  assert.equal(blankDay, undefined);
  const payrollRows = findPayrollLineCandidates([page]);
  assert.equal(payrollRows.some(row => ["paid_ordinary_hours", "paid_overtime_hours"].includes(row.fieldKey)), false);
});

test("Securpol Zucchetti payroll layout: reads adjacent ordinary/overtime totals and the ORE quantity column", () => {
  const page = {
    pageNumber: 2,
    text: [
      "Settimane Giorni Ore ordinarie Ore straordinarie Detrazioni CNEL HV17",
      "4 26 26 13 94,25 40,50 30",
      "Paga base Scatti",
      "RETRIBUZIONE",
      "1.468,88000 84,52000",
      "* Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75",
      "* 001367 RIPOSI NON GODUTI 40% 83,64462 2,00000 GG 167,29",
      "F09110 Addizionale regionale 2025 PUGLIA Residuo 67,49 33,75",
      "F09130 Addizionale comunale 2025 SANNICANDRO DI BARI Residuo 27,08 13,54"
    ].join("\n")
  };
  const rows = findPayrollLineCandidates([page]);
  const value = key => rows.find(row => row.fieldKey === key)?.candidateValue;
  assert.equal(value("paid_ordinary_hours"), "94,25");
  assert.equal(value("paid_overtime_hours"), "40,50");
  assert.equal(rows.filter(row => row.fieldKey === "paid_overtime_hours").length, 1);
  assert.equal(value("base_pay"), "1.468,88000");
  assert.equal(value("seniority_steps"), "84,52000");
  assert.equal(value("regional_additional_tax"), "67,49");
  assert.equal(value("municipal_additional_tax"), "27,08");
  assert.equal(rows.some(row => row.fieldKey === "paid_worked_rest_hours"), false);
});

test("G4 payroll layout: sums only percentage-coded overtime and keeps Sunday-only hours separate", () => {
  const page = {
    pageNumber: 2,
    text: [
      "CODICE DESCRIZIONE VOCE ORE/GIORNI BASE COMPETENZE TRATTENUTE DATI STATISTICI",
      "8016 STRAOR. DOMEN./FEST. 50% 4,00 11,24072 44,96",
      "8034 LAV.DOMEN. solo magg. 15% 32,00 1,12407 35,97",
      "8019 LAV. STRAORD. NOTT.35% 8,00 10,11665 80,93",
      "8025 LAVORO STRAORD. 25% 1,00 9,36727 9,37",
      "9117 RATA ADDIZ.REGIONALE A.P. 26,27",
      "9119 RATA ADD.COMUNALE A.P. 10,74",
      "TOTALE TRATTENUTE IRPEF",
      "1.183,93 272,30 225,21 47,09",
      "TOTALE TRATTENUTE",
      "12,81 0,88 37,01 268,75",
      "NETTO BUSTA ATTUALE",
      "0,54 1.382,00"
    ].join("\n")
  };
  const rows = findPayrollLineCandidates([page]);
  const value = key => rows.find(row => row.fieldKey === key)?.candidateValue;
  assert.equal(value("paid_overtime_hours"), "13,00");
  const sunday = rows.filter(row => row.fieldKey === "sunday_pay");
  assert.equal(sunday.length, 2);
  assert.ok(sunday.every(row => row.candidateValue === null && row.ambiguous));
  assert.deepEqual(sunday.map(row => row.alternatives), [
    ["4,00", "11,24072", "44,96"],
    ["32,00", "1,12407", "35,97"]
  ]);
  assert.equal(value("regional_additional_tax"), "26,27");
  assert.equal(value("municipal_additional_tax"), "10,74");
  assert.equal(value("irpef_withholding"), "47,09");
  assert.equal(value("other_withholdings_total"), "268,75");
  assert.equal(value("net_pay"), "1.382,00");
});

test("G4 weekly roster layout: resolves all six overnight/day shifts and explicit weekly rest", () => {
  const page = {
    pageNumber: 1,
    text: [
      "PROGRAMMA ORDINE DI SERVIZIO DAL 16/11/2026 AL 22/11/2026",
      "Giorno Dalle Alle Posto di servizio Note Ore",
      "16 lun 08:00 16:00 POLICLINICO 8,00",
      "17 mar 06:00 14:00 POLICLINICO 8,00",
      "18 mer 14:00 22:00 POLICLINICO 8,00",
      "19 gio 22:00 06:00 POLICLINICO 8,00",
      "20 ven 22:00 06:00 POLICLINICO 8,00",
      "21 sab 22:00 06:00 POLICLINICO 8,00",
      "22 dom RIPOSO SEMPLICE",
      "Totale ore servizi 48,00"
    ].join("\n")
  };
  const rows = findShiftCandidates([page], { periodYear: 2026 });
  assert.equal(rows.length, 7);
  assert.deepEqual(rows.slice(0, 6).map(row => row.value.shifts[0].durationMinutes), [480, 480, 480, 480, 480, 480]);
  assert.equal(rows[3].value.date, "2026-11-19");
  assert.equal(rows[3].value.shifts[0].end, "06:00");
  assert.equal(rows[6].value.date, "2026-11-22");
  assert.equal(rows[6].value.restDay, true);
  assert.equal(rows[6].value.shifts.length, 0);
});


test("Securpol real first-page statino transcription: validates month, daily HH,MM rows and summary totals", () => {
  const page = {
    pageNumber: 1,
    text: [
      "SECURPOL SPA",
      "PERIODO DI RIFERIMENTO Settembre 2026",
      "GIORNO ORE GIUSTIFICATIVI TIMBRATURE",
      "MA 1 FE 7,15",
      "ME 2",
      "GI 3",
      "VE 4 FE 7,15",
      "SA 5 FE 7,15",
      "DO 6 FE 7,15",
      "LU 7 FE 7,15",
      "MA 8 FE 7,15",
      "ME 9 FE 7,15",
      "GI 10",
      "VE 11",
      "SA 12 FE 7,15",
      "DO 13 FE 7,15",
      "LU 14 FE 7,15",
      "MA 15 FE 7,15",
      "ME 16 7,15 0,45 ST 0,45",
      "GI 17 7,15 4,45 ST 4,45",
      "VE 18 7,15 1,30 ST 1,30",
      "SA 19",
      "DO 20 7,15 0,45 ST 0,45",
      "LU 21 7,15 4,45 ST 4,45",
      "MA 22 7,15 0,45 ST 0,45",
      "ME 23 7,15 0,45 ST 0,45",
      "GI 24 7,15 4,45 ST 4,45",
      "VE 25 7,15 4,45 ST 4,45",
      "SA 26 7,15 2,45 ST 2,45",
      "DO 27",
      "LU 28 7,15 4,45 ST 4,45",
      "MA 29 7,15 4,45 ST 4,45",
      "ME 30 7,15 4,45 ST 4,45",
      "Ore ordinarie 94,15hm",
      "FE FERIE 79,45hm",
      "ST STRAORDINARIO 40,30hm"
    ].join("\\n")
  };
  const rows = findAttendanceCandidates([page]);
  const summary = rows.find(row => row.fieldKey === "attendance_summary");
  const day16 = rows.find(row => row.fieldKey === "attendance_day" && row.candidateValue.date === "2026-09-16");
  const day19 = rows.find(row => row.fieldKey === "attendance_day" && row.candidateValue.date === "2026-09-19");
  assert.equal(summary.candidateValue.ordinaryMinutes, 5655);
  assert.deepEqual(summary.candidateValue.codeTotals.map(item => [item.code, item.minutes]), [
    ["FE", 4785], ["ST", 2430]
  ]);
  assert.equal(day16.candidateValue.ordinaryMinutes, 435);
  assert.equal(day16.candidateValue.overtimeMinutes, 45);
  assert.equal(day19, undefined);
  assert.equal(rows.every(row => row.ambiguous === false), true);
});
