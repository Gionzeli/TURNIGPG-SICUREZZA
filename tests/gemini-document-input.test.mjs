import test from "node:test";
import assert from "node:assert/strict";
import { prepareGeminiInput } from "../gemini-document-input.js";

test("Gemini refuses the original document until local redaction is verified", async () => {
  const status = { textContent: "" };
  const original = new Blob(["personal payroll content"], { type: "application/pdf" });
  await assert.rejects(
    prepareGeminiInput(original, status),
    /oscuramento locale dei dati personali non ancora verificato/i
  );
  assert.match(status.textContent, /Invio Gemini bloccato/i);
});
