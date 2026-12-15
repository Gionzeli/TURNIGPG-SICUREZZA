import test from "node:test";
import assert from "node:assert/strict";
import { prepareGeminiInput } from "../gemini-document-input.js";
// The browser reader attaches its API to window at module evaluation time.
// A minimal global keeps this pure normalization test runnable in Node.
globalThis.window = {};
const { normalizeShifts } = await import("../firebase-ai-reader.js");

test("Gemini rifiuta ogni formato finché la redazione locale non è verificata", async () => {
  const status = { textContent: "" };
  const formats = [
    ["application/pdf", "documento.pdf"],
    ["image/jpeg", "documento.jpg"],
    ["image/png", "documento.png"],
    ["image/webp", "documento.webp"]
  ];
  for (const [type, name] of formats) {
    const original = new Blob(["personal payroll content"], { type });
    Object.defineProperty(original, "name", { value: name });
    await assert.rejects(
      prepareGeminiInput(original, status),
      /oscuramento locale dei dati personali non ancora verificato/i
    );
    assert.match(status.textContent, /Invio Gemini bloccato/i);
    assert.equal(original.size, 24, "il file originale non deve essere modificato");
  }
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
