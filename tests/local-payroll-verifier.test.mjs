import test from "node:test";
import assert from "node:assert/strict";
import { verifyPayrollAgainstShifts } from "../local-payroll-verifier.mjs";

const shifts = [
 { date:"2026-09-06", type:"turno", start_time:"06:00", end_time:"14:00", post:"Sede A", is_sunday:true },
 { date:"2026-09-06", type:"turno", start_time:"22:00", end_time:"06:00", post:"Sede B", is_night:true },
 { date:"2026-10-01", type:"turno", start_time:"08:00", end_time:"12:00", post:"Altro mese" }
];

test("calcola turni spezzati, notturni e domenicali nel solo mese richiesto", () => {
 const result = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"Zelano Gianfranco", month:"2026-09", hours:{ worked:16, night:8, sunday:10 } },
  shifts
 });
 assert.equal(result.status, "matched");
 assert.deepEqual(result.totals, { worked:16, night:8, sunday:10, holiday:null, byPost:{ "Sede A":8, "Sede B":8 } });
});

test("blocca il confronto tra dipendenti diversi", () => {
 const result = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"FILOGRANO KRISTIAN", month:"2026-09", hours:{ worked:16 } },
  shifts
 });
 assert.equal(result.status, "blocked");
 assert.equal(result.totals, null);
});

test("non inventa un confronto se il cedolino non fornisce ore", () => {
 const result = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"ZELANO GIANFRANCO", month:"2026-09", hours:{} },
  shifts
 });
 assert.equal(result.status, "review");
 assert.equal(result.totals.worked, 16);
 assert.equal(result.differences.length, 0);
});

test("rileva una differenza di ore dichiarate", () => {
 const result = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"ZELANO GIANFRANCO", month:"2026-09", hours:{ worked:15 } },
  shifts
 });
 assert.equal(result.status, "review");
 assert.deepEqual(result.differences[0], { category:"worked", shiftsHours:16, payrollHours:15, delta:1 });
});
