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
  assert.equal(appVersion, "3.857");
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

test("le frecce cedolino restano attive anche quando i pulsanti vengono ricreati", () => {
  const listenerStart = html.indexOf('document.addEventListener("click",event=>{');
  const listenerEnd = html.indexOf("\n});", listenerStart);
  assert.ok(listenerStart >= 0 && listenerEnd > listenerStart, "listener delegato delle frecce non trovato");
  const listener = html.slice(listenerStart, listenerEnd + 4);
  const calls = [];
  let activeButton = { dataset: { payslipMonthStep: "-1" } };
  let registered;
  const context = {
    document: { addEventListener(type, callback) { assert.equal(type, "click"); registered = callback; } },
    requestArchivedPayslipMonth(direction) { calls.push(direction); }
  };
  vm.runInNewContext(listener, context);
  const fire = () => registered({
    target: { closest(selector) { assert.equal(selector, '#payrollStatement [data-payslip-month-step]'); return activeButton; } },
    preventDefault() {},
    stopPropagation() {}
  });
  fire();
  activeButton = { dataset: { payslipMonthStep: "1" } };
  fire();
  assert.deepEqual(calls, [-1, 1]);
  const renderStart = html.indexOf("function renderArchivedPayslipDisplay()");
  const renderEnd = html.indexOf("async function refreshArchivedPayslipDisplay", renderStart);
  assert.doesNotMatch(html.slice(renderStart, renderEnd), /\.onclick=/, "i pulsanti ricreati non devono avere gestori diretti");
});
test("la navigazione cambia mese, rispetta i limiti e accoda il tocco durante il caricamento", () => {
  const start = html.indexOf("function requestArchivedPayslipMonth(direction)");
  const end = html.indexOf("\n}", start);
  assert.ok(start >= 0 && end > start, "funzione di navigazione mese non trovata");
  const source = html.slice(start, end + 2);
  const context = {
    S: { month: "2026-12" },
    today: () => "2027-01-02",
    payslipArchiveSelectedMonth: "2026-12",
    payslipArchiveLoading: false,
    payslipArchivePendingMonth: "",
    refreshCalls: []
  };
  context.refreshArchivedPayslipDisplay = force => context.refreshCalls.push(force);
  vm.runInNewContext(source, context);
  vm.runInNewContext("requestArchivedPayslipMonth(-1)", context);
  assert.equal(context.payslipArchiveSelectedMonth, "2026-11");
  assert.deepEqual(context.refreshCalls, [true]);
  vm.runInNewContext("requestArchivedPayslipMonth(1)", context);
  assert.equal(context.payslipArchiveSelectedMonth, "2026-12");
  assert.deepEqual(context.refreshCalls, [true, true]);
  vm.runInNewContext("requestArchivedPayslipMonth(1)", context);
  assert.equal(context.payslipArchiveSelectedMonth, "2027-01", "deve consentire il mese corrente anche se S.month è dicembre");
  assert.deepEqual(context.refreshCalls, [true, true, true]);
  vm.runInNewContext("requestArchivedPayslipMonth(1)", context);
  assert.equal(context.payslipArchiveSelectedMonth, "2027-01", "non deve superare il mese corrente reale");
  context.payslipArchiveSelectedMonth = "2026-12";
  context.payslipArchiveLoading = true;
  vm.runInNewContext("requestArchivedPayslipMonth(1)", context);
  assert.equal(context.payslipArchiveSelectedMonth, "2027-01");
  assert.equal(context.payslipArchivePendingMonth, "2027-01");
  assert.deepEqual(context.refreshCalls, [true, true, true], "durante il caricamento la richiesta va accodata, non persa");
});

test("il motore del Consulente viene caricato solo quando si avvia il controllo", () => {
  assert.ok(
    !html.includes('const labourConsultantReady=import("./src/core/payroll/labour-consultant-engine.mjs'),
    "il motore del Consulente non deve essere scaricato all'apertura dell'app"
  );
  assert.ok(
    html.includes('if(!labourConsultantEngine)labourConsultantEngine=await import("./src/core/payroll/labour-consultant-engine.mjs?v=3.857")'),
    "il motore deve essere caricato al primo avvio del controllo paghe"
  );
});
