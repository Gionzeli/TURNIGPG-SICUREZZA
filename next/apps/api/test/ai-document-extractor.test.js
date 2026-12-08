import test from "node:test";
import assert from "node:assert/strict";
import { extractCandidatesWithAI } from "../src/ai-document-extractor.js";

test("requires configured cloud credentials/model", async () => {
  await assert.rejects(() => extractCandidatesWithAI([{pageNumber:1,text:"Netto 1.200,00"}], { apiKey:"", model:"" }), /non configurato/);
});

test("validates page and source excerpt and returns only literal payroll facts", async () => {
  const page = { pageNumber: 1, text: "Netto da pagare 1.200,00 euro\nPaga base 1.468,88\nFerie maturate 10,00 ore\nINPS azienda 300,00\nIRPEF lorda 180,00\nTrattamento integrativo 100,00\nTFR 90,00" };
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.messages[1].content.includes("Netto da pagare"), true);
    return { ok:true, json:async()=>({choices:[{message:{content:JSON.stringify({items:[
      {kind:"payroll",fieldKey:"net_pay",pageNumber:1,value:"1.200,00",sourceExcerpt:"Netto da pagare 1.200,00 euro"},
      {kind:"payroll",fieldKey:"vacation_accrued",pageNumber:1,value:"10,00",unit:"hours",sourceExcerpt:"Ferie maturate 10,00 ore"},
      {kind:"payroll",fieldKey:"employer_social_security",pageNumber:1,value:"300,00",sourceExcerpt:"INPS azienda 300,00"},
      {kind:"payroll",fieldKey:"irpef_gross",pageNumber:1,value:"180,00",sourceExcerpt:"IRPEF lorda 180,00"},
      {kind:"payroll",fieldKey:"integrative_treatment",pageNumber:1,value:"100,00",sourceExcerpt:"Trattamento integrativo 100,00"},
      {kind:"payroll",fieldKey:"tfr",pageNumber:1,value:"90,00",sourceExcerpt:"TFR 90,00"},
      {kind:"payroll",fieldKey:"base_pay",pageNumber:99,value:"999",sourceExcerpt:"Paga base 999"},
      {kind:"payroll",fieldKey:"net_pay",pageNumber:1,value:"9.999",sourceExcerpt:"dato inventato"}
    ]})}}]}) };
  };
  const result = await extractCandidatesWithAI([page],{apiKey:"test",model:"mock-model",fetchImpl});
  assert.equal(result.length,6);
  assert.equal(result[0].fieldKey,"net_pay");
  assert.equal(result[0].extractionSource,"ai-cloud-text");
  assert.equal(result[0].ocrConfidence,null);
  assert.equal(result[1].fieldKey,"vacation_accrued");
  assert.equal(result[1].unit,"hours");
  assert.deepEqual(result.slice(2).map(item => item.fieldKey), ["employer_social_security", "irpef_gross", "integrative_treatment", "tfr"]);
});

test("rejects impossible calendar dates in AI shift candidates", async () => {
  const page = { pageNumber: 2, text: "Turno del 31 febbraio 2026 22:00-06:00" };
  const fetchImpl = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ items: [
    { kind: "shift", fieldKey: "shift_entry", pageNumber: 2, value: { date: "2026-02-31", shifts: [{ start: "22:00", end: "06:00" }] }, sourceExcerpt: "Turno del 31 febbraio 2026 22:00-06:00" }
  ] }) } }] }) });
  const result = await extractCandidatesWithAI([page], { apiKey: "test", model: "mock-model", fetchImpl });
  assert.equal(result.length, 0);
});


test("instructs AI that Zucchetti payslip hours are decimal, not hours:minutes", async () => {
  const page = { pageNumber: 1, text: "Ore straordinarie 40,50" };
  let systemPrompt = "";
  const fetchImpl = async (_url, options) => {
    systemPrompt = JSON.parse(options.body).messages[0].content;
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ items: [] }) } }] }) };
  };
  await extractCandidatesWithAI([page], { apiKey: "test", model: "mock-model", fetchImpl });
  assert.match(systemPrompt, /40,50 = 40 ore e 30 minuti/);
  assert.match(systemPrompt, /NON interpretarle come ore:minuti/);
});

test("rejects AI shift entries with neither hours nor an explicit rest day", async () => {
  const page = { pageNumber: 1, text: "Riga turno senza orari" };
  const fetchImpl = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ items: [
    { kind: "shift", fieldKey: "shift_entry", pageNumber: 1, value: { date: "2026-11-16", shifts: [] }, sourceExcerpt: "Riga turno senza orari" }
  ] }) } }] }) });
  const result = await extractCandidatesWithAI([page], { apiKey: "test", model: "mock-model", fetchImpl });
  assert.equal(result.length, 0);
});
