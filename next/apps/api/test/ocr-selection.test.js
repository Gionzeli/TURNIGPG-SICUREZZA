import test from "node:test";
import assert from "node:assert/strict";
import { shouldRunOcrOnPage } from "../src/ocr.js";

test("OCR is selected for pages without selectable text", () => {
  assert.equal(shouldRunOcrOnPage(""), true);
  assert.equal(shouldRunOcrOnPage("   "), true);
});

test("OCR is also selected for sparse native text that may omit scanned tables", () => {
  assert.equal(shouldRunOcrOnPage("Paga base 1.468,88"), true);
  assert.equal(shouldRunOcrOnPage("Netto 1.250,00"), true);
  assert.equal(shouldRunOcrOnPage([
    "DATI AZIENDALI E DIPENDENTE",
    "PERIODO DI RIFERIMENTO SETTEMBRE 2026",
    "RIEPILOGO PRESENZE E GIUSTIFICATIVI",
    "TABELLA ORE E TIMBRATURE NON SELEZIONABILE"
  ].join("\\n")), true);
});

test("OCR is skipped when the page already contains a substantial text layer", () => {
  assert.equal(shouldRunOcrOnPage([
      "RIEPILOGO PRESENZE E RETRIBUZIONE DEL MESE",
      "Ore ordinarie 160,00",
      "Ore straordinarie 12,00",
      "Totale competenze e trattenute",
      "Dati fiscali e previdenziali riepilogativi"
    ].join("\n")), false);
});
