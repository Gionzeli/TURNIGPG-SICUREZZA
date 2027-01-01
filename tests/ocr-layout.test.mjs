import test from "node:test";
import assert from "node:assert/strict";
import { normalizeOcrWords, validateOcrLayout, normalizeOcrBox, addNormalizedOcrCoordinates, normalizePdfTextItems, detectPiiCandidates, buildPrivacyReview } from "../src/core/privacy/ocr-layout.mjs";

test("normalizes Tesseract word text, confidence and pixel bounding boxes", () => {
  const result = normalizeOcrWords([
    { text: "CODICE", confidence: 98.4, bbox: { x0: 10, y0: 20, x1: 80, y1: 42 } },
    { text: "FISCALE", confidence: 130, bbox: { x0: 82, y0: 20, x1: 150, y1: 42 } }
  ], 200, 100);
  assert.equal(result.length, 2);
  assert.equal(result[0].text, "CODICE");
  assert.deepEqual(result[0].bbox, { x0: 10, y0: 20, x1: 80, y1: 42 });
  assert.equal(result[1].confidence, 100);
  assert.equal(validateOcrLayout(result, 200, 100), true);
});

test("rejects malformed or out-of-image OCR boxes", () => {
  const result = normalizeOcrWords([
    { text: "outside", bbox: { x0: 1, y0: 1, x1: 201, y1: 20 } },
    { text: "zero", bbox: { x0: 5, y0: 5, x1: 5, y1: 20 } },
    { text: "missing", bbox: { x0: 1, y0: 1, x1: 10 } },
    { text: " ", bbox: { x0: 1, y0: 1, x1: 10, y1: 10 } }
  ], 200, 100);
  assert.deepEqual(result, []);
  assert.equal(validateOcrLayout(result, 200, 100), false);
});

test("rejects invalid image dimensions", () => {
  assert.throws(() => normalizeOcrWords([], 0, 100), /Dimensioni immagine/);
  assert.equal(validateOcrLayout([{ text: "x", bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } }], 0, 100), false);
});

test("normalizes OCR boxes into page-relative coordinates while preserving pixel boxes", () => {
  const pixels = { x0: 25, y0: 20, x1: 75, y1: 60 };
  assert.deepEqual(normalizeOcrBox(pixels, 100, 80), {
    x0: 0.25, y0: 0.25, x1: 0.75, y1: 0.75
  });
  assert.equal(normalizeOcrBox({ x0: -1, y0: 0, x1: 2, y1: 2 }, 100, 80), null);
  const words = addNormalizedOcrCoordinates([
    { text: "IBAN", bbox: pixels },
    { text: "bad", bbox: { x0: 0, y0: 0, x1: 101, y1: 1 } }
  ], 100, 80);
  assert.equal(words.length, 1);
  assert.deepEqual(words[0].bbox, pixels);
  assert.deepEqual(words[0].normalized, { x0: 0.25, y0: 0.25, x1: 0.75, y1: 0.75 });
});

test("maps PDF.js text spans through rotated/scaled viewport and keeps normalized bounds", () => {
  const viewport = {
    width: 400, height: 600, rotation: 90,
    convertToViewportPoint: (x, y) => [400 - y * 2, x * 2]
  };
  const page = normalizePdfTextItems([
    { str: "CODICE FISCALE", transform: [1,0,0,1,20,30], width: 80, height: 10 },
    { str: "", transform: [1,0,0,1,0,0], width: 10, height: 10 },
    { str: "invalid", transform: [1,0,0,1,0,0], width: 0, height: 10 }
  ], viewport, 3);
  assert.equal(page.pageNumber, 3);
  assert.equal(page.coordinateSpace, "pdfjs-viewport-pixels");
  assert.equal(page.rotation, 90);
  assert.equal(page.spans.length, 1);
  assert.deepEqual(page.spans[0].bbox, { x0: 320, y0: 40, x1: 340, y1: 200 });
  assert.deepEqual(page.spans[0].normalized, { x0: 0.8, y0: 40/600, x1: 0.85, y1: 1/3 });
});


