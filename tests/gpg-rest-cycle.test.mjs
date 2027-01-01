import test from "node:test";
import assert from "node:assert/strict";
import { classifyGpgRestDays } from "../src/core/payroll/gpg-rest-cycle.mjs";

test("PDF causals are authoritative and are never rewritten from adjacent shifts", () => {
  const result = classifyGpgRestDays([
    {date:"2026-11-13",type:"riposo_lavorato",start_time:"22:00",end_time:"06:00",hours:8},
    {date:"2026-11-14",type:"riposo_compensativo",hours:0},
    {date:"2026-11-15",type:"turno",start_time:"06:00",end_time:"18:00",hours:12}
  ]);
  assert.equal(result[0].type,"riposo_lavorato");
  assert.equal(result[0].rest_role,"weekly_rest");
  assert.equal(result[0].rest_worked,true);
  assert.equal(result[1].type,"riposo_compensativo");
  assert.equal(result[1].rest_role,"compensatory_rest");
  assert.equal(result[1].rest_worked,false);
  assert.equal(result[2].type,"turno");
  assert.equal(result[2].rest_role,undefined);
  assert.equal(result[2].cycle_basis,undefined);
});

test("generic rest after a daytime shift is weekly rest", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-10",type:"turno",start_time:"06:00",end_time:"14:00"},
    {date:"2026-09-11",type:"riposo"}
  ]);
  assert.equal(result[1].rest_role,"weekly_rest");
  assert.equal(result[1].cycle_basis,"inferred_previous_shift");
});

test("generic rest after a night shift is smonto", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-10",type:"turno",start_time:"22:00",end_time:"06:00"},
    {date:"2026-09-11",type:"riposo"}
  ]);
  assert.equal(result[1].rest_role,"smonto");
  assert.equal(result[1].cycle_basis,"inferred_previous_shift");
});

test("explicit PDF rest, compensatory rest and smonto retain their exact causals", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-10",type:"riposo"},
    {date:"2026-09-11",type:"riposo_compensativo"},
    {date:"2026-09-12",type:"smonto"}
  ]);
  assert.deepEqual(result.map(x=>x.type),["riposo","riposo_compensativo","smonto"]);
  assert.deepEqual(result.map(x=>x.rest_role),["rest_unspecified","compensatory_rest","smonto"]);
  assert.ok(result.every(x=>x.cycle_basis==="explicit_pdf" || x.cycle_basis==="unresolved_previous_shift"));
});

test("generic rest remains unresolved after mixed or incomplete prior shifts", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-10",type:"turno",start_time:"06:00",end_time:"14:00"},
    {date:"2026-09-10",type:"turno",start_time:"22:00",end_time:"06:00"},
    {date:"2026-09-11",type:"riposo"}
  ]);
  assert.equal(result[2].rest_role,"rest_unspecified");
  assert.equal(result[2].cycle_basis,"unresolved_previous_shift");
});

test("ferie, requests, permessi and unknown company labels are preserved verbatim", () => {
  const input = [
    {date:"2026-09-10",type:"ferie"},
    {date:"2026-09-11",type:"richiesta ferie"},
    {date:"2026-09-12",type:"permesso"},
    {date:"2026-09-13",type:"riposo aziendale speciale"}
  ];
  const result = classifyGpgRestDays(input);
  assert.deepEqual(result.map(x=>x.type),input.map(x=>x.type));
  assert.ok(result.every(x=>x.rest_role===undefined));
});

test("invalid dates remain unchanged and invalid input is rejected", () => {
  const input = [{date:"2026-02-30",type:"riposo"}];
  assert.deepEqual(classifyGpgRestDays(input),input);
  assert.throws(()=>classifyGpgRestDays(null),/array/);
});


test("generic PDF TURNO DI RIPOSO after a night shift is classified as smonto", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-10",type:"turno",start_time:"22:00",end_time:"06:00"},
    {date:"2026-09-11",type:"riposo",label:"TURNO DI RIPOSO",cycle_basis:"explicit_pdf"}
  ]);
  assert.equal(result[1].rest_role,"smonto");
  assert.equal(result[1].cycle_basis,"inferred_previous_shift");
  assert.equal(result[1].rest_worked,false);
});

test("generic PDF TURNO DI RIPOSO after a morning shift is weekly rest", () => {
  const result = classifyGpgRestDays([
    {date:"2026-09-10",type:"turno",start_time:"06:00",end_time:"14:00"},
    {date:"2026-09-11",type:"riposo",label:"TURNO DI RIPOSO",cycle_basis:"explicit_pdf"}
  ]);
  assert.equal(result[1].rest_role,"weekly_rest");
  assert.equal(result[1].cycle_basis,"inferred_previous_shift");
});


test("recognizes both legacy and PDF weekly-rest worked labels",()=>{
 const result=classifyGpgRestDays([
  {date:"2026-09-10",type:"turno_riposo",start_time:"06:00",end_time:"14:00"},
  {date:"2026-09-11",type:"riposo_lavorato",start_time:"06:00",end_time:"14:00"}
 ]);
 assert.deepEqual(result.map(x=>x.rest_role),["weekly_rest","weekly_rest"]);
 assert.deepEqual(result.map(x=>x.rest_worked),[true,true]);
 assert.ok(result.every(x=>x.cycle_basis==="explicit_pdf"));
});

