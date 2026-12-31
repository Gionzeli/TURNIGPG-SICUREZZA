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
  const blocks = [...html.matchAll(/<script((?:\\s[^>]*)?)>([\\s\\S]*?)<\\/script>/gi)].filter(match => !/\\btype=["']module["']/i.test(match[1])).map(match => match[2]).filter(source => source.trim());
  assert.ok(blocks.length > 0, "nessuno script inline trovato");
  for (const [index, source] of blocks.entries()) {
    assert.doesNotThrow(() => new Script(source, { filename: "index.html:inline-" + index }), "script inline " + index);
  }
});


import { sameSkillDocumentContent, removeRestoredSkillDocuments } from "../src/storage/skill-document-store.mjs";

test("confronta il contenuto degli allegati senza basarsi sul solo nome", async () => {
  assert.equal(await sameSkillDocumentContent(new Blob(["stesso"], { type: "application/pdf" }), new Blob(["stesso"], { type: "application/pdf" })), true);
  assert.equal(await sameSkillDocumentContent(new Blob(["vecchio"], { type: "application/pdf" }), new Blob(["nuovo"], { type: "application/pdf" })), false);
  assert.equal(await sameSkillDocumentContent(new Blob(["stesso"], { type: "application/pdf" }), new Blob(["stesso"], { type: "image/png" })), false);
});

test("il ripristino usa add e non put e prevede rollback condizionato", async () => {
  const source = readFileSync(new URL("../src/storage/skill-document-store.mjs", import.meta.url), "utf8");
  const restore = source.slice(source.indexOf("export async function restoreSkillDocuments"), source.indexOf("export async function removeRestoredSkillDocuments"));
  const rollback = source.slice(source.indexOf("export async function removeRestoredSkillDocuments"), source.indexOf("export async function removeOrphanedSkillDocuments"));
  assert.match(restore, /store\.add\(record\)/);
  assert.doesNotMatch(restore, /store\.put\(/);
  assert.match(restore, /nessun documento è stato sovrascritto/);
  assert.match(rollback, /current\.updatedAt !== candidate\.updatedAt/);
  assert.match(rollback, /keep\.has\(String\(candidate\.id\)\)/);
});

test("l'importazione backup ripristina le schede prima degli allegati e annulla gli allegati creati in caso di errore o undo", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf('$("file").onchange=');
  const end = html.indexOf('fillParams();fillProfile();resetForm();', start);
  const handler = html.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(handler, /prev=\{p:cloneData\(S\.params\)/);
  assert.ok(handler.indexOf("prev=") < handler.indexOf("restoreSkillDocuments"));
  assert.match(handler, /removeRestoredSkillDocuments/);
  assert.match(handler, /restoredSkillDocumentState\.created/);
  assert.match(handler, /Rollback/);
});