test("detects explicit PII candidates but never declares a page safe to share", () => {
  const page = detectPiiCandidates([
    { text: "Codice fiscale RSSMRA85T10A562S", bbox: { x0: 10, y0: 20, x1: 250, y1: 42 } },
    { text: "IBAN IT60X0542811101000000123456", bbox: { x0: 10, y0: 50, x1: 270, y1: 72 } },
    { text: "Email mario.rossi@example.it", bbox: { x0: 10, y0: 80, x1: 240, y1: 102 } },
    { text: "Dipendente: Mario Rossi", bbox: { x0: 10, y0: 110, x1: 240, y1: 132 } }
  ], 2);
  assert.equal(page.pageNumber, 2);
  assert.equal(page.safeToShare, false);
  assert.equal(page.reviewRequired, true);
  assert.ok(page.candidates.some(item => item.category === "fiscal_code"));
  assert.ok(page.candidates.some(item => item.category === "iban"));
  assert.ok(page.candidates.some(item => item.category === "email"));
  assert.ok(page.candidates.some(item => item.category === "identity_label"));
  assert.ok(page.candidates.every(item => item.geometryAvailable));
  assert.ok(page.unsupportedCategories.includes("signature"));
});

test("flags signature labels as visual-review candidates without claiming to detect handwritten signatures", () => {
  const page = detectPiiCandidates([
    { text: "Firma del dipendente:", bbox: { x0: 20, y0: 200, x1: 145, y1: 218 } }
  ], 1);
  const candidate = page.candidates.find(item => item.category === "signature_label");
  assert.ok(candidate);
  assert.deepEqual(candidate.bbox, { x0: 20, y0: 200, x1: 145, y1: 218 });
  assert.ok(page.unsupportedCategories.includes("signature"));
  assert.equal(page.safeToShare, false);
});

test("PII candidate without valid geometry remains flagged without a redaction box", () => {
  const page = detectPiiCandidates([{ text: "IBAN IT60X0542811101000000123456" }]);
  assert.equal(page.safeToShare, false);
  assert.equal(page.candidates.length, 1);
  assert.equal(page.candidates[0].geometryAvailable, false);
  assert.equal(page.candidates[0].bbox, null);
});


test("builds a page-by-page privacy review from PDF spans and OCR words", () => {
  const review = buildPrivacyReview({
    pdfTextLayoutPages: [{
      pageNumber: 1,
      coordinateSpace: "pdfjs-viewport-pixels",
      width: 600,
      height: 800,
      spans: [
        { text: "Dipendente:", bbox: { x0: 20, y0: 40, x1: 90, y1: 54 } },
        { text: "71736 ZELANO GIANFRANCO", bbox: { x0: 96, y0: 40, x1: 260, y1: 54 } },
        { text: "IBAN IT60X0542811101000000123456", bbox: { x0: 20, y0: 80, x1: 250, y1: 94 } }
      ]
    }],
    ocrLayoutPages: [{
      pageNumber: 2,
      coordinateSpace: "rendered-image-pixels",
      imageWidth: 1200,
      imageHeight: 1600,
      words: [
        { text: "Matricola", bbox: { x0: 20, y0: 100, x1: 100, y1: 120 } },
        { text: "71736", bbox: { x0: 108, y0: 100, x1: 155, y1: 120 } },
        { text: "RSSMRA85T10A562S", bbox: { x0: 20, y0: 160, x1: 210, y1: 180 } }
      ]
    }]
  });
  assert.equal(review.pageCount, 2);
  assert.equal(review.safeToShare, false);
  assert.equal(review.completenessVerified, false);
  assert.equal(review.metadataStatus, "not_verified");
  const pdfPage = review.pages[0];
  assert.ok(pdfPage.candidates.some(item => item.category === "iban"));
  assert.ok(pdfPage.candidates.some(item => item.category === "identity_value" && item.associatedWithLabel));
  const ocrPage = review.pages[1];
  assert.ok(ocrPage.candidates.some(item => item.category === "fiscal_code"));
  assert.ok(ocrPage.candidates.some(item => item.category === "employee_id_value" && item.associatedWithLabel));
  assert.ok(ocrPage.sources.includes("ocr"));
  assert.ok(review.pages.every(page => page.reviewRequired && page.safeToShare === false));
});