test("classifies compensatory rest worked separately from weekly rest",()=>{
 const result=classifyGpgRestDays([
  {date:"2026-09-10",type:"riposo_compensativo_lavorato",start_time:"06:00",end_time:"14:00"}
 ]);
 assert.equal(result[0].rest_role,"compensatory_rest");
 assert.equal(result[0].rest_worked,true);
 assert.equal(result[0].cycle_basis,"explicit_pdf");
});


test("user-confirmed compensatory rest remains separate and worked",()=>{
 const result=classifyGpgRestDays([
  {date:"2026-09-10",type:"turno",rest_role:"compensatory_rest",rest_worked:true,cycle_basis:"user_confirmed",start_time:"06:00",end_time:"14:00"}
 ]);
 assert.equal(result[0].rest_role,"compensatory_rest");
 assert.equal(result[0].rest_worked,true);
 assert.equal(result[0].cycle_basis,"user_confirmed");
});

test("legacy turno_riposo remains worked when explicit role metadata is already attached",()=>{
 const result=classifyGpgRestDays([
  {date:"2026-09-10",type:"turno_riposo",rest_role:"weekly_rest",cycle_basis:"explicit_pdf",start_time:"06:00",end_time:"14:00"}
 ]);
 assert.equal(result[0].rest_role,"weekly_rest");
 assert.equal(result[0].rest_worked,true);
});



test("contiguous PDF segments forming a night shift classify the following rest as smonto",()=>{
 const result=classifyGpgRestDays([
  {date:"2026-09-10",type:"turno",start_time:"18:00",end_time:"22:00"},
  {date:"2026-09-10",type:"turno",start_time:"22:00",end_time:"06:00"},
  {date:"2026-09-11",type:"riposo"}
 ]);
 assert.equal(result[2].rest_role,"smonto");
 assert.equal(result[2].cycle_basis,"inferred_previous_shift");
});

test("contiguous daytime PDF segments remain a daytime shift before weekly rest",()=>{
 const result=classifyGpgRestDays([
  {date:"2026-09-10",type:"turno",start_time:"06:00",end_time:"14:00"},
  {date:"2026-09-10",type:"turno",start_time:"14:00",end_time:"18:00"},
  {date:"2026-09-11",type:"riposo"}
 ]);
 assert.equal(result[2].rest_role,"weekly_rest");
});

test("separate daytime and nighttime duties on the same date remain ambiguous",()=>{
 const result=classifyGpgRestDays([
  {date:"2026-09-10",type:"turno",start_time:"06:00",end_time:"14:00"},
  {date:"2026-09-10",type:"turno",start_time:"22:00",end_time:"06:00"},
  {date:"2026-09-11",type:"riposo"}
 ]);
 assert.equal(result[2].rest_role,"rest_unspecified");
 assert.equal(result[2].cycle_basis,"unresolved_previous_shift");
});


test("explicit evidence marks generic weekly rest as worked without changing its role",()=>{
 const result=classifyGpgRestDays([
  {date:"2026-12-05",type:"riposo",rest_role:"weekly_rest",is_rest_not_enjoyed:true,start_time:"06:00",end_time:"18:00",hours:12}
 ]);
 assert.equal(result[0].rest_role,"weekly_rest");
 assert.equal(result[0].rest_worked,true);
});

test("explicit evidence marks compensatory rest as worked and keeps it distinct",()=>{
 const result=classifyGpgRestDays([
  {date:"2026-12-13",type:"riposo_compensativo",rest_role:"compensatory_rest",is_rest_not_enjoyed:true,start_time:"06:00",end_time:"14:00",hours:8}
 ]);
 assert.equal(result[0].rest_role,"compensatory_rest");
 assert.equal(result[0].rest_worked,true);
});


test("explicit December confirmations distinguish weekly rest from compensatory rest and preserve the original turno", () => {
 const result = classifyGpgRestDays([
  {date:"2026-12-07",type:"turno",start_time:"18:00",end_time:"06:00"},
  {date:"2026-12-08",type:"turno"},
  ...["2026-12-09","2026-12-10","2026-12-11","2026-12-12","2026-12-13","2026-12-14"].map(date=>({date,type:"turno",start_time:"06:00",end_time:"14:00"})),
  {date:"2026-12-15",type:"turno",start_time:"06:00",end_time:"14:00"},
  {date:"2026-12-16",type:"turno"}
 ], {confirmedWeeklyRestDates:["2026-12-07","2026-12-15"],confirmedCompensatoryRestDates:["2026-12-08","2026-12-16"]});
 assert.equal(result.find(x=>x.date==="2026-12-07").rest_role,"weekly_rest");
 assert.equal(result.find(x=>x.date==="2026-12-08").rest_role,"compensatory_rest");
 assert.equal(result.find(x=>x.date==="2026-12-15").rest_role,"weekly_rest");
 assert.equal(result.find(x=>x.date==="2026-12-16").rest_role,"compensatory_rest");
 assert.equal(result.find(x=>x.date==="2026-12-07").rest_worked,true);
 assert.equal(result.find(x=>x.date==="2026-12-15").rest_worked,true);
 assert.ok(result.every(x=>x.type==="turno"));
});


