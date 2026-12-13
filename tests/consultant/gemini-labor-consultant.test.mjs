import test from "node:test";
import assert from "node:assert/strict";
import { buildConsultantContents, consultantPrivacyNotice, askLaborConsultant } from "../../src/consultant/gemini-labor-consultant.mjs";

test("contents are text-only and omit attachments", () => {
  const c=buildConsultantContents("Qual è la decorrenza?");
  assert.deepEqual(c,[{role:"user",parts:[{text:"Qual è la decorrenza?"}]}]);
  assert.equal(JSON.stringify(c).includes("inlineData"),false);
});
test("rejects empty/oversized prompts", () => {
  assert.throws(()=>buildConsultantContents("  "));
  assert.throws(()=>buildConsultantContents("x".repeat(12001)));
});
test("history limited to 8 and sanitized to text turns", () => {
  const h=Array.from({length:10},(_,i)=>({role:i%2?"model":"user",text:"t"+i}));
  const c=buildConsultantContents("domanda",h);
  assert.equal(c.length,9);
  assert.equal(c.at(-1).parts[0].text,"domanda");
});
test("API call returns answer and never accepts file arguments", async()=>{
  const fake=async(url,opts)=>({ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:"Risposta con fonte da verificare"}]},groundingMetadata:{groundingChunks:[{web:{title:"Fonte ufficiale",uri:"https://example.gov.it/norma",domain:"example.gov.it"}}],webSearchQueries:["CCNL HV17"]}}]})});
  const r=await askLaborConsultant({apiKey:"A".repeat(32),question:"Quesito HV17",fetchImpl:fake});
  assert.match(r.answer,/fonte/);
  assert.match(r.disclaimer,/informativa/);\n  assert.equal(r.grounded,true);\n  assert.equal(r.sources[0].uri,"https://example.gov.it/norma");
});
test("privacy notice states text-only cloud processing",()=>{
  assert.match(consultantPrivacyNotice(),/Google Gemini/);
  assert.match(consultantPrivacyNotice(),/Non allegare PDF/);
});
