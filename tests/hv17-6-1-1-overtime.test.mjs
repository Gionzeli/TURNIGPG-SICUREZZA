import test from "node:test";
import assert from "node:assert/strict";
import { analyzeHv17SixPlusOnePlusOne } from "../src/core/payroll/hv17-6-1-1-overtime.mjs";

test("does not apply 6+1+1 daily analysis unless schedule system is explicit", () => {
  const result=analyzeHv17SixPlusOnePlusOne({shifts:[{date:"2026-09-18",start_time:"06:00",end_time:"15:00"}]});
  assert.equal(result.status,"not_applicable");
  assert.equal(result.totalCandidateMinutes,0);
});

test("uses 7h15 daily limit for explicitly selected 6+1+1 system", () => {
  const result=analyzeHv17SixPlusOnePlusOne({
    scheduleSystem:"6+1+1",
    shifts:[{date:"2026-09-18",start_time:"06:00",end_time:"15:00"}]
  });
  assert.equal(result.days[0].workedMinutes,540);
  assert.equal(result.days[0].normalLimitMinutes,435);
  assert.equal(result.days[0].candidateMinutes,105);
  assert.equal(result.days[0].status,"candidate_requires_authorization");
});

test("aggregates multiple posts on the same service date", () => {
  const result=analyzeHv17SixPlusOnePlusOne({
    scheduleSystem:"6+1+1",
    shifts:[
      {date:"2026-09-18",start_time:"06:00",end_time:"10:00"},
      {date:"2026-09-18",start_time:"11:00",end_time:"15:00"}
    ]
  });
  assert.equal(result.days.length,1);
  assert.equal(result.days[0].workedMinutes,480);
  assert.equal(result.days[0].candidateMinutes,45);
});

test("keeps overnight work on its service date and records authorization separately", () => {
  const result=analyzeHv17SixPlusOnePlusOne({
    scheduleSystem:"6+1+1",
    authorizedOvertimeDates:["2026-09-18"],
    shifts:[{date:"2026-09-18",start_time:"22:00",end_time:"07:00"}]
  });
  assert.equal(result.days[0].workedMinutes,540);
  assert.equal(result.days[0].candidateMinutes,105);
  assert.equal(result.days[0].authorization,"recorded");
  assert.equal(result.days[0].status,"candidate_authorized");
});

test("never labels smonto or rest rows as worked time without clock times", () => {
  const result=analyzeHv17SixPlusOnePlusOne({
    scheduleSystem:"6+1+1",
    shifts:[{date:"2026-09-18",type:"smonto"},{date:"2026-09-19",type:"riposo_compensativo"}]
  });
  assert.equal(result.days.length,0);
});

test("excludes timed leave and rest-only rows from worked overtime candidates", () => {
  const report = analyzeHv17SixPlusOnePlusOne({
    scheduleSystem: "6+1+1",
    shifts: [
      { date: "2026-09-18", type: "turno", start_time: "06:00", end_time: "14:00" },
      { date: "2026-09-18", type: "ferie", start_time: "14:00", end_time: "22:00" }
    ]
  });
  assert.equal(report.totalWorkedMinutes, 480);
  assert.equal(report.totalCandidateMinutes, 45);
});

test("includes user-confirmed generic worked rest in overtime time totals", () => {
  const result = analyzeHv17SixPlusOnePlusOne({
    scheduleSystem: "6+1+1",
    shifts: [{
      date: "2026-09-18", type: "riposo", rest_role: "weekly_rest",
      rest_worked: true, cycle_basis: "user_confirmed",
      start_time: "06:00", end_time: "14:00"
    }]
  });
  assert.equal(result.totalWorkedMinutes, 480);
});
