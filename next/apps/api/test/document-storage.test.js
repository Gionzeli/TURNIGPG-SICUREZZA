import test from "node:test";
import assert from "node:assert/strict";
import { validatePdf, storePdf, createPdfStorage } from "../src/document-storage.js";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test("accepts a buffer with PDF signature", () => {
  assert.equal(validatePdf(Buffer.from("%PDF-1.7")), true);
});

test("rejects non-PDF content and short buffers", () => {
  assert.equal(validatePdf(Buffer.from("hello")), false);
  assert.equal(validatePdf(Buffer.from("%PD")), false);
  assert.equal(validatePdf(null), false);
});

test("writes a verified private backup copy and removes both copies", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "turni-pdf-backup-"));
  const primary = path.join(root, "primary");
  const backup = path.join(root, "backup-volume");
  const pdf = Buffer.from("%PDF-1.7\\nbackup test");
  let stored;
  try {
    stored = await storePdf(pdf, primary, backup);
    assert.deepEqual(await readFile(path.join(primary, stored.storageKey)), pdf);
    assert.deepEqual(await readFile(path.join(backup, stored.storageKey)), pdf);
    await stored.remove();
    await assert.rejects(readFile(path.join(primary, stored.storageKey)), { code: "ENOENT" });
    await assert.rejects(readFile(path.join(backup, stored.storageKey)), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects using the same directory for primary and backup", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "turni-pdf-same-"));
  try {
    await assert.rejects(storePdf(Buffer.from("%PDF-1.7"), root, root), /directory di backup/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects primary and backup paths resolving to same directory", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "turni-pdf-alias-"));
  const alias = path.join(root, "alias");
  try {
    await (await import("node:fs/promises")).symlink(root, alias, "dir");
    await assert.rejects(storePdf(Buffer.from("%PDF-1.7"), root, alias), /risolvono alla stessa directory/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test("Supabase provider uploads, downloads and deletes through private server credentials", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  let savedPdf = null;
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    if (init.method === "POST") {
      savedPdf = Buffer.from(init.body);
      return new Response(null, { status: 200 });
    }
    if (init.method === "GET") return new Response(savedPdf, { status: 200 });
    if (init.method === "DELETE") return new Response(null, { status: 200 });
    throw new Error("Metodo inatteso");
  };
  try {
    const storage = createPdfStorage({
      storageProvider: "supabase",
      supabaseUrl: "https://example-project.supabase.co/",
      supabaseServiceRoleKey: "server-only-secret",
      supabaseStorageBucket: "private-pdfs"
    });
    const pdf = Buffer.from("%PDF-1.7\\ncloud test");
    const stored = await storage.store(pdf);
    assert.deepEqual(await storage.read(stored.storageKey), pdf);
    await stored.remove();
    await storage.remove(stored.storageKey);
    assert.equal(requests.length, 4);
    assert.match(requests[0].url, /\\/storage\\/v1\\/object\\/private-pdfs\\//);
    assert.match(requests[1].url, /\\/storage\\/v1\\/object\\/authenticated\\/private-pdfs\\//);
    assert.equal(requests[0].init.headers.apikey, "server-only-secret");
    assert.equal(requests[1].init.headers.Authorization, "Bearer server-only-secret");
    assert.deepEqual(JSON.parse(requests[2].init.body), { prefixes: [stored.storageKey] });
    assert.equal(requests[0].url.includes("server-only-secret"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Supabase provider refuses incomplete or insecure configuration", () => {
  assert.throws(() => createPdfStorage({
    storageProvider: "supabase",
    supabaseUrl: "http://example-project.supabase.co",
    supabaseServiceRoleKey: "secret",
    supabaseStorageBucket: "private-pdfs"
  }), /Configurazione Supabase Storage incompleta/);
});
