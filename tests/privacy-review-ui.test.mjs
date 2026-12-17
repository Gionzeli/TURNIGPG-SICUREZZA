import test from "node:test";
import assert from "node:assert/strict";
import { mapPrivacyBoxToViewport, scaleNormalizedPrivacyMask, collectPrivacyCandidates, normalizeBarcodeDetections, normalizeBarcodeAuditRecord, createSuggestedPrivacyMasks } from "../src/core/privacy/privacy-review-ui.mjs";

test("maps privacy candidate boxes between page render scales", () => {
  assert.deepEqual(
    mapPrivacyBoxToViewport({x0:10,y0:20,x1:110,y1:220}, 200, 400, 400, 800),
    {x0:20,y0:40,x1:220,y1:440}
  );
  assert.equal(mapPrivacyBoxToViewport({x0:0,y0:0,x1:1,y1:1},0,10,20,20), null);
  assert.equal(mapPrivacyBoxToViewport({x0:2,y0:2,x1:1,y1:4},10,10,20,20), null);
});

test("collects valid page candidates and removes duplicate rectangles", () => {
  const review = {pages:[
    {pageNumber:1,candidates:[
      {category:"iban",bbox:{x0:1,y0:2,x1:20,y1:8}},
      {category:"iban",bbox:{x0:1,y0:2,x1:20,y1:8}},
      {category:"phone",bbox:null}
    ]},
    {pageNumber:2,candidates:[{category:"identity_value",bbox:{x0:4,y0:5,x1:30,y1:15}}]}
  ]};
  const items=collectPrivacyCandidates(review);
  assert.equal(items.length,2);
  assert.deepEqual(items.map(item=>item.pageNumber),[1,2]);
  assert.equal(items[0].category,"iban");
  assert.deepEqual(collectPrivacyCandidates(null),[]);
});


test("preserves source-specific dimensions when PDF text and OCR candidates share a page", () => {
  const review = { pages: [{
    pageNumber: 1,
    layouts: [
      { source: "pdf-text", width: 600, height: 800 },
      { source: "ocr", width: 1200, height: 1600 }
    ],
    candidates: [
      { source: "pdf-text", category: "iban", bbox: { x0: 60, y0: 80, x1: 180, y1: 100 } },
      { source: "ocr", category: "identity_value", bbox: { x0: 120, y0: 160, x1: 360, y1: 200 } }
    ]
  }] };
  const items = collectPrivacyCandidates(review);
  assert.equal(items.length, 2);
  assert.deepEqual(items.map(item => [item.source, item.sourceWidth, item.sourceHeight]), [
    ["pdf-text", 600, 800],
    ["ocr", 1200, 1600]
  ]);
  assert.deepEqual(
    createSuggestedPrivacyMasks([items[0]], items[0].sourceWidth, items[0].sourceHeight, 1200, 1600),
    createSuggestedPrivacyMasks([items[1]], items[1].sourceWidth, items[1].sourceHeight, 1200, 1600)
  );
});

test("scales normalized manual masks to the raster viewport without accepting out-of-page boxes", () => {
  assert.deepEqual(scaleNormalizedPrivacyMask({x0:0.1,y0:0.2,x1:0.5,y1:0.6},1000,2000),{
    x0:100,y0:400,x1:500,y1:1200
  });
  assert.equal(scaleNormalizedPrivacyMask({x0:-0.1,y0:0,x1:0.5,y1:0.5},100,100),null);
  assert.equal(scaleNormalizedPrivacyMask({x0:0,y0:0,x1:1.2,y1:1},100,100),null);
});


test("normalizes local QR and barcode boxes without retaining decoded payloads", () => {
  const items = normalizeBarcodeDetections([
    { format: "qr_code", rawValue: "PRIVATE_PAYLOAD", boundingBox: { x: 10, y: 20, width: 40, height: 30 } },
    { format: "code_128", rawValue: "EMPLOYEE_ID", boundingBox: { x: 80, y: 20, width: 20, height: 18 } },
    { format: "qr_code", rawValue: "OUTSIDE", boundingBox: { x: 95, y: 70, width: 20, height: 20 } },
    { format: "unknown_format", boundingBox: { x: 1, y: 1, width: 5, height: 5 } },
    { format: "ean_13", boundingBox: { x: 1, y: 1, width: 0, height: 5 } }
  ], 100, 100);
  assert.deepEqual(items, [
    { category: "qr_code", format: "qr_code", bbox: { x0: 10, y0: 20, x1: 50, y1: 50 } },
    { category: "barcode", format: "code_128", bbox: { x0: 80, y0: 20, x1: 100, y1: 38 } }
  ]);
  assert.equal(JSON.stringify(items).includes("PRIVATE_PAYLOAD"), false);
  assert.equal(JSON.stringify(items).includes("EMPLOYEE_ID"), false);
  assert.deepEqual(normalizeBarcodeDetections([], 100, 100), []);
  assert.deepEqual(normalizeBarcodeDetections([{format:"qr_code",boundingBox:{x:1,y:1,width:5,height:5}}],0,100), []);
});


test("creates padded normalized masks from OCR privacy candidates without leaving page bounds", () => {
  const masks = createSuggestedPrivacyMasks([
    { bbox: { x0: 10, y0: 20, x1: 110, y1: 60 } },
    { bbox: { x0: 10, y0: 20, x1: 110, y1: 60 } },
    { bbox: { x0: 980, y0: 980, x1: 1000, y1: 1000 } }
  ], 1000, 1000, 1000, 1000, 0.01);
  assert.equal(masks.length, 2);
  assert.deepEqual(masks[0], { x0: 0, y0: 0.01, x1: 0.12, y1: 0.07 });
  assert.deepEqual(masks[1], { x0: 0.97, y0: 0.97, x1: 1, y1: 1 });
  assert.deepEqual(createSuggestedPrivacyMasks([{x0:0,y0:0,x1:1,y1:1}], 0, 100, 100, 100), []);
});


test("registra l'esito QR/barcode senza conservare payload o dati decodificati", () => {
  const detected = normalizeBarcodeAuditRecord("detected", [
    { category: "qr_code", rawValue: "CODICE_FISCALE_PERSONALE" },
    { category: "barcode", rawValue: "MATRICOLA_PRIVATA" },
    { category: "qr_code", rawValue: "ALTRO" }
  ]);
  assert.deepEqual(detected, {
    status: "detected",
    detectedCount: 3,
    categories: ["qr_code", "barcode"]
  });
  assert.equal(JSON.stringify(detected).includes("PERSONALE"), false);
  assert.deepEqual(normalizeBarcodeAuditRecord("unsupported"), {
    status: "unsupported", detectedCount: 0, categories: []
  });
  assert.deepEqual(normalizeBarcodeAuditRecord("unmapped", [{ category: "qr_code" }]), {
    status: "unmapped", detectedCount: 0, categories: []
  });
  assert.equal(normalizeBarcodeAuditRecord("unexpected").status, "error");
});
