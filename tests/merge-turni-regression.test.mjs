import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("mergeTurni consolida i duplicati senza sommare due volte le ore", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("function mergeTurni(L){");
  const end = html.indexOf("\nfunction pair12h", start + 10);
  assert.notEqual(start, -1, "mergeTurni must exist");
  assert.notEqual(end, -1, "mergeTurni must end before pair12h");
  const source = html.slice(start, end);

  const first = {
    id: "first", date: "2027-01-02", type: "lavoro",
    start_time: "08:00", end_time: "16:00", hours: 8,
    is_night: false, is_sunday: false, rest_worked: false,
    rest_role: "settimanale", cycle_basis: "HV17",
    post: "Farmacia"
  };
  const duplicate = {
    id: "second", date: "2027-01-02", type: "lavoro",
    start_time: "08:00", end_time: "16:00", hours: 7.5,
    is_night: true, is_sunday: true, rest_worked: true,
    rest_role: "compensativo", cycle_basis: "ALTRO",
    post: "Modugno"
  };
  const context = {
    isWorkEntry: shift => shift.type === "lavoro"
  };

  const result = vm.runInNewContext(
    source + "\nmergeTurni(input)",
    { ...context, input: [first, duplicate] }
  );

  assert.equal(result.length, 1, "same date, type and interval must be consolidated");
  assert.equal(result[0].id, "first", "the first record remains the representative");
  assert.equal(result[0].hours, 8, "duplicate hours must use max, not sum");
  assert.equal(result[0]._n, 2);
  assert.equal(result[0].is_night, true);
  assert.equal(result[0].is_sunday, true);
  assert.equal(result[0].rest_worked, true);
  assert.equal(result[0].rest_role, "conflict");
  assert.equal(result[0].cycle_basis, "HV17");
  assert.equal(result[0].post, "Farmacia + Modugno");
});

test("mergeTurni non unisce turni con intervalli diversi né causali non lavorative", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("function mergeTurni(L){");
  const end = html.indexOf("\nfunction pair12h", start + 10);
  assert.notEqual(start, -1, "mergeTurni must exist");
  assert.notEqual(end, -1, "mergeTurni must end before pair12h");
  const source = html.slice(start, end);

  const input = [
    { id: "a", date: "2027-01-02", type: "lavoro", start_time: "08:00", end_time: "16:00", hours: 8 },
    { id: "b", date: "2027-01-02", type: "lavoro", start_time: "09:00", end_time: "17:00", hours: 8 },
    { id: "c", date: "2027-01-02", type: "ferie", start_time: "", end_time: "", hours: 7.25 },
    { id: "d", date: "2027-01-02", type: "ferie", start_time: "", end_time: "", hours: 7.25 }
  ];
  const result = vm.runInNewContext(
    source + "\nmergeTurni(input)",
    { isWorkEntry: shift => shift.type === "lavoro", input }
  );

  assert.deepEqual(Array.from(result, shift => shift.id), ["a", "b", "c", "d"]);
});
