import test from "node:test";
import assert from "node:assert/strict";
import { normalizeArchiveDocumentMeta, normalizeArchiveSource, payrollArchiveDatabaseName } from "../src/core/payroll/payroll-document-archive.mjs";

test("requires supported document type and valid competence month",()=>{
 assert.throws(()=>normalizeArchiveDocumentMeta({type:"paga",month:"2026-09"}));
 assert.throws(()=>normalizeArchiveDocumentMeta({type:"cedolino",month:"2026-13"}));
});
test("normalizes valid metadata without leaking arbitrary fields",()=>{
 const meta = normalizeArchiveDocumentMeta({type:"CEDOLINO",month:"2026-09",company:"Securpol",secret:"x"});
 assert.deepEqual({type:meta.type,month:meta.month,company:meta.company,periodStart:meta.periodStart,periodEnd:meta.periodEnd,label:meta.label},
  {type:"cedolino",month:"2026-09",company:"Securpol",periodStart:null,periodEnd:null,label:""});
 assert.equal(meta.source.channel,"unknown");
 const sourced=normalizeArchiveDocumentMeta({type:"cedolino",month:"2026-09",source:{channel:"portal_export",reference:"portale aziendale"}});
 assert.equal(sourced.source.channel,"portal_export");
 assert.equal(sourced.source.reference,"portale aziendale");
 assert.equal("secret" in meta,false);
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

test("validates and normalizes PDF provenance",()=>{
 const source=normalizeArchiveSource({channel:"email_download",reference:"posta aziendale",extra:"ignored"});
 assert.equal(source.channel,"email_download");
 assert.equal(source.reference,"posta aziendale");
 assert.equal("extra" in source,false);
 assert.throws(()=>normalizeArchiveSource({channel:"mailbox_full_access"}));
});
