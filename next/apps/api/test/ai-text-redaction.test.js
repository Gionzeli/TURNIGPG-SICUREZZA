import test from "node:test";
import assert from "node:assert/strict";
import { redactAiText } from "../src/ai-text-redaction.js";

test("redacts supplied employee and company identifiers case-insensitively", () => {
  const result = redactAiText("Dipendente: Mario Rossi · SECURPOL", ["Mario Rossi", "Securpol"]);
  assert.doesNotMatch(result, /Mario Rossi|SECURPOL/i);
  assert.match(result, /IDENTIFICATIVO OSCURATO/);
});

test("redacts tax code, IBAN, email and phone while preserving payroll facts", () => {
  const source = "CF RSSMRA80A01H501U IBAN IT60X0542811101000000123456 email prova@example.it tel 3331234567\nOre ordinarie 94,25 · straordinario 40,50 · netto 1.643,00 · turno 22:00-06:00";
  const result = redactAiText(source);
  assert.doesNotMatch(result, /RSSMRA80A01H501U|IT60X0542811101000000123456|prova@example\.it|3331234567/i);
  assert.match(result, /Ore ordinarie 94,25/);
  assert.match(result, /straordinario 40,50/);
  assert.match(result, /netto 1\.643,00/);
  assert.match(result, /22:00-06:00/);
});

test("does not mistake long payroll amounts for phone numbers", () => {
  const result = redactAiText("Imponibile 12345678,90 · ore 40,50000");
  assert.match(result, /12345678,90/);
  assert.match(result, /40,50000/);
});
