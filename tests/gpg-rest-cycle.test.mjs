import test from "node:test";
import assert from "node:assert/strict";
import { classifyGpgRestDays } from "../src/core/payroll/gpg-rest-cycle.mjs";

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
