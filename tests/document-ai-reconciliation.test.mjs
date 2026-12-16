import test from "node:test";
import assert from "node:assert/strict";
import { createLocalOcrContext, reconcileDocumentExtractions } from "../src/core/privacy/document-ai-reconciliation.mjs";

test("OCR payroll context contains structured numeric data only and excludes personal evidence",()=>{
 const context=createLocalOcrContext("payroll",{
  values:{paga_base:1468.88,scatti:84.52,evil:"Mario Rossi",codice_fiscale:"RSSMRA..."},
  evidence:{paga_base:"Mario Rossi CF RSSMRA... IBAN IT00"},
  payroll_items:[{label:"Mario Rossi",competence:100}],
  attendance:{totals:{ordinary:160,ferie:8},days:[{date:"2026-09-01",ordinary_hours:8,employee:"Mario"}]}
 });
 assert.deepEqual(context.values,{paga_base:1468.88,scatti:84.52});
 assert.deepEqual(context.attendance.days,[{date:"2026-09-01",ordinary_hours:8}]);
 assert.equal(JSON.stringify(context).includes("Mario"),false);
 assert.equal(JSON.stringify(context).includes("RSSMRA"),false);
});

test("OCR shift context preserves dates, times and clean posts but drops identity-like posts",()=>{
 const context=createLocalOcrContext("shifts",{shifts:[
  {date:"2026-09-01",type:"turno",start_time:"06:00",end_time:"14:00",post:"Varco Ennio"},
  {date:"2026-09-02",type:"turno",start_time:"06:00",end_time:"14:00",post:"Mario Rossi matricola 12345678"},
  {date:"2026-09-03",type:"riposo",post:""}
 ]});
 assert.equal(context.shifts.length,3);
 assert.equal(context.shifts[0].post,"Varco Ennio");
 assert.equal(context.shifts[1].post,"");
});

test("reconciliation reports payroll discrepancies without automatically replacing OCR values",()=>{
 const result=reconcileDocumentExtractions("payroll",{values:{paga_base:1468.88,scatti:84.52}},{values:{paga_base:1468.88,scatti:85}});
 assert.equal(result.fields.paga_base.status,"match");
 assert.equal(result.fields.scatti.status,"mismatch");
 assert.equal(result.hasDiscrepancies,true);
 assert.equal(result.autoApplied,false);
});

test("reconciliation reports shift mismatches and unmatched rows",()=>{
 const result=reconcileDocumentExtractions("shifts",
  {shifts:[{date:"2026-09-01",type:"turno",start_time:"06:00",end_time:"14:00",post:"Varco Ennio"}]},
  {shifts:[{date:"2026-09-01",type:"turno",start_time:"06:00",end_time:"14:00",post:"Storelli"},{date:"2026-09-02",type:"riposo"}]});
 assert.equal(result.entries.find(x=>x.key.startsWith("2026-09-01"))?.status,"mismatch");
 assert.equal(result.entries.find(x=>x.key.startsWith("2026-09-02"))?.status,"gemini_only");
 assert.equal(result.autoApplied,false);
});

test("reconciliation allowlists payroll keys and strips extra personal fields from shift rows",()=>{
 const payroll=reconcileDocumentExtractions("payroll",
  {values:{paga_base:100,employee_name:"Mario Rossi"}},
  {values:{paga_base:101,iban:"IT00PRIVATE"}});
 assert.deepEqual(Object.keys(payroll.fields),["paga_base"]);
 const shifts=reconcileDocumentExtractions("shifts",
  {shifts:[{date:"2026-09-01",type:"turno",start_time:"06:00",end_time:"14:00",post:"Varco Ennio",employee_name:"Mario Rossi"}]},
  {shifts:[{date:"2026-09-01",type:"turno",start_time:"06:00",end_time:"14:00",post:"Varco Ennio",iban:"IT00PRIVATE"}]});
 assert.equal(JSON.stringify(shifts).includes("Mario Rossi"),false);
 assert.equal(JSON.stringify(shifts).includes("IT00PRIVATE"),false);
});

test("OCR shift context preserves explicit smonto and worked-rest causals",()=>{
 const context=createLocalOcrContext("shifts",{shifts:[
  {date:"2026-09-10",type:"smonto",rest_role:"smonto",cycle_basis:"explicit_pdf",sourceCausale:"SMONTO"},
  {date:"2026-09-11",type:"riposo_lavorato",rest_role:"weekly_rest",cycle_basis:"explicit_pdf",start_time:"06:00",end_time:"14:00"},
  {date:"2026-09-12",type:"riposo_compensativo",rest_role:"compensatory_rest",cycle_basis:"explicit_pdf"}
 ]});
 assert.equal(context.shifts.length,3);
 assert.deepEqual(context.shifts.map(x=>x.type),["smonto","riposo_lavorato","riposo_compensativo"]);
 assert.deepEqual(context.shifts.map(x=>x.rest_role),["smonto","weekly_rest","compensatory_rest"]);
 assert.equal(JSON.stringify(context).includes("sourceCausale"),false);
});

test("OCR and Gemini reconciliation detects conflicting rest roles",()=>{
 const result=reconcileDocumentExtractions("shifts",
  {shifts:[{date:"2026-09-10",type:"riposo",rest_role:"weekly_rest"}]},
  {shifts:[{date:"2026-09-10",type:"riposo",rest_role:"smonto"}]});
 assert.equal(result.entries[0].status,"mismatch");
});
