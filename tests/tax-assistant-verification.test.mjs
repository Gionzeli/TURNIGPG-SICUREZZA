import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/ui/tax-assistant-page.js", import.meta.url), "utf8");

test("una risposta positiva non viene classificata automaticamente come verificata", () => {
  assert.ok(source.includes('const isVerified = verified[index] === true;'));
  assert.ok(source.includes('const status = isVerified ? "verified" : "pending";'));
  assert.ok(!source.includes('answer === "yes" ? "verified"'));
  assert.ok(!source.includes('answer === "no" ? "verified"'));
  assert.ok(!source.includes('answer === "na" ? "not-applicable"'));
});

test("la verifica richiede una conferma esplicita e viene salvata separatamente dalle risposte", () => {
  assert.ok(source.includes("data-tax-verify-step"));
  assert.ok(source.includes('verify.textContent = item.isVerified ? "Annulla verifica" : "Conferma: ho controllato sul portale";'));
  assert.ok(source.includes("verified:{...verified}"));
  assert.ok(source.includes("delete verified[stepIndex]"));
});

test("le vecchie risposte vengono riprese senza trasformarle in verifiche", () => {
  assert.ok(source.includes('if (saved.verified && typeof saved.verified === "object")'));
  assert.ok(source.includes("saved.verified[i] === true && answers[i]"));
});