test("after six worked days from a compensatory rest, the next plain turns become weekly and compensatory rest, then the cycle can continue", () => {
 const shifts = [
  {date:"2026-12-18",type:"riposo_compensativo"},
  ...["2026-12-19","2026-12-20","2026-12-21","2026-12-22","2026-12-23","2026-12-24"].map(date=>({date,type:"turno",start_time:"06:00",end_time:"14:00"})),
  {date:"2026-12-25",type:"turno"},
  {date:"2026-12-26",type:"turno"},
  ...["2026-12-27","2026-12-28","2026-12-29","2026-12-30","2026-12-31","2027-01-01"].map(date=>({date,type:"turno",start_time:"06:00",end_time:"14:00"})),
  {date:"2027-01-02",type:"turno"},
  {date:"2027-01-03",type:"turno"}
 ];
 const result=classifyGpgRestDays(shifts);
 assert.equal(result.find(x=>x.date==="2026-12-25").rest_role,"weekly_rest");
 assert.equal(result.find(x=>x.date==="2026-12-26").rest_role,"compensatory_rest");
 assert.equal(result.find(x=>x.date==="2027-01-02").rest_role,"weekly_rest");
 assert.equal(result.find(x=>x.date==="2027-01-03").rest_role,"compensatory_rest");
 assert.equal(result.find(x=>x.date==="2026-12-25").rest_worked,false);
 assert.equal(result.find(x=>x.date==="2026-12-26").rest_worked,false);
});


test("the day after an identified weekly rest is compensatory, then six workdays restart the cycle", () => {
 const shifts = [
  {date:"2026-12-07",type:"riposo",rest_role:"weekly_rest",cycle_basis:"explicit_pdf"},
  {date:"2026-12-08",type:"turno"},
  ...["2026-12-09","2026-12-10","2026-12-11","2026-12-12","2026-12-13","2026-12-14"].map(date=>({date,type:"turno",start_time:"06:00",end_time:"14:00"})),
  {date:"2026-12-15",type:"turno"},
  {date:"2026-12-16",type:"turno"}
 ];
 const result=classifyGpgRestDays(shifts);
 assert.equal(result.find(x=>x.date==="2026-12-08").rest_role,"compensatory_rest");
 assert.equal(result.find(x=>x.date==="2026-12-15").rest_role,"weekly_rest");
 assert.equal(result.find(x=>x.date==="2026-12-16").rest_role,"compensatory_rest");
});


test("23 December 2026 is the user-confirmed worked weekly rest, not an inferred day off", () => {
 const result=classifyGpgRestDays([
  {date:"2026-12-16",type:"turno",rest_role:"compensatory_rest",cycle_basis:"user_confirmed"},
  ...["2026-12-17","2026-12-18","2026-12-19","2026-12-20","2026-12-21","2026-12-22"].map(date=>({date,type:"turno",start_time:"06:00",end_time:"14:00"})),
  {date:"2026-12-23",type:"turno_riposo",start_time:"18:00",end_time:"06:00",hours:12,rest_worked:true,rest_role:"weekly_rest",cycle_basis:"user_confirmed"},
  {date:"2026-12-24",type:"riposo_compensativo"}
 ], {confirmedWeeklyRestDates:["2026-12-23"]});
 const workedRest=result.find(x=>x.date==="2026-12-23");
 assert.equal(workedRest.type,"turno_riposo");
 assert.equal(workedRest.rest_role,"weekly_rest");
 assert.equal(workedRest.rest_worked,true);
 assert.equal(workedRest.start_time,"18:00");
 assert.equal(workedRest.end_time,"06:00");
 assert.equal(result.find(x=>x.date==="2026-12-24").rest_role,"compensatory_rest");
});


test("le tre date confermate di dicembre sono riposi settimanali lavorati anche se importate come turno generico",()=>{
 const dates=["2026-12-07","2026-12-15","2026-12-23"];
 const result=classifyGpgRestDays(dates.map(date=>({date,type:"turno",start_time:"06:00",end_time:"18:00"})),{confirmedWeeklyRestDates:dates});
 for(const date of dates){const row=result.find(x=>x.date===date);assert.equal(row.rest_role,"weekly_rest");assert.equal(row.rest_worked,true);assert.equal(row.cycle_basis,"user_confirmed");}
});


test("una data confermata come riposo settimanale lavorato conserva la causale anche se manca l'orario",()=>{
 const result=classifyGpgRestDays([{date:"2026-12-07",type:"turno",hours:0}],{confirmedWeeklyRestDates:["2026-12-07"],confirmedWorkedRestDates:["2026-12-07"]});
 const row=result.find(x=>x.date==="2026-12-07");
 assert.equal(row.rest_role,"weekly_rest");
 assert.equal(row.rest_worked,true);
 assert.equal(row.cycle_basis,"user_confirmed");
});
