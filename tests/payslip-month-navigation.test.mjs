import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Busta paga navigates every archived month and keeps cedolini type-specific", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("async function refreshArchivedPayslipDisplay");
  const end = html.indexOf("document.addEventListener(\"click\",async e=>", start);
  assert.notEqual(start, -1, "refreshArchivedPayslipDisplay must exist");
  assert.notEqual(end, -1, "month navigation click handler must follow the loader");
  const loader = html.slice(start, end);
  assert.match(loader, /const docs=await archive\.list\(\);/, "month list must include every archived document type");
  assert.match(loader, /docs\.map\(doc=>String\(doc\.month\|\|\"\"\)\)/, "archived document months must be included");
  assert.match(loader, /shiftMonths=\(S\.shifts\|\|\[\]\)\.map\(shift=>String\(shift\.date\|\|\"\"\)\.slice\(0,7\)\)/, "months represented by registered shifts must be included");
  assert.match(loader, /String\(S\.month\|\|\"\"\)/, "current month must remain selectable even without a payslip PDF");
  assert.match(loader, /doc\.type===\"cedolino\"&&String\(doc\.month\|\|\"\"\)===selected/, "only a real payslip may populate the payslip section");
  assert.ok(loader.includes('if(!/^\\d{4}-(0[1-9]|1[0-2])$/.test(String(selected||"")))selected='), "selected month must not be discarded just because the archive month index is incomplete");
  assert.match(html, /const date=new Date\(year,month-1\+Number\(direction\),1\)/, "navigation must step through calendar months without relying on archive indexes");
  assert.match(html, /previous.disabled=month<=\"2000-01\"/, "previous month remains available when the archive month list is incomplete");
  assert.match(html, /if\(p==="paga"\)\{void refreshArchivedLeavePayslip\(true\);void refreshArchivedPayslipDisplay\(true\)\}/, "entering Busta paga must refresh the archive and retry failed leave lookups");
  assert.match(html, /if\(payslipArchiveLoading\)\{payslipArchivePendingMonth=target;return;\}/, "month taps during the initial archive load must be queued");
  assert.match(html, /document\.addEventListener\("click",event=>\{[\s\S]*?#payrollStatement \[data-payslip-month-step\][\s\S]*?requestArchivedPayslipMonth\(direction\);\s*\}\);/, "month navigation must use a persistent delegated click handler");
  assert.match(html, /pending>="2000-01"&&pending<=\(\[String\(S\.month\|\|""\),today\(\)\.slice\(0,7\)\]\.filter\(Boolean\)\.sort\(\)\.at\(-1\)\|\|pending\)/, "queued month selection must allow the real current month");
  const leaveStart = html.indexOf("async function refreshArchivedLeavePayslip");
  const leaveEnd = html.indexOf("let payrollRequestsModule", leaveStart);
  const leaveLoader = html.slice(leaveStart, leaveEnd);
  assert.ok(leaveLoader.includes("const original=await archive.get(doc.id);"), "leave balance must be checked against the archived original PDF");
  assert.ok(!leaveLoader.includes('if(leave.ferie?.unit!=="giorni")'), "an incorrectly labelled historical extraction must not bypass PDF rereading");
});

test("un errore nella lettura dell'archivio cedolini consente un nuovo tentativo", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("async function refreshArchivedPayslipDisplay");
  const end = html.indexOf("function requestArchivedPayslipMonth", start);
  const loader = html.slice(start, end);
  const catchStart = loader.indexOf("}catch(error){");
  const finallyStart = loader.indexOf("}finally{", catchStart);
  assert.notEqual(catchStart, -1, "the archive loader must handle read failures");
  assert.notEqual(finallyStart, -1, "the archive loader must always release its loading lock");
  const failurePath = loader.slice(catchStart, finallyStart);
  assert.match(failurePath, /payslipArchiveLoaded=false/, "a failed read must not be cached as a successful archive load");
  assert.match(loader, /if\(payslipArchiveLoaded&&!force\)return;/, "successful reads must still be cached until a forced refresh");
});

test("un errore nel recupero ferie riabilita il tentativo per la stessa competenza", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("async function refreshArchivedLeavePayslip");
  const end = html.indexOf("let payrollRequestsModule", start);
  const loader = html.slice(start, end);
  const catchStart = loader.lastIndexOf("}catch(error){");
  const renderAfterCatch = loader.indexOf('if(CUR==="paga")render();', catchStart);
  assert.notEqual(catchStart, -1, "the leave loader must handle archive failures");
  assert.notEqual(renderAfterCatch, -1, "the leave loader must finish its UI refresh");
  const failurePath = loader.slice(catchStart, renderAfterCatch);
  assert.match(failurePath, /if\(archivedLeaveLookupKey===selectedMonth\)archivedLeaveLookupKey=""/, "a failed lookup must clear only its own month marker");
  assert.match(failurePath, /archivedLeaveLookupFailedMonth=selectedMonth/, "a failed month must be remembered to prevent an immediate retry loop");
  assert.match(loader, /async function refreshArchivedLeavePayslip\(force=false\)/, "the loader must support an explicit retry on a new Busta paga entry");
  assert.match(loader, /!force&&archivedLeaveLookupFailedMonth===selectedMonth/, "ordinary renders must not retry a month that just failed");
  assert.match(loader, /archivedLeaveLookupKey===selectedMonth\|\|/, "successful or in-flight lookups must remain deduplicated");
});

test("il recupero ferie riprova al nuovo ingresso in Busta paga senza creare cicli di richieste", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /if\(p==="paga"\)\{void refreshArchivedLeavePayslip\(true\);/, "opening Busta paga must explicitly allow a retry");
  assert.match(html, /if\(CUR==="paga"\)\{void refreshArchivedLeavePayslip\(\);/, "ordinary renders must use the guarded non-forced path");
});
