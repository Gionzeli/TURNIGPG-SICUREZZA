import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

async function runInstall(fetchAsset) {
  const handlers = {};
  const stored = new Map();
  const deleted = [];
  let openedCache = "";
  let skipWaitingCalls = 0;
  const cache = {
    async addAll(items) { for (const item of items) stored.set(item, true); },
    async put(key, value) { stored.set(key, value); }
  };
  const self = {
    addEventListener(type, handler) { handlers[type] = handler; },
    async skipWaiting() { skipWaitingCalls++; }
  };
  const caches = {
    async open(name) { openedCache = name; return cache; },
    async delete(name) { deleted.push(name); stored.clear(); return true; }
  };
  vm.runInNewContext(sw, {
    self, caches, fetch: fetchAsset, Promise, Error, setTimeout
  });
  assert.equal(typeof handlers.install, "function", "handler install non registrato");
  let installPromise;
  handlers.install({ waitUntil(promise) { installPromise = promise; } });
  assert.ok(installPromise, "waitUntil non ha ricevuto la promise di installazione");
  let failure;
  try { await installPromise; } catch (error) { failure = error; }
  return { failure, stored, deleted, openedCache, skipWaitingCalls };
}

test("un errore HTTP temporaneo viene ritentato e la versione completa si installa", async () => {
  const attempts = new Map();
  const result = await runInstall(async asset => {
    const count = (attempts.get(asset) || 0) + 1;
    attempts.set(asset, count);
    if (asset === "firebase-config.js" && count === 1) return { ok: false, status: 503 };
    return { ok: true, status: 200 };
  });
  assert.equal(result.failure, undefined);
  assert.equal(attempts.get("firebase-config.js"), 2, "il 503 temporaneo deve provocare un nuovo tentativo");
  assert.equal(result.skipWaitingCalls, 1, "la nuova versione deve attivarsi solo dopo il precache completo");
  assert.deepEqual(result.deleted, [], "la cache valida non deve essere eliminata");
});

test("un errore 404 definitivo interrompe l'installazione e rimuove solo la cache incompleta", async () => {
  const attempts = new Map();
  const result = await runInstall(async asset => {
    attempts.set(asset, (attempts.get(asset) || 0) + 1);
    if (asset === "firebase-config.js") return { ok: false, status: 404 };
    return { ok: true, status: 200 };
  });
  assert.ok(result.failure, "l'installazione deve fallire se manca un asset obbligatorio");
  assert.equal(attempts.get("firebase-config.js"), 1, "un 404 definitivo non va ritentato");
  assert.equal(result.skipWaitingCalls, 0, "una cache incompleta non deve mai attivarsi");
  assert.deepEqual(result.deleted, [result.openedCache], "va eliminata esclusivamente la cache della nuova versione");
  assert.equal(result.stored.size, 0);
});
