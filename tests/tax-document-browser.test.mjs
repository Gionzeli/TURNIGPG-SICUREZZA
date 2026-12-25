import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requests.push(request.url()));
  await page.goto("http://127.0.0.1:8000/tests/browser/tax-document-flow.html");
  const result = await page.evaluate(async () => {
    // Simula un archivio già esistente alla versione 2: l'upgrade alla 3
    // deve aggiungere lo store documenti senza perdere mappa o fascicolo.
    await new Promise((resolve,reject) => {
      const request = indexedDB.open("turnigpg-tax-assistant", 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore("incomeMaps",{keyPath:"id"});
        db.createObjectStore("taxCases",{keyPath:"id"});
        db.createObjectStore("settings",{keyPath:"id"});
      };
      request.onsuccess = () => {
        const db=request.result;
        const tx=db.transaction(["incomeMaps","taxCases"],"readwrite");
        tx.objectStore("incomeMaps").put({id:"case:legacy",categories:{}});
        tx.objectStore("taxCases").put({id:"legacy",taxYear:2025,declarationYear:2026});
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onerror=()=>reject(tx.error);
      };
      request.onerror=()=>reject(request.error);
    });
    const { openTaxCase, listTaxCases } = await import("../../src/core/tax/tax-case-storage.mjs");
    const { saveTaxDocument, listTaxDocuments, getTaxDocumentFile, deleteTaxDocument } = await import("../../src/core/tax/tax-document-storage.mjs");
    const { saveTaxDocumentRead, listTaxDocumentReads, updateTaxDocumentField } = await import("../../src/core/tax/tax-document-review-storage.mjs");
    const taxCase = await openTaxCase(2026);
    const bytes = new Uint8Array([0x25,0x50,0x44,0x46,0x2d,0x31,0x2e,0x37,0x0a,0x25,0xe2,0xe3,0xcf,0xd3]);
    const file = new File([bytes],"cu-2026.pdf",{type:"application/pdf"});
    const metadata = {taxYear:2026,documentType:"cu",issuer:"Ente test",documentDate:"2026-12-01"};
    const saved = await saveTaxDocument({caseId:taxCase.id,file,metadata});
    const duplicate = await saveTaxDocument({caseId:taxCase.id,file,metadata});
    const docs = await listTaxDocuments(taxCase.id);
    const opened = await getTaxDocumentFile(taxCase.id,saved.document.id);
    const content = new Uint8Array(await opened.file.arrayBuffer());
    const read=await saveTaxDocumentRead({caseId:taxCase.id,documentId:saved.document.id,result:{method:"testo PDF",pageCount:1,readPages:1,ocrPages:0,text:"Reddito complessivo 123,45",fields:[{id:"gross:1:0",type:"gross_income",label:"Reddito complessivo",value:"123,45",evidence:"Reddito complessivo 123,45",page:1,confidence:100}],warnings:[]}});
    await updateTaxDocumentField({caseId:taxCase.id,readId:read.id,fieldId:"gross:1:0",status:"confirmed",value:"123,45"});
    const verifiedRead=(await listTaxDocumentReads(taxCase.id)).find(item=>item.id===read.id);
    await deleteTaxDocument(taxCase.id,saved.document.id);
    const db = await new Promise((resolve,reject) => {
      const req=indexedDB.open("turnigpg-tax-assistant");
      req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
    });
    const legacy = await new Promise((resolve,reject)=>{
      const tx=db.transaction(["incomeMaps","taxCases"],"readonly");
      const mapReq=tx.objectStore("incomeMaps").get("case:legacy");
      const caseReq=tx.objectStore("taxCases").get("legacy");
      let map, oldCase;
      mapReq.onsuccess=()=>{map=mapReq.result;};
      caseReq.onsuccess=()=>{oldCase=caseReq.result;};
      tx.oncomplete=()=>{db.close();resolve(!!map && !!oldCase);};
      tx.onerror=()=>reject(tx.error);
    });
    return {
      saved: !!saved.document,
      duplicate: duplicate.duplicate?.id === saved.document.id,
      count: docs.length,
      originalBytesPreserved: content.length === bytes.length && content[0] === 0x25 && content[1] === 0x50,
      deleted: (await listTaxDocuments(taxCase.id)).length === 0,
      migratedStores: legacy && (await listTaxCases()).some(item=>item.taxYear===2025) && db.objectStoreNames.contains("taxDocumentReads"),
      reviewPersisted: verifiedRead?.fields?.[0]?.status==="confirmed" && verifiedRead.fields[0].confirmedValue==="123,45"
    };
  });
  assert.deepEqual(result,{saved:true,duplicate:true,count:1,originalBytesPreserved:true,deleted:true,migratedStores:true,reviewPersisted:true});
  assert.deepEqual(errors,[]);
  assert.ok(requests.every(url=>url.startsWith("http://127.0.0.1:8000/")),"Il modulo documenti ha effettuato richieste esterne.");
  const ui = await page.evaluate(async () => {
    const {openTaxCase}=await import("../../src/core/tax/tax-case-storage.mjs");
    const {createIncomeMap}=await import("../../src/core/tax/income-map.mjs");
    const {mountTaxDocumentVault}=await import("../../src/ui/tax-document-vault.js");
    const taxCase=await openTaxCase(2026);
    const anchor=document.createElement("div");document.querySelector("main").append(anchor);
    const reader=async()=>({method:"testo PDF",pageCount:1,readPages:1,ocrPages:0,text:"Reddito complessivo 123,45",fields:[{id:"gross:1:0",type:"gross_income",label:"Reddito complessivo",value:"123,45",method:"testo PDF",evidence:"Reddito complessivo 123,45",page:1,confidence:100,status:"pending"},{id:"payment:1:1",type:"payment_amount",label:"Importo versato",value:"245,80",method:"testo PDF",evidence:"TOTALE DA VERSARE 245,80",page:1,confidence:100,status:"pending"},{id:"foreign:1:2",type:"foreign_income",label:"Reddito prodotto all’estero",value:"12.300,00",method:"OCR locale",evidence:"REDDITO PRODOTTO ALL’ESTERO 12.300,00",page:1,confidence:91,status:"pending"},{id:"foreign-tax:1:3",type:"foreign_tax",label:"Imposte pagate all’estero",value:"1.230,00",method:"OCR locale",evidence:"IMPOSTE PAGATE ALL’ESTERO 1.230,00",page:1,confidence:91,status:"pending"}],warnings:[],readAt:new Date().toISOString()});
    await mountTaxDocumentVault({after:anchor,getCase:()=>taxCase,getIncomeMap:()=>createIncomeMap(),reader});
    return true;
  });
  assert.equal(ui,true);
  await page.locator("#taxDocumentVault [name=file]").setInputFiles({name:"cu-ui.pdf",mimeType:"application/pdf",buffer:Buffer.from([0x25,0x50,0x44,0x46,0x2d,0x31,0x2e,0x37])});
  await page.locator("#taxDocumentVault [name=documentType]").selectOption("cu");
  await page.locator("#taxDocumentVault [type=submit]").click();
  await page.getByText("cu-ui.pdf",{exact:true}).waitFor({state:"visible"});
  await page.getByRole("button",{name:"Leggi in locale"}).click();
  await page.locator("[data-tax-field-status]").first().waitFor({state:"visible"});
  await page.getByText("Importo versato",{exact:false}).waitFor({state:"visible"});
  await page.locator("#taxDocumentVault strong").filter({hasText:"Reddito prodotto all’estero"}).waitFor({state:"visible"});
  await page.locator("#taxDocumentVault strong").filter({hasText:"Imposte pagate all’estero"}).waitFor({state:"visible"});
  assert.equal(await page.locator("#taxDocumentVault .tax-doc-proposed").first().textContent(),"Valore proposto dal documento123,45 €");
  await page.locator("[data-tax-field-value]").first().fill("130,00");
  await page.locator("[data-tax-field-status]").first().selectOption("corrected");
  await page.getByText("Verifica salvata nel fascicolo locale.",{exact:false}).waitFor({state:"visible"});
  assert.equal(await page.locator("[data-tax-field-status]").first().inputValue(),"corrected");
  assert.equal(await page.locator("[data-tax-field-value]").first().inputValue(),"130,00");

  await page.locator("#taxDocumentVault .tax-doc-evidence").filter({hasText:"testo estratto, senza punteggio OCR"}).first().waitFor({state:"visible"});
  await page.locator("#taxDocumentVault .tax-doc-evidence").filter({hasText:"confidenza OCR indicativa 91%"}).first().waitFor({state:"visible"});
  await page.locator("[data-tax-field-status]").nth(1).selectOption("confirmed");
  await page.getByText("Verifica salvata nel fascicolo locale.",{exact:false}).waitFor({state:"visible"});
  assert.ok(requests.every(url=>url.startsWith("http://127.0.0.1:8000/")),"Il modulo documenti ha effettuato richieste esterne.");
  console.log("PASS — tax document vault and review: IndexedDB v2→v4 migration, local Blob, duplicate detection, review persistence, confirm UI, no document upload");
} finally { await browser.close(); }
