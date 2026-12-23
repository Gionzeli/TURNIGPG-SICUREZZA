import test from "node:test";
import assert from "node:assert/strict";
import { segmentShiftTime, summarizeShiftTime, calculateVerifiedPremiums } from "../src/core/payroll/shift-premium-engine.mjs";

test("splits an overnight shift at midnight and preserves service date", () => {
  const result = segmentShiftTime({date:"2026-09-18",start_time:"22:00",end_time:"06:00"});
  assert.equal(result.length,2);
  assert.deepEqual(result.map(x=>x.minutes),[120,360]);
  assert.deepEqual(result.map(x=>x.calendarDate),["2026-09-18","2026-09-19"]);
  assert.ok(result.every(x=>x.serviceDate==="2026-09-18"));
  assert.deepEqual(result.map(x=>x.night),[true,true]);
});

test("splits day shift at night window boundaries", () => {
  const result=segmentShiftTime({date:"2026-09-18",start_time:"05:00",end_time:"07:00"});
  assert.deepEqual(result.map(x=>[x.minutes,x.night]),[[60,true],[60,false]]);
});

test("Sunday and holidays are classified by calendar date, not service date", () => {
  const result=segmentShiftTime({date:"2026-09-19",start_time:"22:00",end_time:"06:00"},{holidays:["2026-09-20"]});
  assert.equal(result[0].sunday,false);
  assert.equal(result[1].sunday,true);
  assert.equal(result[1].holiday,true);
});

test("summaries permit overlapping night, Sunday and holiday categories", () => {
  const result=summarizeShiftTime({date:"2026-09-19",start_time:"22:00",end_time:"06:00"},{holidays:["2026-09-20"]});
  assert.equal(result.totalMinutes,480);
  assert.equal(result.nightMinutes,480);
  assert.equal(result.sundayMinutes,360);
  assert.equal(result.holidayMinutes,360);
});

test("unverified premiums are reported, never guessed", () => {
  const result=calculateVerifiedPremiums({hourlyRateCents:1000,categories:{overtime:90,night:120},rules:[]});
  assert.equal(result.totalCents,0);
  assert.equal(result.hasPending,true);
  assert.ok(result.lines.every(x=>x.status==="pending_verification" && x.amountCents===null));
});

test("only source-verified percentage rules calculate a premium", () => {
  const result=calculateVerifiedPremiums({
    hourlyRateCents:1000,categories:{overtime:90},
    rules:[{id:"HV17-OT-TEST",code:"overtime",status:"source_verified",unit:"PERCENT",amount:25}]
  });
  assert.equal(result.totalCents,375);
  assert.deepEqual(result.lines[0],{code:"overtime",minutes:90,status:"calculated",ratePercent:25,amountCents:375,ruleId:"HV17-OT-TEST"});
});

test("invalid shift times and negative categories are rejected", () => {
  assert.throws(()=>segmentShiftTime({date:"2026-09-18",start_time:"25:00",end_time:"06:00"}),/valid HH:MM/);
  assert.throws(()=>calculateVerifiedPremiums({hourlyRateCents:1000,categories:{night:-1}}),/non-negative/);
});

test("recognizes Italian national holidays without a manually supplied date list", () => {
  const result = summarizeShiftTime({date:"2026-11-01",start_time:"08:00",end_time:"15:15"});
  assert.equal(result.holidayMinutes, 435);
  assert.equal(result.sundayMinutes, 435);
});

test("recognizes Easter Monday as an Italian national holiday", () => {
  const result = summarizeShiftTime({date:"2026-04-06",start_time:"08:00",end_time:"16:00"});
  assert.equal(result.holidayMinutes, 480);
});
