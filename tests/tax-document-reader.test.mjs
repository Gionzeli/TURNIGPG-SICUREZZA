import test from "node:test";
import assert from "node:assert/strict";
import { parseTaxDocumentText } from "../src/core/tax/tax-document-reader.mjs";
test("recognizes only evidenced tax fields and keeps original textual values",()=>{
 const fields=parseTaxDocumentText("CODICE FISCALE RSSMRA80A01H501U\nREDDITO COMPLESSIVO 23.456,78\nRITENUTE IRPEF 1.234,56",{page:2,confidence:87});
 assert.equal(fields.length,3);
 assert.deepEqual(fields.map(item=>item.type),["tax_code","gross_income","withholding"]);
 assert.equal(fields[1].value,"23.456,78");
 assert.equal(fields[1].page,2);
 assert.equal(fields[1].confidence,87);
 assert.equal(fields.every(item=>item.status==="pending"&&item.confirmedValue===null),true);
});
test("does not invent values when labels have no amount",()=>{
 assert.deepEqual(parseTaxDocumentText("REDDITO COMPLESSIVO\nTotale non disponibile"),[]);
});
test("caps extracted source text and evidence length",()=>{
 const fields=parseTaxDocumentText("REDDITO COMPLESSIVO 100,00"+" x".repeat(400));
 assert.equal(fields[0].evidence.length<=500,true);
});