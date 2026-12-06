import test from "node:test";
import assert from "node:assert/strict";

const shouldOcr = page => !String(page.text ?? "").trim();

test("OCR is used for pages with no selectable text", () => {
  assert.equal(shouldOcr({ text: "" }), true);
  assert.equal(shouldOcr({ text: "   " }), true);
});

test("OCR does not overwrite short but valid native text", () => {
  assert.equal(shouldOcr({ text: "Paga base 1.468,88" }), false);
  assert.equal(shouldOcr({ text: "Netto 1.250,00" }), false);
});
