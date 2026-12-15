import test from "node:test";
import assert from "node:assert/strict";
import { classifyGpgRestDays } from "../src/core/payroll/gpg-rest-cycle.mjs";
import { reconcileWorkedRestQuantityEvidence } from "../src/core/payroll/payroll-rest-quantity-evidence.mjs";
import { __test as readerTest } from "../local-document-reader.js";
import { __test as shiftReaderTest } from "../shift-document-reader.js";

test("a rest day after a morning shift remains weekly rest", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-17",type:"turno",start_time:"06:00",end_time:"14:00",hours:8,post:"Varco"},
    {date:"2026-09-18",type:"riposo",hours:0,post:""}
  ]);
  assert.equal(result[1].rest_role,"weekly_rest");
});

test("a rest day after an overnight shift is smonto, not weekly rest", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-17",type:"turno",start_time:"22:00",end_time:"06:00",hours:8,post:"Varco"},
    {date:"2026-09-18",type:"riposo",hours:0,post:""}
  ]);
  assert.equal(result[1].rest_role,"smonto");
  assert.equal(result[1].cycle_basis,"previous_day_overnight");
});

test("explicit compensatory rest stays compensatory", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-17",type:"turno",start_time:"22:00",end_time:"06:00",hours:8,post:"Varco"},
    {date:"2026-09-18",type:"riposo_compensativo",hours:0,post:""}
  ]);
  assert.equal(result[1].rest_role,"compensatory_rest");
});

test("worked shifts are not relabeled and missing rest days are never invented", () => {
  const input = [{date:"2026-09-17",type:"turno",start_time:"06:00",end_time:"14:00",hours:8,post:"Varco"}];
  const result = classifyGpgRestDays(input);
  assert.equal(result.length,1);
  assert.equal(result[0].rest_role,undefined);
});

test("invalid dates and non-array input are handled safely", () => {
  assert.deepEqual(classifyGpgRestDays([{date:"2026-02-30",type:"riposo"}]),[{date:"2026-02-30",type:"riposo"}]);
  assert.throws(()=>classifyGpgRestDays(null),/array/);
});

// Integration smoke test against the production parser.
test("real shift parser output is classified by the integrated 6+1+1 reader", () => {
  const parsed = readerTest.parseShifts([
    "17/09/2026 06:00 14:00 VARCO PRINCIPALE",
    "18/09/2026 RIPOSO",
    "19/09/2026 RIPOSO COMPENSATIVO"
  ].join("\n"));
  const classified = classifyGpgRestDays(parsed);
  assert.equal(classified[1].rest_role, "weekly_rest");
  assert.equal(classified[2].rest_role, "compensatory_rest");
});

test("an explicitly labeled smonto in a shift PDF stays smonto", () => {
  const parsed = shiftReaderTest.parseShiftCandidates(
    "18/09/2026 SMONTO"
  );
  const classified = classifyGpgRestDays(parsed);
  assert.equal(classified[0].type, "riposo");
  assert.equal(classified[0].rest_role, "smonto");
  assert.equal(classified[0].cycle_basis, "explicit_pdf");
});

test("explicit worked weekly-rest shifts remain weekly rest even after a night shift", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-17",type:"turno",start_time:"22:00",end_time:"06:00",hours:8,post:"Varco"},
    {date:"2026-09-18",type:"riposo_lavorato",start_time:"06:00",end_time:"14:00",hours:8,post:"Varco"}
  ]);
  assert.equal(result[1].rest_role,"weekly_rest");
  assert.equal(result[1].cycle_basis,"explicit_pdf");
});

test("shift PDF parser marks an explicitly labeled worked weekly rest", () => {
  const parsed = shiftReaderTest.parseShiftCandidates(
    "18/09/2026 TURNO DI RIPOSO 06:00 14:00 VARCO PRINCIPALE"
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].type, "riposo_lavorato");
  const classified = classifyGpgRestDays(parsed);
  assert.equal(classified[0].rest_role, "weekly_rest");
});

test("shift PDF parser marks an explicitly worked compensatory rest", () => {
  const parsed = shiftReaderTest.parseShiftCandidates(
    "19/09/2026 RIPOSO COMPENSATIVO LAVORATO 06:00 14:00 VARCO PRINCIPALE"
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].type, "riposo_compensativo_lavorato");
  const classified = classifyGpgRestDays(parsed);
  assert.equal(classified[0].rest_role, "compensatory_rest");
});

test("worked compensatory rest is counted separately from worked weekly rest", () => {
  const result = reconcileWorkedRestQuantityEvidence({
    payrollLines: [{label:"Riposi non goduti",quantity:"2,00",unit:"GG"}],
    shifts: [
      {date:"2026-09-10",type:"riposo_lavorato",rest_role:"weekly_rest"},
      {date:"2026-09-19",type:"riposo_compensativo_lavorato",rest_role:"compensatory_rest"}
    ]
  });
  assert.equal(result.explicitWorkedWeeklyRestDays, 1);
  assert.equal(result.explicitWorkedCompensatoryRestDays, 1);
  assert.equal(result.status, "matched");
});

test("preserves an explicitly sourced compensatory role even when PDF label is generic rest", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-17",type:"turno",start_time:"22:00",end_time:"06:00",hours:8,post:"Varco"},
    {date:"2026-09-18",type:"riposo",rest_role:"compensatory_rest",cycle_basis:"explicit_pdf",hours:0,post:""}
  ]);
  assert.equal(result[1].rest_role,"compensatory_rest");
  assert.equal(result[1].cycle_basis,"explicit_pdf");
});


test("the second +1 after a morning rest is compensatory", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-17",type:"turno",start_time:"06:00",end_time:"14:00",hours:8,post:"Varco"},
    {date:"2026-09-18",type:"riposo",hours:0,post:""},
    {date:"2026-09-19",type:"riposo",hours:0,post:""}
  ]);
  assert.equal(result[1].rest_role,"weekly_rest");
  assert.equal(result[2].rest_role,"compensatory_rest");
  assert.equal(result[2].cycle_basis,"previous_day_rest_in_6_1_1_cycle");
});

test("the second +1 after a night smonto is compensatory", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-17",type:"turno",start_time:"22:00",end_time:"06:00",hours:8,post:"Varco"},
    {date:"2026-09-18",type:"riposo",hours:0,post:""},
    {date:"2026-09-19",type:"riposo",hours:0,post:""}
  ]);
  assert.equal(result[1].rest_role,"smonto");
  assert.equal(result[2].rest_role,"compensatory_rest");
});


test("Securpol confirmed sequence: night, smonto mislabeled compensatory, then worked compensatory day", () => {
  const result = classifyGpgRestDays([
    {date:"2026-11-13",type:"turno",start_time:"22:00",end_time:"06:00",hours:8,post:"Farmacia Modugno"},
    {date:"2026-11-14",type:"riposo_compensativo",hours:0,post:""},
    {date:"2026-11-15",type:"turno",start_time:"06:00",end_time:"18:00",hours:12,post:"Psichiatria"}
  ]);
  assert.equal(result[1].rest_role,"smonto");
  assert.equal(result[1].cycle_basis,"user_confirmed_previous_day_overnight");
  assert.equal(result[2].rest_role,"compensatory_rest");
  assert.equal(result[2].rest_worked,true);
  assert.equal(result[2].cycle_basis,"user_confirmed_second_plus_one_worked");
});
