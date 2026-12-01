import test from "node:test";
import assert from "node:assert/strict";
import { validateSkillDocument, SKILL_DOCUMENT_LIMITS } from "../src/storage/skill-document-store.mjs";

test("accetta PDF e immagini comuni entro il limite", () => {
  for (const type of ["application/pdf", "image/jpeg", "image/png", "image/webp"]) {
    assert.equal(validateSkillDocument({ name: "documento", type, size: 1024 }).ok, true);
  }
});

test("rifiuta formati attivi o non previsti", () => {
  for (const type of ["text/html", "image/svg+xml", "application/javascript", "application/zip"]) {
    assert.deepEqual(validateSkillDocument({ name: "file", type, size: 100 }).reason, "type");
  }
});

test("rifiuta file vuoti, troppo grandi o senza nome", () => {
  assert.equal(validateSkillDocument({ name: "vuoto.pdf", type: "application/pdf", size: 0 }).reason, "size");
  assert.equal(validateSkillDocument({ name: "grande.pdf", type: "application/pdf", size: SKILL_DOCUMENT_LIMITS.maxFileBytes + 1 }).reason, "size");
  assert.equal(validateSkillDocument({ name: "", type: "application/pdf", size: 10 }).reason, "name");
});

test("espone limiti coerenti per allegato e backup", () => {
  assert.equal(SKILL_DOCUMENT_LIMITS.maxFileBytes, 8 * 1024 * 1024);
  assert.equal(SKILL_DOCUMENT_LIMITS.maxBackupBytes, 12 * 1024 * 1024);
});