test("keeps every document page in privacy review even when OCR returns no layout", () => {
  const review = buildPrivacyReview({
    pageCount: 3,
    pdfTextLayoutPages: [{
      pageNumber: 1,
      coordinateSpace: "pdfjs-viewport-pixels",
      width: 400,
      height: 600,
      spans: [{ text: "Pagina uno", bbox: { x0: 10, y0: 10, x1: 80, y1: 25 } }]
    }],
    ocrLayoutPages: [{
      pageNumber: 3,
      coordinateSpace: "rendered-image-pixels",
      imageWidth: 800,
      imageHeight: 1200,
      words: [{ text: "Pagina tre", bbox: { x0: 20, y0: 20, x1: 100, y1: 40 } }]
    }]
  });
  assert.equal(review.pageCount, 3);
  assert.deepEqual(review.pages.map(page => page.pageNumber), [1, 2, 3]);
  assert.deepEqual(review.missingPageNumbers, [2]);
  assert.equal(review.pages[1].status, "no-readable-layout");
  assert.equal(review.pages[1].safeToShare, false);
  assert.equal(review.completenessVerified, false);
});


test("detects identifiers split across adjacent OCR words using their combined geometry", () => {
  const page = detectPiiCandidates([
    { text: "RSSMRA", bbox: { x0: 10, y0: 20, x1: 65, y1: 38 } },
    { text: "85T10", bbox: { x0: 68, y0: 20, x1: 112, y1: 38 } },
    { text: "A562S", bbox: { x0: 115, y0: 20, x1: 160, y1: 38 } }
  ], 1);
  const candidate = page.candidates.find(item => item.category === "fiscal_code" && item.bbox?.x0 === 10 && item.bbox?.x1 === 160);
  assert.ok(candidate, "Il codice fiscale spezzato non è stato riconosciuto come sequenza.");
  assert.equal(candidate.geometryAvailable, true);
  assert.equal(page.safeToShare, false);
});

test("associates name, address, IBAN and contact labels with nearby values", () => {
  const review = buildPrivacyReview({
    pageCount: 1,
    pdfTextLayoutPages: [{
      pageNumber: 1, width: 600, height: 300, coordinateSpace: "pdfjs-viewport-pixels",
      spans: [
        { text: "Cognome:", bbox: { x0: 10, y0: 20, x1: 70, y1: 34 } },
        { text: "Zelano", bbox: { x0: 76, y0: 20, x1: 125, y1: 34 } },
        { text: "Nome:", bbox: { x0: 180, y0: 20, x1: 220, y1: 34 } },
        { text: "Gianfranco", bbox: { x0: 226, y0: 20, x1: 310, y1: 34 } },
        { text: "IBAN:", bbox: { x0: 10, y0: 60, x1: 50, y1: 74 } },
        { text: "IT60X0542811101000000123456", bbox: { x0: 56, y0: 60, x1: 260, y1: 74 } },
        { text: "Email:", bbox: { x0: 10, y0: 100, x1: 50, y1: 114 } },
        { text: "gpg@example.it", bbox: { x0: 56, y0: 100, x1: 160, y1: 114 } }
      ]
    }]
  });
  const candidates = review.pages[0].candidates;
  assert.ok(candidates.some(item => item.category === "identity_value" && item.associatedWithLabel && item.bbox.x0 === 76));
  assert.ok(candidates.some(item => item.category === "identity_value" && item.associatedWithLabel && item.bbox.x0 === 226));
  assert.ok(candidates.some(item => item.category === "iban" && item.associatedWithLabel));
  assert.ok(candidates.some(item => item.category === "email" && item.associatedWithLabel));
  assert.equal(review.safeToShare, false);
});


test("detects IBAN split into adjacent OCR groups and values placed below labels", () => {
  const split = detectPiiCandidates([
    { text: "IT60X054", bbox: { x0: 10, y0: 20, x1: 82, y1: 38 } },
    { text: "2811101000", bbox: { x0: 86, y0: 20, x1: 175, y1: 38 } },
    { text: "000123456", bbox: { x0: 179, y0: 20, x1: 260, y1: 38 } }
  ]);
  assert.ok(split.candidates.some(item => item.category === "iban" && item.bbox?.x0 === 10 && item.bbox?.x1 === 260));

  const below = buildPrivacyReview({
    pageCount: 1,
    pdfTextLayoutPages: [{
      pageNumber: 1, width: 400, height: 300,
      spans: [
        { text: "Indirizzo:", bbox: { x0: 20, y0: 30, x1: 95, y1: 45 } },
        { text: "Via Roma 12, Bari", bbox: { x0: 20, y0: 49, x1: 180, y1: 65 } }
      ]
    }]
  });
  assert.ok(below.pages[0].candidates.some(item => item.category === "address_value" && item.associatedWithLabel));
});


