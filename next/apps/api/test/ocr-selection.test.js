import test from "node:test";
import assert from "node:assert/strict";

test("OCR threshold treats short native text as a scan candidate", () => {
  const shouldOcr = page => page.text.length < 20;
  assert.equal(shouldOcr({ text: "" }), true);
  assert.equal(shouldOcr({ text: "few words" }), true);
  assert.equal(shouldOcr({ text: "This page already contains enough selectable text." }), false);
});
