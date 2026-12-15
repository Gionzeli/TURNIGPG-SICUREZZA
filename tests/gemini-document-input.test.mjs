import test from "node:test";
import assert from "node:assert/strict";
import { prepareGeminiInput } from "../gemini-document-input.js";
import { normalizeShifts } from "../firebase-ai-reader.js";

test("Gemini refuses the original document until local redaction is verified", async () => {
  const status = { textContent: "" };
  const original = new Blob(["personal payroll content"], { type: "application/pdf" });
  await assert.rejects(
    prepareGeminiInput(original, status),
    /oscuramento locale dei dati personali non ancora verificato/i
  );
  assert.match(status.textContent, /Invio Gemini bloccato/i);
});


test("Gemini conserva il compensativo lavorato con orari come causale distinta", () => {
  const result = normalizeShifts({ shifts: [
    { date: "2026-09-03", type: "riposo_compensativo_lavorato", start_time: "06:00", end_time: "14:00", post: "Varco Ennio" },
    { date: "2026-09-02", type: "turno_riposo", start_time: "06:00", end_time: "14:00", post: "Ronda" },
    { date: "2026-09-01", type: "riposo_compensativo_lavorato", start_time: "", end_time: "", post: "Varco Ennio" }
  ] });
  assert.equal(result.shifts.length, 2);
  assert.equal(result.shifts[0].type, "riposo_compensativo_lavorato");
  assert.equal(result.shifts[0].start_time, "06:00");
  assert.equal(result.shifts[0].end_time, "14:00");
  assert.equal(result.shifts[1].type, "turno_riposo");
});
