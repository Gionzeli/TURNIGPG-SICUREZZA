import test from "node:test";
import assert from "node:assert/strict";
import { shouldRunOcrOnPage } from "./ocr.js";

test("OCR runs when a PDF page has no selectable text", () => {
  assert.equal(shouldRunOcrOnPage(""), true);
  assert.equal(shouldRunOcrOnPage("   "), true);
});

test("OCR also runs when a page has only a short selectable header", () => {
  assert.equal(shouldRunOcrOnPage("SECU RPOL - Cedolino marzo"), true);
});

test("OCR runs when a page has too few text rows to represent its tables", () => {
  assert.equal(shouldRunOcrOnPage("RIGA UNO\nRIGA DUE"), true);
});

test("OCR is skipped when the native text layer is sufficiently populated", () => {
  const pageText = [
    "DIPENDENTE MARIO ROSSI",
    "MESE DI COMPETENZA MARZO 2026",
    "RETRIBUZIONE ORDINARIA 94,25",
    "STRAORDINARIO 40,50",
    "CONTRIBUTI INPS 123,45"
  ].join("\n");
  assert.equal(shouldRunOcrOnPage(pageText), false);
});
