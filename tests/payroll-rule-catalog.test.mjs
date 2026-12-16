import test from "node:test";
import assert from "node:assert/strict";
import {
  PAYROLL_RULES,
  calculateMealVouchers,
  calculateMealVouchersFromShifts,
  eligibleMealVoucherDates,
  findApplicableRules,
  validateRule
} from "../src/core/payroll/rule-catalog.mjs";

test("GPG receives one meal voucher per unique service date", () => {
  const result = calculateMealVouchers({
    section: "gpg",
    serviceDates: ["2026-09-18", "2026-09-18", "2026-09-19", "2026-09-26"]
  });
  assert.deepEqual(result.dates, ["2026-09-18", "2026-09-19", "2026-09-26"]);
  assert.equal(result.count, 3);
  assert.equal(result.unitAmount, 5.29);
  assert.equal(result.total, 15.87);
});

test("security and portierato never receive GPG meal voucher", () => {
  for (const section of ["security", "portierato"]) {
    assert.deepEqual(calculateMealVouchers({ section, serviceDates: ["2026-09-18"] }), {
      count: 0, unitAmount: 0, total: 0, dates: []
    });
  }
});

test("pending overtime rules are not returned as applicable", () => {
  assert.deepEqual(findApplicableRules({
    section: "gpg", date: "2026-09-18", code: "overtime"
  }), []);
});

test("rule catalog contains only valid rule records", () => {
  for (const rule of PAYROLL_RULES) assert.deepEqual(validateRule(rule), []);
});

test("invalid dates are rejected", () => {
  assert.throws(() => findApplicableRules({ section: "gpg", date: "2026-02-30" }), /real ISO date/);
});


test("voucher eligibility requires actual GPG work with positive hours and a post", () => {
 const shifts=[
 {date:"2026-09-18",type:"turno",hours:8,post:"Varco"},{date:"2026-09-18",type:"turno",hours:4,post:"Ronda"},
 {date:"2026-09-19",type:"turno_riposo",hours:6,post:"Varco",is_rest_not_enjoyed:true},
 {date:"2026-09-20",type:"riposo_lavorato",hours:7,post:"Varco"},
 {date:"2026-09-20",type:"riposo_compensativo_lavorato",hours:2,post:"Ronda"},
 {date:"2026-09-20",type:"smonto",hours:0,post:""},
 {date:"2026-09-20",type:"ferie",hours:8,post:"Varco"},{date:"2026-09-21",type:"turno",hours:0,post:"Varco"},
 {date:"2026-09-22",type:"turno",hours:8,post:""},{date:"2026-09-23",type:"riposo_compensativo",hours:0,post:""},
 {date:"2026-09-24",type:"turno",hours:8,post:"Varco"}];
 assert.deepEqual(eligibleMealVoucherDates({section:"gpg",shifts}),["2026-09-18","2026-09-19","2026-09-20","2026-09-24"]);
 const result=calculateMealVouchersFromShifts({section:"gpg",shifts}); assert.equal(result.count,4); assert.equal(result.total,21.16);
 assert.deepEqual(eligibleMealVoucherDates({section:"security",shifts}),[]);
});

test("HV17 premium categories remain explicitly pending until their conditions are verified", () => {
  for (const code of ["overtime","night","sunday","holiday","sixth_day","worked_rest"]) {
    assert.deepEqual(findApplicableRules({section:"gpg",date:"2026-09-18",code}),[]);
  }
  const rules=PAYROLL_RULES.filter(rule=>rule.section==="gpg" && ["overtime","night","sunday","holiday","sixth_day","worked_rest"].includes(rule.code));
  assert.equal(rules.length,6);
  for (const rule of rules) {
    assert.equal(rule.status,"pending_verification");
    assert.equal(rule.amount,null);
    assert.ok(rule.conditions.length>0);
    assert.ok(rule.sourceReferences.length>0);
  }
});
