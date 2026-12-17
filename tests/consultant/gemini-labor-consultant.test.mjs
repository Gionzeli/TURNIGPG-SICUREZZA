import test from "node:test";
import assert from "node:assert/strict";
import {buildConsultantSupportContext,reviewLabourConsultantReport} from "../../src/consultant/gemini-labor-consultant.mjs";
test("Gemini riceve solo un riepilogo aggregato e non dati personali o documenti",()=>{
 const context=buildConsultantSupportContext({competence:"2026-11",section:"gpg",level:"4",report:{payroll:{reconciliation:{totals:{grossCompetence:2200,netPay:1600},arithmetic:{status:"balanced"}},lines:[{}]},time:{totals:{workedMinutes:1200,nightMinutes:300}},attendance:{status:"matched",comparedDayCount:30},restCycle:{totals:{weeklyRestDays:4}},salary:{reconciliation:{items:[{code:"base_pay",status:"matched",expectedMonthly:1468,observedMonthly:1468}]}},expectedVsPaid:{items:[{code:"meal_voucher",status:"matched",expected:70,paid:70}]},alerts:["Nome Cognome CF RSS..."],shifts:[{date:"2026-11-01",post:"Ospedale"}]}});
 assert.equal(context.competence,"2026-11");assert.equal(context.payroll.grossCompetence,2200);
 assert.equal(JSON.stringify(context).includes("Nome Cognome"),false);
 assert.equal(JSON.stringify(context).includes("Ospedale"),false);
 assert.equal(JSON.stringify(context).includes("2026-11-01"),false);
});
test("Gemini review usa solo contesto strutturato e gestisce risposta API",async()=>{
 let request;
 const result=await reviewLabourConsultantReport({apiKey:"A".repeat(32),context:{competence:"2026-11",section:"gpg",level:"4",report:{time:{totals:{workedMinutes:500}}}},fetchImpl:async(url,options)=>{request={url,body:JSON.parse(options.body)};return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:"Controllare le voci mancanti."}]}}]})}}});
 assert.match(request.url,/generateContent/);assert.match(request.body.contents[0].parts[0].text,/riepilogo aggregato/);assert.equal(result.answer,"Controllare le voci mancanti.");
});
test("Gemini normalizza spazi e ritorni a capo accidentali nella chiave API",async()=>{
 let headers;
 await reviewLabourConsultantReport({apiKey:"  ABCD 1234\nEFGH\tIJKL  ",context:{competence:"2026-11",section:"gpg",level:"4",report:{time:{totals:{workedMinutes:500}}}},fetchImpl:async(url,options)=>{headers=options.headers;return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:"Analisi completata."}]}}]})}}});
 assert.equal(headers["x-goog-api-key"],"ABCD1234EFGHIJKL");
});
