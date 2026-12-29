import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const html = read("index.html");
const sw = read("sw.js");
const installers = ["install-gpg.html", "install-sicurezza.html", "install-portierato.html"].map(read);

test("app, cache PWA e tutte le pagine di installazione usano la stessa revisione", () => {
  const appVersion = /const APP_VER="([^"]+)"/.exec(html)?.[1];
  const cacheVersion = /const VERSION = CACHE_PREFIX \+ "([^"]+)"/.exec(sw)?.[1];
  const registration = /register\("sw\.js\?v=turnigpg-tg-v([^"]+)"/.exec(html)?.[1];
  assert.equal(appVersion, "3.855");
  assert.ok(cacheVersion?.startsWith(appVersion + "-"), "cache PWA non allineata");
  assert.equal(registration, cacheVersion, "URL di registrazione e cache PWA devono avere la stessa revisione");
  for (const [index, installer] of installers.entries()) {
    const version = /register\("\.\/sw\.js\?v=turnigpg-tg-v([^"]+)"/.exec(installer)?.[1];
    assert.equal(version, cacheVersion, ["GPG", "Sicurezza", "Portierato"][index] + ": service worker non allineato");
  }
  for (const asset of ["install-gpg.html", "install-sicurezza.html", "install-portierato.html"]) {
    assert.ok(sw.includes(asset + "?v=" + appVersion), "asset installazione non versionato nella cache: " + asset);
  }
});

test("le frecce reali aggiornano la competenza tramite i gestori diretti", () => {
  const renderStart = html.indexOf("function renderArchivedPayslipDisplay()");
  const bindingStart = html.indexOf("const previous=stage.querySelector", renderStart);
  const bindingEnd = html.indexOf("\n}", bindingStart);
  assert.ok(renderStart >= 0 && bindingStart > renderStart && bindingEnd > bindingStart, "binding delle frecce non trovato");
  const binding = html.slice(bindingStart, bindingEnd);
  const calls = [];
  const previous = {}, next = {};
  const context = {
    stage: { querySelector(selector) { return selector.includes('"-1"') ? previous : next; } },
    month: "2026-11",
    S: { month: "2026-12" },
    requestArchivedPayslipMonth(direction) { calls.push(direction); }
  };
  vm.runInNewContext(binding, context);
  const event = { prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
  previous.onclick(event);
  next.onclick(event);
  assert.deepEqual(calls, [-1, 1]);
  assert.equal(previous.disabled, false);
  assert.equal(next.disabled, false);
  assert.equal(event.prevented, true);
  assert.equal(event.stopped, true);
});

test("la navigazione cambia mese, rispetta i limiti e accoda il tocco durante il caricamento", () => {
  const start = html.indexOf("function requestArchivedPayslipMonth(direction)");
  const end = html.indexOf("\n}", start);
  assert.ok(start >= 0 && end > start, "funzione di navigazione mese non trovata");
  const source = html.slice(start, end + 2);
  const context = {
    S: { month: "2026-12" },
    payslipArchiveSelectedMonth: "2026-12",
    payslipArchiveLoading: false,
    payslipArchivePendingMonth: "",
    refreshCalls: []
  };
  context.refreshArchivedPayslipDisplay = force => context.refreshCalls.push(force);
  /*
  */
  vm.runInNewContext(source, context);
  vm.runInNewContext("requestArchivedPayslipMonth(-1)", context);
  assert.equal(context.payslipArchiveSelectedMonth, "2026-11");
  assert.deepEqual(context.refreshCalls, [true]);
  vm.runInNewContext("requestArchivedPayslipMonth(1)", context);
  assert.equal(context.payslipArchiveSelectedMonth, "2026-12");
  assert.deepEqual(context.refreshCalls, [true, true]);
  vm.runInNewContext("requestArchivedPayslipMonth(1)", context);
  assert.equal(context.payslipArchiveSelectedMonth, "2026-12", "non deve superare il mese corrente");
  context.payslipArchiveLoading = true;
  vm.runInNewContext("requestArchivedPayslipMonth(-1)", context);
  assert.equal(context.payslipArchiveSelectedMonth, "2026-11");
  assert.equal(context.payslipArchivePendingMonth, "2026-11");
  assert.deepEqual(context.refreshCalls, [true, true], "durante il caricamento la richiesta va accodata, non persa");
});
