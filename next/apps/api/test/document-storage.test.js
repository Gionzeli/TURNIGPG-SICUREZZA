import test from "node:test";
import assert from "node:assert/strict";
import { validatePdf } from "../src/document-storage.js";

test("accepts a buffer with PDF signature", () => {
  assert.equal(validatePdf(Buffer.from("%PDF-1.7")), true);
});

test("rejects non-PDF content and short buffers", () => {
  assert.equal(validatePdf(Buffer.from("hello")), false);
  assert.equal(validatePdf(Buffer.from("%PD")), false);
  assert.equal(validatePdf(null), false);
});
