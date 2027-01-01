import test from "node:test";
import assert from "node:assert/strict";
import { analyzeGpgSixPlusOnePlusOne } from "../src/core/payroll/gpg-six-plus-one-plus-one-cycle.mjs";

const sixDays = Array.from({length:6},(_,i)=>({
  date: `2026-09-${String(10+i).padStart(2,"0")}`, type:"turno",
  start_time:"06:00", end_time:"14:00"
}));

test("confirms six work days, weekly rest after morning, then compensatory rest",()=>{
 const result=analyzeGpgSixPlusOnePlusOne([
  ...sixDays,
  {date:"2026-09-16",type:"riposo",rest_role:"weekly_rest"},
  {date:"2026-09-17",type:"riposo_compensativo",rest_role:"compensatory_rest"}
 ]);
 assert.equal(result.status,"confirmed");
 assert.equal(result.cycles[0].seventhRole,"weekly_rest");
 assert.equal(result.cycles[0].eighthRole,"compensatory_rest");
});

test("does not mistake smonto for weekly rest",()=>{
 const result=analyzeGpgSixPlusOnePlusOne([
  ...sixDays.slice(0,5),
  {date:"2026-09-15",type:"turno",start_time:"22:00",end_time:"06:00"},
  {date:"2026-09-16",type:"smonto",rest_role:"smonto"},
  {date:"2026-09-17",type:"riposo_compensativo",rest_role:"compensatory_rest"}
 ]);
 assert.equal(result.status,"insufficient_sequence");
 assert.equal(result.cycles.length,0);
});

test("flags a missing or misclassified compensatory day instead of inventing it",()=>{
 const result=analyzeGpgSixPlusOnePlusOne([
  ...sixDays,
  {date:"2026-09-16",type:"riposo",rest_role:"weekly_rest"},
  {date:"2026-09-17",type:"turno",start_time:"06:00",end_time:"14:00"}
 ]);
 assert.equal(result.status,"review");
 assert.equal(result.cycles[0].status,"cycle_needs_review");
 assert.ok(result.cycles[0].reasons.includes("riposo_compensativo_successivo_non_trovato"));
});

test("does not confirm incomplete sequences",()=>{
 assert.equal(analyzeGpgSixPlusOnePlusOne(sixDays).status,"insufficient_sequence");
});

test("keeps work performed on weekly and compensatory rest separately visible",()=>{
 const result=analyzeGpgSixPlusOnePlusOne([
  ...sixDays,
  {date:"2026-09-16",type:"riposo_lavorato",rest_role:"weekly_rest",rest_worked:true,start_time:"06:00",end_time:"14:00"},
  {date:"2026-09-17",type:"riposo_compensativo_lavorato",rest_role:"compensatory_rest",rest_worked:true,start_time:"06:00",end_time:"14:00"}
 ]);
 assert.equal(result.status,"confirmed");
 assert.equal(result.cycles[0].seventhWorked,true);
 assert.equal(result.cycles[0].eighthWorked,true);
});


test("counts six worked days between compensatory rest and the next worked weekly rest, then restarts",()=>{
 const days=[];
 for (const date of ["2026-12-01","2026-12-02","2026-12-03","2026-12-04","2026-12-05","2026-12-06"]) days.push({date,type:"turno"});
 days.push({date:"2026-12-07",type:"turno",rest_role:"weekly_rest",rest_worked:true});
 days.push({date:"2026-12-08",type:"turno",rest_role:"compensatory_rest",rest_worked:false});
 for (const date of ["2026-12-09","2026-12-10","2026-12-11","2026-12-12","2026-12-15","2026-12-16"]) days.push({date,type:"turno"});
 days.push({date:"2026-12-17",type:"turno",rest_role:"weekly_rest",rest_worked:false});
 days.push({date:"2026-12-18",type:"turno",rest_role:"compensatory_rest",rest_worked:false});
 for (const date of ["2026-12-19","2026-12-20","2026-12-21","2026-12-22","2026-12-23","2026-12-24"]) days.push({date,type:"turno"});
 days.push({date:"2026-12-25",type:"turno",rest_role:"weekly_rest",rest_worked:false});
 days.push({date:"2026-12-26",type:"turno",rest_role:"compensatory_rest",rest_worked:false});
 const result=analyzeGpgSixPlusOnePlusOne(days);
 assert.equal(result.status,"confirmed");
 assert.deepEqual(result.cycles.map(c=>c.workedDates.length),[6,6,6]);
 assert.equal(result.cycles[0].seventhDate,"2026-12-07");
 assert.equal(result.cycles[1].seventhDate,"2026-12-17");
 assert.equal(result.cycles[1].seventhWorked,false);
 assert.equal(result.cycles[1].eighthDate,"2026-12-18");
 assert.equal(result.cycles[2].seventhDate,"2026-12-25");
});
