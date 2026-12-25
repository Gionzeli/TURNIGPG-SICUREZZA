import test from "node:test";
import assert from "node:assert/strict";
import { TAX_DOCUMENT_MAX_BYTES, TAX_DOCUMENT_TYPES, createTaxDocumentRecord, normalizeTaxDocument, validateTaxDocumentInput, validateTaxDocumentMetadata } from "../src/core/tax/tax-document.mjs";
const checksum = "a".repeat(64);
test("document types are broad and do not assume employee income", () => {
  assert.ok(TAX_DOCUMENT_TYPES.some(item => item.id === "property"));
  assert.ok(TAX_DOCUMENT_TYPES.some(item => item.id === "financial"));
  assert.ok(TAX_DOCUMENT_TYPES.some(item => item.id === "foreign"));
});
test("accepts supported formats and rejects unsupported or oversized files", () => {
  assert.deepEqual(validateTaxDocumentInput({name:"scan.pdf",type:"application/pdf",size:20}),{name:"scan.pdf",mimeType:"application/pdf",size:20});
  assert.throws(()=>validateTaxDocumentInput({name:"scan.exe",type:"application/octet-stream",size:20}),/Formato non supportato/);
  assert.throws(()=>validateTaxDocumentInput({name:"big.pdf",type:"application/pdf",size:TAX_DOCUMENT_MAX_BYTES+1}),/25 MB/);
});
test("metadata requires an explicit document type and valid annuality", () => {
  assert.throws(()=>validateTaxDocumentMetadata({taxYear:2026}),/tipo di documento/);
  assert.throws(()=>validateTaxDocumentMetadata({taxYear:1800,documentType:"cu"}),/Annualità/);
  assert.equal(validateTaxDocumentMetadata({taxYear:2026,documentType:"cu"}).taxYear,2026);
  assert.throws(()=>validateTaxDocumentMetadata({taxYear:2026,documentType:"cu",documentDate:"2026-02-31"}),/data deve essere valida/);
});
test("new record preserves immutable original identity and revision link", () => {
  const record=createTaxDocumentRecord({
    caseId:"case-2026",id:"doc-2",familyId:"doc-1",checksum,
    fileInfo:{name:"CU-rettificata.pdf",mimeType:"application/pdf",size:1024},
    metadata:{taxYear:2026,documentType:"cu",supersedesDocumentId:"doc-1"},
    importedAt:"2026-12-25T10:00:00.000Z"
  });
  assert.equal(record.familyId,"doc-1");
  assert.equal(record.supersedesDocumentId,"doc-1");
  assert.equal(record.status,"versione_sostitutiva");
  assert.equal(normalizeTaxDocument({...record,checksum:"bad"}),null);
});
