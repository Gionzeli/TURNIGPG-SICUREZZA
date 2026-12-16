import test from "node:test";
import assert from "node:assert/strict";
import { allocateHv17GpgPremiumMinutes } from "../src/core/payroll/hv17-gpg-premium-allocation.mjs";

const segment = { id: "sun", startMinute: 0, endMinute: 480, sunday: true };

test("allocates separate, non-overlapping weekday overtime and holiday-work intervals", () => {
  const result = allocateHv17GpgPremiumMinutes({
    segments: [{...segment, sunday:false}],
    allocations: [
      {segmentId:"sun",category:"holiday_work",startMinute:0,endMinute:240},
      {segmentId:"sun",category:"overtime_weekday",startMinute:240,endMinute:300}
    ]
  });
  assert.equal(result.premiumMinutes.holiday_work,240);
  assert.equal(result.premiumMinutes.overtime_weekday,60);
  assert.equal(result.allocatedPremiumMinutes,300);
});

test("rejects duplicate premium minutes even when categories differ", () => {
  assert.throws(() => allocateHv17GpgPremiumMinutes({
    segments:[segment],
    allocations:[
      {segmentId:"sun",category:"overtime_weekly_rest",startMinute:60,endMinute:180},
      {segmentId:"sun",category:"overtime_holiday",startMinute:120,endMinute:240}
    ]
  }), /same minutes/);
});

test("rejects intervals outside the source segment", () => {
  assert.throws(() => allocateHv17GpgPremiumMinutes({
    segments:[segment],
    allocations:[{segmentId:"sun",category:"overtime_weekday",startMinute:470,endMinute:490}]
  }), /inside its source segment/);
});

test("calculates Sunday allowance separately and flags unresolved cumulation", () => {
  const result = allocateHv17GpgPremiumMinutes({
    segments:[segment],
    allocations:[{segmentId:"sun",category:"overtime_weekly_rest",startMinute:0,endMinute:120}],
    sundayRateCentsPerHour: 71
  });
  assert.equal(result.sunday.minutes,480);
  assert.equal(result.sunday.amountCents,568);
  assert.equal(result.sunday.cumulationStatus,"pending_contractual_cumulation_review");
});

test("does not apply Sunday allowance to non-Sunday segments", () => {
  const result = allocateHv17GpgPremiumMinutes({
    segments:[{...segment,sunday:false}]
  });
  assert.equal(result.sunday.minutes,0);
  assert.equal(result.sunday.amountCents,null);
  assert.equal(result.sunday.cumulationStatus,"no_premium_overlap");
});

test("rejects duplicate segment ids and malformed allocation intervals", () => {
  assert.throws(() => allocateHv17GpgPremiumMinutes({segments:[segment,segment]}), /unique/);
  assert.throws(() => allocateHv17GpgPremiumMinutes({
    segments:[segment],allocations:[{segmentId:"sun",category:"unknown",startMinute:0,endMinute:10}]
  }), /valid interval/);
});

test("does not claim premium calculation when no explicit percentage intervals are supplied", () => {
  const result = allocateHv17GpgPremiumMinutes({ segments: [segment] });
  assert.equal(result.status, "awaiting_explicit_allocation");
  assert.equal(result.allocatedPremiumMinutes, 0);
  assert.equal(result.premiumMinutes.overtime_weekly_rest, 0);
  assert.equal(result.sunday.minutes, 480);
  assert.equal(result.sunday.amountCents, 568);
});

test("Securpol September regression: 16 Sunday hours produce the separate 11.36 euro allowance", () => {
  const result = allocateHv17GpgPremiumMinutes({
    segments: [
      { id: "september-sunday-a", startMinute: 360, endMinute: 840, sunday: true },
      { id: "september-sunday-b", startMinute: 840, endMinute: 1320, sunday: true }
    ],
    sundayRateCentsPerHour: 71
  });
  assert.equal(result.status, "awaiting_explicit_allocation");
  assert.equal(result.sunday.minutes, 960);
  assert.equal(result.sunday.amountCents, 1136);
});


test("does not invent a Sunday allowance amount without an explicit verified rate", () => {
  const result = allocateHv17GpgPremiumMinutes({ segments: [segment] });
  assert.equal(result.sunday.minutes, 480);
  assert.equal(result.sunday.rateCentsPerHour, null);
  assert.equal(result.sunday.amountCents, null);
  assert.equal(result.sunday.status, "pending_verified_rate");
});
