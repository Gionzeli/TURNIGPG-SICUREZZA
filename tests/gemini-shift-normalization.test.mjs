import test from "node:test";
import assert from "node:assert/strict";
import { normalizeShifts } from "../src/core/privacy/gemini-shift-normalization.mjs";

test("preserves smonto and weekly/compensatory worked rest types",()=>{
 const result=normalizeShifts({shifts:[
  {date:"2026-09-10",type:"smonto"},
  {date:"2026-09-11",type:"riposo_lavorato",start_time:"06:00",end_time:"14:00"},
  {date:"2026-09-12",type:"riposo_compensativo_lavorato",start_time:"06:00",end_time:"14:00"},
  {date:"2026-09-13",type:"riposo_compensativo"}
 ]});
 assert.deepEqual(result.shifts.map(x=>x.type),["smonto","riposo_lavorato","riposo_compensativo_lavorato","riposo_compensativo"]);
 assert.deepEqual(result.shifts.map(x=>x.rest_role),["smonto","weekly_rest","compensatory_rest","compensatory_rest"]);
 assert.ok(result.shifts.every(x=>x.cycle_basis==="explicit_pdf"));
});

test("does not turn unknown or incomplete rest labels into ordinary work shifts",()=>{
 const result=normalizeShifts({shifts:[
  {date:"2026-09-10",type:"riposo aziendale"},
  {date:"2026-09-11",type:"turno",start_time:"06:00"},
  {date:"2026-09-12",type:"",start_time:"",end_time:""}
 ]});
 assert.deepEqual(result.shifts,[]);
});

test("validates calendar dates and timed worked-rest intervals",()=>{
 const result=normalizeShifts({shifts:[
  {date:"2026-02-30",type:"riposo"},
  {date:"2026-09-10",type:"riposo_lavorato"},
  {date:"2026-09-11",type:"turno",start_time:"06:00",end_time:"14:00"}
 ]});
 assert.equal(result.shifts.length,1);
 assert.equal(result.shifts[0].date,"2026-09-11");
});

test("keeps explicitly supplied rest role and ignores unsafe role labels",()=>{
 const result=normalizeShifts({shifts:[
  {date:"2026-09-10",type:"riposo",rest_role:"weekly_rest",cycle_basis:"explicit_pdf"},
  {date:"2026-09-11",type:"riposo",rest_role:"Mario Rossi",cycle_basis:"private"}
 ]});
 assert.equal(result.shifts[0].rest_role,"weekly_rest");
 assert.equal(result.shifts[1].rest_role,undefined);
 assert.equal(result.shifts[1].cycle_basis,undefined);
});
