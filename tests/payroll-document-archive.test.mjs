import test from "node:test";
import assert from "node:assert/strict";
import { normalizeArchiveDocumentMeta, payrollArchiveDatabaseName } from "../src/core/payroll/payroll-document-archive.mjs";

test("requires supported document type and valid competence month",()=>{
 assert.throws(()=>normalizeArchiveDocumentMeta({type:"paga",month:"2026-09"}));
 assert.throws(()=>normalizeArchiveDocumentMeta({type:"cedolino",month:"2026-13"}));
});
test("normalizes valid metadata without leaking arbitrary fields",()=>{
 assert.deepEqual(normalizeArchiveDocumentMeta({type:"CEDOLINO",month:"2026-09",company:"Securpol",secret:"x"}),{
  type:"cedolino",month:"2026-09",company:"Securpol",periodStart:null,periodEnd:null,label:""
 });
});

test("isolates archive database by authenticated account UID",()=>{
 const a=payrollArchiveDatabaseName("firebaseUid_A1");
 const b=payrollArchiveDatabaseName("firebaseUid_B2");
 assert.notEqual(a,b);
 assert.match(a,/firebaseUid_A1$/);
 assert.match(b,/firebaseUid_B2$/);
});
test("refuses missing or unsafe account identity instead of opening shared archive",()=>{
 assert.throws(()=>payrollArchiveDatabaseName(""));
 assert.throws(()=>payrollArchiveDatabaseName("../other-user"));
 assert.throws(()=>payrollArchiveDatabaseName(null));
});
