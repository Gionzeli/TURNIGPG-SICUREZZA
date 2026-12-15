import test from "node:test";
import assert from "node:assert/strict";
import { normalizeOcrWords, validateOcrLayout, normalizeOcrBox, addNormalizedOcrCoordinates, normalizePdfTextItems } from "../src/core/privacy/ocr-layout.mjs";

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
