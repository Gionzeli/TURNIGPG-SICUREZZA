import test from "node:test";
import assert from "node:assert/strict";
import { extractPdfText } from "../src/pdf-extractor.js";

test("rejects malformed PDF data instead of returning invented text", async () => {
  await assert.rejects(() => extractPdfText(Buffer.from("%PDF-not-a-real-document")));
});
