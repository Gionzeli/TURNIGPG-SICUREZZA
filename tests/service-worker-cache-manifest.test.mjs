import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function precacheAssets() {
  const match = /const ASSETS = \[(.*?)\];/s.exec(sw);
  assert.ok(match, "manifest ASSETS non trovato nel Service Worker");
  return [...match[1].matchAll(/"([^"]+)"/g)].map(item => item[1]);
}

test("il manifest PWA contiene solo asset locali esistenti", () => {
  const missing = precacheAssets()
    .filter(asset => asset !== "./")
    .map(asset => asset.split("?")[0].replace(/^\.\//, ""))
    .filter(asset => !existsSync(new URL("../" + asset, import.meta.url)));
  assert.deepEqual(missing, [], "Asset mancanti nella cache PWA");
});

test("il modulo dell'assistente fiscale è precaricato per l'uso PWA", () => {
  assert.ok(
    precacheAssets().some(asset => asset.split("?")[0].replace(/^\.\//, "") === "src/ui/tax-assistant-page.js"),
    "Modulo fiscale assente dal precache PWA"
  );
});

test("tutti gli import locali diretti dell'app sono precaricati", () => {
  const assets = new Set(precacheAssets().map(asset => asset.split("?")[0].replace(/^\.\//, "")));
  const imports = [...html.matchAll(/(?:import\(\s*|from\s*)["']\.\/([^"']+)["']/g)]
    .map(match => match[1].split("?")[0]);
  const missing = [...new Set(imports.filter(path => !assets.has(path)))];
  assert.deepEqual(missing, [], "Import locali non presenti nel precache");
});

test("i moduli caricati dal Consulente e dal lettore hanno tutte le dipendenze statiche precaricate", () => {
  const assets = new Set(precacheAssets().map(asset => asset.split("?")[0].replace(/^\.\//, "")));
  const engine = readFileSync(new URL("../src/core/payroll/labour-consultant-engine.mjs", import.meta.url), "utf8");
  const reader = readFileSync(new URL("../local-document-reader.js", import.meta.url), "utf8");
  const engineImports = [...engine.matchAll(/from\s*["']\.\/([^"']+)["']/g)]
    .map(match => "src/core/payroll/" + match[1].split("?")[0]);
  const readerImports = [...reader.matchAll(/from\s*["']\.\/([^"']+)["']/g)]
    .map(match => match[1].split("?")[0]);
  const missing = [...new Set([...engineImports, ...readerImports].filter(path => !assets.has(path)))];
  assert.deepEqual(missing, [], "Dipendenze statiche del Consulente/lettore non precaricate");
});

test("l'installazione è fail-closed e non attiva una cache incompleta", () => {
  assert.match(sw, /fetchAssetWithRetry/);
  assert.match(sw, /Promise\.allSettled/);
  assert.match(sw, /await caches\.delete\(VERSION\)/);
  assert.match(sw, /await self\.skipWaiting\(\)/);
});

test("versione app, cache e registrazione Service Worker sono allineate", () => {
  const appVersion = /const APP_VER="([^"]+)"/.exec(html)?.[1];
  const cacheVersion = /const VERSION = CACHE_PREFIX \+ "([^"]+)"/.exec(sw)?.[1];
  const registrationVersion = /register\("sw\.js\?v=turnigpg-tg-v([^"]+)"/.exec(html)?.[1];
  assert.ok(appVersion && cacheVersion && registrationVersion, "Versione PWA non rilevata");
  // La URL di registrazione del Service Worker può restare stabile: update()
  // verifica lo script sulla rete. La revisione VERSION deve invece cambiare
  // per creare una cache nuova e non riutilizzare il lettore fiscale precedente.
  assert.ok(cacheVersion.startsWith(appVersion + "-"), "La revisione tecnica della cache deve partire dalla versione app");
  assert.ok(registrationVersion.startsWith(appVersion + "-"), "La URL del Service Worker deve partire dalla versione app");
  assert.notEqual(cacheVersion, "3.762-payroll-panels-1", "La cache non deve riutilizzare la revisione precedente al controllo checksum");
  for (const moduleName of ["local-document-reader.js", "labour-consultant-engine.mjs"]) {
    assert.ok(html.includes(moduleName + "?v=" + appVersion), "Cache query non allineata per " + moduleName);
  }
});