test("covers the G4 payroll layout pattern with identity fields above or beside values", () => {
  const review = buildPrivacyReview({
    pageCount: 2,
    pdfTextLayoutPages: [
      {
        pageNumber: 1, width: 1000, height: 1400,
        coordinateSpace: "pdfjs-viewport-pixels",
        spans: [
          { text: "Dipendente", bbox: { x0: 480, y0: 220, x1: 550, y1: 238 } },
          { text: "Mario Rossi", bbox: { x0: 480, y0: 242, x1: 590, y1: 260 } }
        ]
      },
      {
        pageNumber: 2, width: 1000, height: 1400,
        coordinateSpace: "pdfjs-viewport-pixels",
        spans: [
          { text: "MATRICOLA INPS AZIENDA", bbox: { x0: 250, y0: 100, x1: 390, y1: 116 } },
          { text: "1234567890", bbox: { x0: 395, y0: 100, x1: 470, y1: 116 } },
          { text: "COGNOME E NOME", bbox: { x0: 480, y0: 100, x1: 590, y1: 116 } },
          { text: "Mario Rossi", bbox: { x0: 595, y0: 100, x1: 690, y1: 116 } },
          { text: "CODICE FISCALE", bbox: { x0: 30, y0: 140, x1: 135, y1: 156 } },
          { text: "RSSMRA85T10A562S", bbox: { x0: 30, y0: 160, x1: 180, y1: 176 } },
          { text: "COMUNE DI RESIDENZA", bbox: { x0: 190, y0: 140, x1: 330, y1: 156 } },
          { text: "BARI", bbox: { x0: 190, y0: 160, x1: 230, y1: 176 } },
          { text: "IT60X0542811101000000123456", bbox: { x0: 30, y0: 900, x1: 280, y1: 916 } }
        ]
      }
    ]
  });
  assert.equal(review.pageCount, 2);
  assert.equal(review.safeToShare, false);
  assert.ok(review.pages[0].candidates.some(item => item.category === "identity_value" && item.associatedWithLabel));
  assert.ok(review.pages[1].candidates.some(item => item.category === "employee_id_value" && item.associatedWithLabel));
  assert.ok(review.pages[1].candidates.some(item => item.category === "identity_value" && item.associatedWithLabel));
  assert.ok(review.pages[1].candidates.some(item => item.category === "fiscal_code"));
  assert.ok(review.pages[1].candidates.some(item => item.category === "address_value" && item.associatedWithLabel));
  assert.ok(review.pages[1].candidates.some(item => item.category === "iban"));
  assert.equal(review.completenessVerified, false);
});


test("flags Securpol-style current-account details next to the C/C label", () => {
  const review = buildPrivacyReview({
    pageCount: 1,
    pdfTextLayoutPages: [{
      pageNumber: 1, width: 900, height: 1200,
      coordinateSpace: "pdfjs-viewport-pixels",
      spans: [
        { text: "BANCA BPM S.P.A.", bbox: { x0: 550, y0: 1000, x1: 680, y1: 1016 } },
        { text: "C/C", bbox: { x0: 550, y0: 1030, x1: 575, y1: 1046 } },
        { text: "000000002981", bbox: { x0: 580, y0: 1030, x1: 680, y1: 1046 } }
      ]
    }]
  });
  const candidates = review.pages[0].candidates;
  assert.ok(candidates.some(item => item.category === "bank_account_value" && item.associatedWithLabel));
  assert.equal(review.safeToShare, false);
  assert.equal(review.completenessVerified, false);
  assert.ok(detectPiiCandidates([{ text: "C/C", bbox: { x0: 1, y0: 1, x1: 20, y1: 15 } }]).candidates.some(item => item.category === "bank_account_label"));
});


