import test from "node:test";
import assert from "node:assert/strict";
import { findShiftCandidates } from "../src/shift-candidates.js";

test("parses a dated shift and calculates its duration", () => {
  const rows = findShiftCandidates([{ pageNumber: 1, text: "Lunedì 16/11/2026 06:00-14:00" }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].value.date, "2026-11-16");
  assert.equal(rows[0].value.shifts[0].durationMinutes, 480);
  assert.equal(rows[0].ambiguous, false);
});

test("supports split shifts and overnight duration", () => {
  const rows = findShiftCandidates([{ pageNumber: 2, text: "17/11 06:00-10:00 18:00-22:00" }], { periodYear: 2026 });
  assert.equal(rows[0].value.shifts.length, 2);
  assert.equal(rows[0].value.shifts[1].durationMinutes, 240);
});

test("does not invent a year if the roster period is unknown", () => {
  const rows = findShiftCandidates([{ pageNumber: 1, text: "18/11 22:00-06:00" }]);
  assert.equal(rows[0].value.date, null);
  assert.equal(rows[0].ambiguous, true);
  assert.equal(rows[0].value.shifts[0].durationMinutes, 480);
});

test("ignores lines without a time range", () => {
  assert.deepEqual(findShiftCandidates([{ pageNumber: 1, text: "Riepilogo ore settimanali 40" }]), []);
});

test("recognizes an explicitly printed rest day without inventing a shift", () => {
  const rows = findShiftCandidates([
    { pageNumber: 1, text: "Domenica 22/11/2026 RIPOSO" }
  ]);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].value, {
    date: "2026-11-22", shifts: [], restDay: true, dateWarning: undefined
  });
  assert.equal(rows[0].ambiguous, false);
});

test("marks a shift as worked rest only when the roster explicitly says so", () => {
  const rows = findShiftCandidates([
    { pageNumber: 1, text: "Domenica 22/11/2026 RIPOSO 08:00-14:00" }
  ]);
  assert.equal(rows[0].value.restDay, true);
  assert.equal(rows[0].value.shifts[0].durationMinutes, 360);
});


test("resolves G4 day-number rows from the printed weekly range and weekday", () => {
  const page = {
    pageNumber: 1,
    text: [
      "PROGRAMMA ORDINE DI SERVIZIO DAL 16/11/2026 AL 22/11/2026",
      "16 lun 08:00 16:00 POLICLINICO",
      "17 mar 06:00 14:00 POLICLINICO",
      "18 mer 14:00 22:00 POLICLINICO",
      "19 gio 22:00 06:00 POLICLINICO",
      "22 dom RIPOSO SEMPLICE"
    ].join("\n")
  };
  const rows = findShiftCandidates([page], { periodYear: 2026 });
  assert.deepEqual(rows.map(row => row.value.date), [
    "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-22"
  ]);
  assert.deepEqual(rows.slice(0, 4).map(row => row.value.shifts[0].durationMinutes), [480, 480, 480, 480]);
  assert.equal(rows[4].value.restDay, true);
  assert.equal(rows.every(row => row.ambiguous === false), true);
});

test("does not resolve a G4 row when its printed weekday conflicts with the period", () => {
  const rows = findShiftCandidates([{
    pageNumber: 1,
    text: "PROGRAMMA ORDINE DI SERVIZIO DAL 16/11/2026 AL 22/11/2026\n16 dom 08:00 16:00"
  }]);
  assert.equal(rows[0].value.date, null);
  assert.equal(rows[0].ambiguous, true);
  assert.equal(rows[0].value.dateWarning, "giorno_settimana_non_coincidente");
});
