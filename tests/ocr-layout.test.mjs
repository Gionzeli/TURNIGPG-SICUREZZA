import test from "node:test";
import assert from "node:assert/strict";
import { normalizeOcrWords, validateOcrLayout } from "../src/core/privacy/ocr-layout.mjs";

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
