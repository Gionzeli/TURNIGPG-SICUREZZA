import test from "node:test";
import assert from "node:assert/strict";
import { createPayrollArchive, normalizeArchiveDocumentMeta, normalizeArchiveSource, payrollArchiveDatabaseName } from "../src/core/payroll/payroll-document-archive.mjs";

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

function archiveRequest(result) {
 const req={result,onerror:null};
 Object.defineProperty(req,"onsuccess",{set(callback){queueMicrotask(()=>callback());}});
 return req;
}
function archiveDb(records) {
 const calls={getAll:0,indexQueries:[]};
 return {
  calls,
  transaction(){
   return {objectStore(){
    return {
     getAll(){calls.getAll++;return archiveRequest(records);},
     index(name){
      assert.equal(name,"type");
      return {getAll(query){
       calls.indexQueries.push(query);
       return archiveRequest(records.filter(record=>record.type===query));
      }};
     }
    };
   }};
  }
 };
}

test("list uses the IndexedDB type index and preserves month overlap, company and sorting",async()=>{
 const records=[
  {id:"old",type:"cedolino",month:"2026-08",company:"Securpol",createdAt:"2026-08-01",periodStart:null,periodEnd:null,blob:"pdf"},
  {id:"overlap",type:"cedolino",month:"2026-07",company:"Securpol",createdAt:"2026-07-01",periodStart:"2026-09-10",periodEnd:"2026-09-30",blob:"pdf"},
  {id:"new",type:"cedolino",month:"2026-09",company:"Securpol",createdAt:"2026-09-01",periodStart:null,periodEnd:null,blob:"pdf"},
  {id:"other-company",type:"cedolino",month:"2026-09",company:"Altro",createdAt:"2026-09-02",periodStart:null,periodEnd:null,blob:"pdf"},
  {id:"statino",type:"statino",month:"2026-09",company:"Securpol",createdAt:"2026-09-03",periodStart:null,periodEnd:null,blob:"pdf"}
 ];
 const db=archiveDb(records), archive=createPayrollArchive(db);
 const result=await archive.list({month:"2026-09",type:"cedolino",company:"Securpol"});
 assert.deepEqual(result.map(doc=>doc.id),["new","overlap"]);
 assert.deepEqual(db.calls.indexQueries,["cedolino"]);
 assert.equal(db.calls.getAll,0);
 assert.equal("blob" in result[0],false);
});

test("list without a type filter keeps the full-store query",async()=>{
 const records=[
  {id:"ced",type:"cedolino",month:"2026-09",company:"A",createdAt:"2026-09-01"},
  {id:"turni",type:"turni",month:"2026-08",company:"A",createdAt:"2026-08-01"}
 ];
 const db=archiveDb(records), archive=createPayrollArchive(db);
 const result=await archive.list();
 assert.deepEqual(result.map(doc=>doc.id),["ced","turni"]);
 assert.equal(db.calls.getAll,1);
 assert.deepEqual(db.calls.indexQueries,[]);
});