test("classifies the Securpol 'Codice dipendente' field as an employee identifier", () => {
  const review = buildPrivacyReview({
    pageCount: 1,
    pdfTextLayoutPages: [{
      pageNumber: 1, width: 900, height: 300,
      coordinateSpace: "pdfjs-viewport-pixels",
      spans: [
        { text: "Codice dipendente", bbox: { x0: 20, y0: 40, x1: 130, y1: 56 } },
        { text: "0001907", bbox: { x0: 136, y0: 40, x1: 190, y1: 56 } },
        { text: "COGNOME NOME", bbox: { x0: 220, y0: 40, x1: 320, y1: 56 } },
        { text: "Mario Rossi", bbox: { x0: 326, y0: 40, x1: 420, y1: 56 } },
        { text: "Codice Fiscale", bbox: { x0: 20, y0: 80, x1: 110, y1: 96 } },
        { text: "RSSMRA85T10A562S", bbox: { x0: 20, y0: 100, x1: 170, y1: 116 } }
      ]
    }]
  });
  const candidates = review.pages[0].candidates;
  assert.ok(candidates.some(item => item.category === "employee_id_value" && item.associatedWithLabel));
  assert.ok(candidates.some(item => item.category === "identity_value" && item.associatedWithLabel));
  assert.ok(candidates.some(item => item.category === "fiscal_code"));
  assert.equal(review.safeToShare, false);
});


test("flags repeated Securpol identity headers on every payroll page", () => {
  const makePage = pageNumber => ({
    pageNumber, width: 900, height: 1300, coordinateSpace: "pdfjs-viewport-pixels",
    spans: [
      { text: "Indirizzo", bbox: { x0: 30, y0: 60, x1: 85, y1: 74 } },
      { text: "Via Esempio 10", bbox: { x0: 30, y0: 78, x1: 145, y1: 94 } },
      { text: "Codice Fiscale", bbox: { x0: 30, y0: 100, x1: 110, y1: 114 } },
      { text: "RSSMRA85T10A562S", bbox: { x0: 30, y0: 118, x1: 180, y1: 134 } },
      { text: "Codice dipendente", bbox: { x0: 240, y0: 100, x1: 350, y1: 114 } },
      { text: "00001234", bbox: { x0: 355, y0: 100, x1: 420, y1: 114 } }
    ]
  });
  const review = buildPrivacyReview({ pageCount: 3, pdfTextLayoutPages: [makePage(1), makePage(2), makePage(3)] });
  for (const page of review.pages) {
    const candidates = page.candidates;
    assert.ok(candidates.some(item => item.category === "address_value" && item.associatedWithLabel), `indirizzo non segnalato a pagina ${page.pageNumber}`);
    assert.ok(candidates.some(item => item.category === "fiscal_code"), `codice fiscale non segnalato a pagina ${page.pageNumber}`);
    assert.ok(candidates.some(item => item.category === "employee_id_value" && item.associatedWithLabel), `codice dipendente non segnalato a pagina ${page.pageNumber}`);
  }
  assert.equal(review.safeToShare, false);
});

test("flags birth, identity document, vehicle and stamp labels with nearby values",()=>{
 const review=buildPrivacyReview({
  pageCount:1,
  pdfTextLayoutPages:[{pageNumber:1,width:800,height:500,spans:[
   {text:"Data di nascita:",bbox:{x0:20,y0:20,x1:120,y1:36}},
   {text:"10/05/1985",bbox:{x0:126,y0:20,x1:205,y1:36}},
   {text:"Luogo di nascita:",bbox:{x0:20,y0:60,x1:130,y1:76}},
   {text:"Bari",bbox:{x0:136,y0:60,x1:175,y1:76}},
   {text:"Documento di identita:",bbox:{x0:20,y0:100,x1:160,y1:116}},
   {text:"AZ1234567",bbox:{x0:166,y0:100,x1:240,y1:116}},
   {text:"Targa:",bbox:{x0:20,y0:140,x1:65,y1:156}},
   {text:"AB123CD",bbox:{x0:71,y0:140,x1:130,y1:156}},
   {text:"Timbro aziendale",bbox:{x0:20,y0:180,x1:150,y1:196}}
  ]}]
 });
 const c=review.pages[0].candidates;
 assert.ok(c.some(x=>x.category==="identity_value"&&x.associatedWithLabel&&x.bbox.x0===126));
 assert.ok(c.some(x=>x.category==="identity_value"&&x.associatedWithLabel&&x.bbox.x0===136));
 assert.ok(c.some(x=>x.category==="identity_value"&&x.associatedWithLabel&&x.bbox.x0===166));
 assert.ok(c.some(x=>x.category==="identity_value"&&x.associatedWithLabel&&x.bbox.x0===71));
 assert.ok(c.some(x=>x.category==="signature_label"));
 assert.equal(review.safeToShare,false);
});


