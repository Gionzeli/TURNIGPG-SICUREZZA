import test from "node:test";
import assert from "node:assert/strict";
import { findAttendanceCandidates } from "../src/attendance-candidates.js";

test("reads Securpol monthly statino days, ferie and overtime without inferring blank days as rest", () => {
  const page = {
    pageNumber: 1,
    text: [
      "GIORNO ORE ORDINARIE STRAORDINARIE GIUSTIFICATIVI TIMBRATURE",
      "PERIODO DI RIFERIMENTO Settembre 2026",
      "MA 1 FE 7,15",
      "ME 2",
      "GI 3",
      "VE 4 FE 7,15",
      "ME 16 7,15 0,45 ST 0,45",
      "GI 17 7,15 4,45 ST 4,45",
      "SA 19",
      "DO 20 7,15 0,45 ST 0,45",
      "Ore ordinarie 94,15hm",
      "FE FERIE 79,45hm",
      "ST STRAORDINARIO 40,30hm"
    ].join("\n")
  };
  const rows = findAttendanceCandidates([page]);
  const days = rows.filter(row => row.fieldKey === "attendance_day");
  const summary = rows.find(row => row.fieldKey === "attendance_summary");
  assert.equal(days.length, 5);
  assert.equal(days[0].candidateValue.date, "2026-09-01");
  assert.deepEqual(days[0].candidateValue.justifications, [
    { code: "FE", minutes: 435, printedQuantity: "7,15" }
  ]);
  assert.equal(days[4].candidateValue.ordinaryMinutes, 435);
  assert.equal(days[4].candidateValue.overtimeMinutes, 45);
  assert.equal(days[4].candidateValue.justifications[0].code, "ST");
  assert.equal(days.find(row => row.candidateValue.date === "2026-09-19"), undefined);
  assert.equal(summary.candidateValue.ordinaryMinutes, 5655);
  assert.deepEqual(summary.candidateValue.codeTotals.map(item => [item.code, item.minutes]), [
    ["FE", 4785], ["ST", 2430]
  ]);
});

test("marks a statino row ambiguous when its printed weekday conflicts with its date", () => {
  const rows = findAttendanceCandidates([{
    pageNumber: 1,
    text: "GIORNO ORE GIUSTIFICATIVI\nPERIODO DI RIFERIMENTO Settembre 2026\nMA 2 FE 7,15"
  }]);
  assert.equal(rows[0].candidateValue.date, null);
  assert.equal(rows[0].ambiguous, true);
});

test("recognizes the Securpol September 2026 statino table rows and monthly FE/ST totals", () => {
  const page = {
    pageNumber: 1,
    text: [
      "PERIODO DI RIFERIMENTO Settembre 2026",
      "GIORNO ORE ORDINARIE STRAORDINARIE GIUSTIFICATIVI TIMBRATURE",
      "MA 1 FE 7,15",
      "ME 2",
      "GI 3",
      "VE 4 FE 7,15",
      "ME 16 7,15 0,45 ST 0,45",
      "GI 17 7,15 4,45 ST 4,45",
      "DO 20 7,15 0,45 ST 0,45",
      "LU 21 7,15 4,45 ST 4,45",
      "MA 22 7,15 0,45 ST 0,45",
      "ME 23 7,15 0,45 ST 0,45",
      "GI 24 7,15 4,45 ST 4,45",
      "VE 25 7,15 4,45 ST 4,45",
      "SA 26 7,15 2,45 ST 2,45",
      "LU 28 7,15 4,45 ST 4,45",
      "MA 29 7,15 4,45 ST 4,45",
      "ME 30 7,15 4,45 ST 4,45",
      "Ore ordinarie 94,15hm",
      "FE FERIE 79,45hm",
      "ST STRAORDINARIO 40,30hm"
    ].join("\n")
  };
  const rows = findAttendanceCandidates([page]);
  const summary = rows.find(row => row.fieldKey === "attendance_summary");
  const day16 = rows.find(row => row.fieldKey === "attendance_day" && row.candidateValue.date === "2026-09-16");
  const day17 = rows.find(row => row.fieldKey === "attendance_day" && row.candidateValue.date === "2026-09-17");
  assert.equal(day16.candidateValue.ordinaryMinutes, 435);
  assert.equal(day16.candidateValue.overtimeMinutes, 45);
  assert.deepEqual(day16.candidateValue.justifications.map(item => [item.code, item.minutes]), [["ST", 45]]);
  assert.equal(day17.candidateValue.overtimeMinutes, 285);
  assert.equal(summary.candidateValue.ordinaryMinutes, 5655);
  assert.deepEqual(summary.candidateValue.codeTotals.map(item => [item.code, item.minutes]), [
    ["FE", 4785], ["ST", 2430]
  ]);
});
