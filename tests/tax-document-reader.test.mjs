import test from "node:test";
import assert from "node:assert/strict";
import { parseTaxDocumentText, buildPdfTextLines, readTaxDocument } from "../src/core/tax/tax-document-reader.mjs";

test("recognizes only evidenced tax fields and keeps original textual values",()=>{
 const fields=parseTaxDocumentText("CODICE FISCALE RSSMRA80A01H501U\nREDDITO COMPLESSIVO 23.456,78\nRITENUTE IRPEF 1.234,56",{page:2,confidence:87});
 assert.equal(fields.length,3);
 assert.deepEqual(fields.map(item=>item.type),["tax_code","gross_income","withholding"]);
 assert.equal(fields[1].value,"23.456,78");
 assert.equal(fields[1].page,2);
 assert.equal(fields[1].confidence,87);
 assert.equal(fields.every(item=>item.status==="pending"&&item.confirmedValue===null),true);
});
test("filters candidates using the user-selected document type and recognizes both employment labels",()=>{
 const text="REDDITO COMPLESSIVO 23.456,78\nREDDITI DA LAVORO DIPENDENTE 20.000,00\nREDDITI DI LAVORO DIPENDENTE 19.000,00\nIMPONIBILE FISCALE 18.000,00\nTOTALE COMPENSI 4.500,00\nCANONE DI LOCAZIONE 8.400,00\nDIVIDENDI 120,00\nTOTALE SPESE 300,00";
 const cu=parseTaxDocumentText(text,{documentType:"cu"});
 assert.deepEqual(cu.map(field=>field.type),["gross_income","employment_income","employment_income","taxable_income"]);
 assert.deepEqual(cu.filter(field=>field.type==="employment_income").map(field=>field.value),["20.000,00","19.000,00"]);
 assert.deepEqual(parseTaxDocumentText(text,{documentType:"self_employment"}).map(field=>field.type),["gross_fees","expense_total"]);
 assert.deepEqual(parseTaxDocumentText(text,{documentType:"property"}).map(field=>field.type),["rent_income"]);
 assert.deepEqual(parseTaxDocumentText(text,{documentType:"financial"}).map(field=>field.type),["interest_income"]);
 assert.equal(parseTaxDocumentText(text,{documentType:"other"}).length,8);
 const payment=parseTaxDocumentText("TOTALE DA VERSARE 245,80",{documentType:"payment"});
 assert.deepEqual(payment.map(field=>[field.type,field.value]),[["payment_amount","245,80"]]);
 const foreignIncome=parseTaxDocumentText("REDDITO PRODOTTO ALL'ESTERO 12.300,00",{documentType:"foreign"});
 const foreignTax=parseTaxDocumentText("IMPOSTE PAGATE ALL'ESTERO 1.230,00",{documentType:"foreign"});
 assert.deepEqual(foreignIncome.map(field=>[field.type,field.value]),[["foreign_income","12.300,00"]]);
 assert.deepEqual(foreignTax.map(field=>[field.type,field.value]),[["foreign_tax","1.230,00"]]);
 assert.deepEqual(parseTaxDocumentText("TOTALE DA VERSARE 245,80",{documentType:"cu"}),[]);

});
test("rebuilds PDF rows from text coordinates and extracts the seven fields with exact evidence",()=>{
 const row=(str,x,y)=>({str,transform:[1,0,0,1,x,y]});
 const items=[
  row("PROSPETTO REDDITUALE",40,760),
  row("Redditi di lavoro dipendente",40,700),row("€ 24.500,00",430,700),
  row("Reddito imponibile",40,680),row("€ 23.900,00",430,680),
  row("Imposta lorda",40,660),row("€ 5.450,00",430,660),
  row("Ritenute IRPEF",40,640),row("€ 3.820,00",430,640),
  row("Addizionale regionale",40,620),row("€ 285,00",430,620),
  row("Addizionale comunale",40,600),row("€ 118,00",430,600),
  row("Imposta netta",40,580),row("€ 3.820,00",430,580)
 ];
 const text=buildPdfTextLines(items);
 const fields=parseTaxDocumentText(text,{documentType:"cu",method:"testo PDF"});
 assert.deepEqual(fields.map(field=>[field.type,field.value]),[
  ["employment_income","24.500,00"],["taxable_income","23.900,00"],["gross_tax","5.450,00"],
  ["withholding","3.820,00"],["regional_tax","285,00"],["municipal_tax","118,00"],["net_tax","3.820,00"]
 ]);
 assert.match(fields[5].evidence,/Addizionale comunale.*118,00/);
});
test("rejects invalid tax-code checksum and extracts the seven valid tax values from a flattened PDF page",()=>{
 const flat="Documento di test — assistente fiscale. FACSIMILE FITTIZIO — NON È UNA CERTIFICAZIONE UFFICIALE. Codice fiscale dimostrativo XXXYYY00A00X000Z (NON VALIDO) Datore di lavoro Azienda Dimostra Redditi da lavoro dipendente 24.500,00 Reddito imponibile 23.900,00 Imposta lorda 5.450,00 Ritenute IRPEF 3.820,00 Addizionale regionale 285,00 Addizionale comunale 118,00 Imposta netta 3.820,00";
 const flattenedPdfText=buildPdfTextLines([{str:flat,transform:[1,0,0,1,0,0]}]);
 const fields=parseTaxDocumentText(flattenedPdfText,{documentType:"cu",method:"testo PDF"});
 assert.deepEqual(fields.map(field=>[field.type,field.value]),[
  ["employment_income","24.500,00"],["taxable_income","23.900,00"],
  ["gross_tax","5.450,00"],["withholding","3.820,00"],["regional_tax","285,00"],
  ["municipal_tax","118,00"],["net_tax","3.820,00"]
 ]);
 assert.ok(fields.every(field=>field.evidence.length<100),"Ogni evidenza deve contenere la sola voce, non l'intera pagina");
 assert.equal(fields.some(field=>field.type==="tax_code"),false);
 assert.deepEqual(parseTaxDocumentText("CODICE FISCALE RSSMRA80A01H501U",{documentType:"cu"}).map(field=>[field.type,field.value]),[["tax_code","RSSMRA80A01H501U"]]);
 assert.deepEqual(parseTaxDocumentText("CODICE FISCALE 12345678903",{documentType:"cu"}).map(field=>[field.type,field.value]),[["tax_code","12345678903"]]);
 assert.doesNotMatch(fields.find(field=>field.type==="employment_income").evidence,/Reddito imponibile/i);
 assert.match(fields.find(field=>field.type==="municipal_tax").evidence,/Addizionale comunale.*118,00/i);
});
test("does not invent values when labels have no amount",()=>{
 assert.deepEqual(parseTaxDocumentText("REDDITO COMPLESSIVO\nTotale non disponibile"),[]);
});
test("caps extracted source text and evidence length",()=>{
 const fields=parseTaxDocumentText("REDDITO COMPLESSIVO 100,00"+" x".repeat(400));
 assert.equal(fields[0].evidence.length<=500,true);
});
test("reads PDF text and OCR pages locally, preserves page evidence and reports page cap",async()=>{
 let destroyed=false,terminated=false,receivedBytes=0,rendered=0;
 const pdf={
  numPages:3,
  async getPage(number){
   return {
    view:[0,0,600,800],
    async getTextContent(){return {items:number===1?[{str:"REDDITO COMPLESSIVO 12.345,67"}]:[]};},
    getViewport(){return {width:600,height:800};},
    render(){rendered++;return {promise:Promise.resolve()};}
   };
  },
  async destroy(){destroyed=true;}
 };
 const file=new Blob(["fixture pdf bytes"],{type:"application/pdf"});
 const status={textContent:""};
 const result=await readTaxDocument(file,status,{maxPages:2,documentType:"cu",adapters:{
  async loadPdfJs(){return {getDocument({data}){receivedBytes=data.byteLength;return {promise:Promise.resolve(pdf)};}};},
  async makeOcrWorker(){return {async recognize(){return {data:{text:"RITENUTE IRPEF 321,00",confidence:76}};},async terminate(){terminated=true;}};},
  createCanvas(){return {width:0,height:0,getContext(){return {};}};}
 }});
 assert.equal(receivedBytes,file.size);
 assert.equal(result.pageCount,3);
 assert.equal(result.readPages,2);
 assert.equal(result.ocrPages,1);
 assert.deepEqual(result.fields.map(field=>[field.type,field.page,field.value]),[["gross_income",1,"12.345,67"],["withholding",2,"321,00"]]);
 assert.equal(result.documentType,"cu");
 assert.equal(result.fields[0].method,"testo PDF");
 assert.equal(result.fields[1].method,"OCR locale");
 assert.equal(result.fields.every(field=>field.status==="pending"),true);
 assert.equal(result.warnings.some(warning=>warning.includes("prime 2 pagine su 3")),true);
 assert.equal(rendered,1);
 assert.equal(terminated,true);
 assert.equal(destroyed,true);
 assert.match(status.textContent,/Lettura terminata/);
});
test("OCR image path uses injected local worker and terminates it",async()=>{
 let recognizedInput=null,terminated=false;
 const image=new Blob(["local image bytes"],{type:"image/png"});
 const status={textContent:""};
 const result=await readTaxDocument(image,status,{documentType:"self_employment",adapters:{
  async makeOcrWorker(){return {async recognize(input){recognizedInput=input;return {data:{text:"TOTALE COMPENSI 2.500,00",confidence:91}};},async terminate(){terminated=true;}};}
 }});
 assert.equal(recognizedInput,image);
 assert.equal(result.method,"OCR locale");
 assert.equal(result.fields[0].type,"gross_fees");
 assert.equal(result.fields[0].value,"2.500,00");
 assert.equal(result.fields[0].confidence,91);
 assert.equal(result.fields[0].method,"OCR locale");
 assert.equal(terminated,true);
});