test("ricompone etichette privacy spezzate su più parole OCR", () => {
  const review = buildPrivacyReview({
    pageCount: 1,
    ocrLayoutPages: [{
      pageNumber: 1, imageWidth: 900, imageHeight: 500,
      coordinateSpace: "rendered-image-pixels",
      words: [
        { text: "Codice", bbox: { x0: 20, y0: 40, x1: 75, y1: 58 } },
        { text: "Fiscale", bbox: { x0: 78, y0: 40, x1: 140, y1: 58 } },
        { text: "RSSMRA85T10A562S", bbox: { x0: 146, y0: 40, x1: 290, y1: 58 } },
        { text: "Cognome", bbox: { x0: 20, y0: 90, x1: 90, y1: 108 } },
        { text: "e", bbox: { x0: 93, y0: 90, x1: 103, y1: 108 } },
        { text: "Nome", bbox: { x0: 106, y0: 90, x1: 150, y1: 108 } },
        { text: "Rossi", bbox: { x0: 156, y0: 90, x1: 200, y1: 108 } }
      ]
    }]
  });
  const candidates = review.pages[0].candidates;
  assert.ok(candidates.some(item => item.category === "fiscal_code"));
  assert.ok(candidates.some(item => item.category === "fiscal_code" && item.associatedWithLabel &&
    item.bbox.x0 === 146 && item.bbox.x1 === 290));
  assert.ok(candidates.some(item => item.category === "identity_value" && item.associatedWithLabel &&
    item.bbox.x0 === 156 && item.bbox.x1 === 200));
  assert.equal(review.safeToShare, false);
});


test("associa Partita IVA, codice cliente e CAP ai rispettivi valori da oscurare", () => {
  const review = buildPrivacyReview({
    pageCount: 1,
    pdfTextLayoutPages: [{
      pageNumber: 1, width: 700, height: 300,
      coordinateSpace: "pdfjs-viewport-pixels",
      spans: [
        { text: "Partita IVA:", bbox: { x0: 20, y0: 30, x1: 100, y1: 46 } },
        { text: "01234567890", bbox: { x0: 106, y0: 30, x1: 190, y1: 46 } },
        { text: "Codice cliente:", bbox: { x0: 240, y0: 30, x1: 340, y1: 46 } },
        { text: "ABC12345", bbox: { x0: 346, y0: 30, x1: 410, y1: 46 } },
        { text: "CAP:", bbox: { x0: 20, y0: 80, x1: 55, y1: 96 } },
        { text: "70024", bbox: { x0: 61, y0: 80, x1: 100, y1: 96 } }
      ]
    }]
  });
  const candidates = review.pages[0].candidates;
  assert.ok(candidates.some(item => item.category === "tax_identifier_value" && item.associatedWithLabel && item.bbox.x0 === 106));
  assert.ok(candidates.some(item => item.category === "identity_value" && item.associatedWithLabel && item.bbox.x0 === 346));
  assert.ok(!candidates.some(item => item.category === "tax_identifier_value" && item.associatedWithLabel && item.bbox.x0 === 346),
    "il valore del codice cliente non deve essere associato alla Partita IVA");
  assert.ok(!candidates.some(item => item.category === "identity_value" && item.associatedWithLabel && item.bbox.x0 === 106),
    "il valore della Partita IVA non deve essere associato al codice cliente");
  assert.ok(candidates.some(item => item.category === "address_value" && item.associatedWithLabel && item.bbox.x0 === 61));
  assert.equal(review.safeToShare, false);
  assert.equal(review.completenessVerified, false);
});
