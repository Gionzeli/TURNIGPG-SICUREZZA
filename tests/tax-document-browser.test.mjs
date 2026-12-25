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
    const taxCase = await openTaxCase(2026);
    const bytes = new Uint8Array([0x25,0x50,0x44,0x46,0x2d,0x31,0x2e,0x37,0x0a,0x25,0xe2,0xe3,0xcf,0xd3]);
    const file = new File([bytes],"cu-2026.pdf",{type:"application/pdf"});
    const metadata = {taxYear:2026,documentType:"cu",issuer:"Ente test",documentDate:"2026-12-01"};
    const saved = await saveTaxDocument({caseId:taxCase.id,file,metadata});
    const duplicate = await saveTaxDocument({caseId:taxCase.id,file,metadata});
    const docs = await listTaxDocuments(taxCase.id);
    const opened = await getTaxDocumentFile(taxCase.id,saved.document.id);
    const content = new Uint8Array(await opened.file.arrayBuffer());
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
      migratedStores: legacy && (await listTaxCases()).some(item=>item.taxYear===2025)
    };
  });
  assert.deepEqual(result,{saved:true,duplicate:true,count:1,originalBytesPreserved:true,deleted:true,migratedStores:true});
  assert.deepEqual(errors,[]);
  assert.ok(requests.every(url=>url.startsWith("http://127.0.0.1:8000/")),"Il modulo documenti ha effettuato richieste esterne.");
  console.log("PASS — tax document vault: IndexedDB v2→v3 migration, local Blob, duplicate detection, original retention, explicit deletion, no external requests");
} finally { await browser.close(); }
