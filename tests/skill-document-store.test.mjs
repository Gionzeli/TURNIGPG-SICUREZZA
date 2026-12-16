import test from "node:test";
import assert from "node:assert/strict";
import { validateSkillDocument, skillDocumentDatabaseName, SKILL_DOCUMENT_LIMITS } from "../src/storage/skill-document-store.mjs";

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

test("usa un database distinto per ogni UID Firebase valido", () => {
  assert.equal(skillDocumentDatabaseName("admin-uid_123"), "turnigpg-private-documents-v1-admin-uid_123");
  assert.notEqual(skillDocumentDatabaseName("account-a"), skillDocumentDatabaseName("account-b"));
});

test("blocca identità assenti o non valide", () => {
  for (const ownerId of [null, "", "   ", "../admin", "user/other", "uid with spaces"]) {
    assert.throws(() => skillDocumentDatabaseName(ownerId), /Identità account non disponibile/);
  }
});

test("espone limiti coerenti per allegato e backup", () => {
  assert.equal(SKILL_DOCUMENT_LIMITS.maxFileBytes, 8 * 1024 * 1024);
  assert.equal(SKILL_DOCUMENT_LIMITS.maxBackupBytes, 12 * 1024 * 1024);
});

import { readFileSync } from "node:fs";
import { Script } from "node:vm";

test("gli script inline dell'app restano sintatticamente validi", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const blocks = [...html.matchAll(/<script(?:\\s[^>]*)?>([\\s\\S]*?)<\\/script>/gi)].map(match => match[1]).filter(source => source.trim());
  assert.ok(blocks.length > 0, "nessuno script inline trovato");
  for (const [index, source] of blocks.entries()) {
    assert.doesNotThrow(() => new Script(source, { filename: "index.html:inline-" + index }), "script inline " + index);
  }
});
