import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("l'avvio non cancella conferme personali dei riposi lavorati", () => {
  assert.doesNotMatch(html, /removeInjectedDecemberWorkedRestEntries/);
  assert.doesNotMatch(html, /user-confirmed-2026-12-23-farmacia-modugno/);
});
