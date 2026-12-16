import test from "node:test";
import assert from "node:assert/strict";
import { normalizeArchiveDocumentMeta } from "../src/core/payroll/payroll-document-archive.mjs";

test("requires supported document type and valid competence month",()=>{
 assert.throws(()=>normalizeArchiveDocumentMeta({type:"paga",month:"2026-09"}));
 assert.throws(()=>normalizeArchiveDocumentMeta({type:"cedolino",month:"2026-13"}));
});
test("normalizes valid metadata without leaking arbitrary fields",()=>{
 assert.deepEqual(normalizeArchiveDocumentMeta({type:"CEDOLINO",month:"2026-09",company:"Securpol",secret:"x"}),{
  type:"cedolino",month:"2026-09",company:"Securpol",periodStart:null,periodEnd:null,label:""
 });
});
