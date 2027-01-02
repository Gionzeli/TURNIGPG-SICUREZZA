import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("extra() aggiorna soltanto i pannelli della pagina attiva", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("function extra(){");
  const end = html.indexOf("\n setInterval(", start);
  assert.notEqual(start, -1, "extra() must exist");
  assert.notEqual(end, -1, "extra() must end before the progressive refresh timer");
  const extra = html.slice(start, end);
  const turniStart = extra.indexOf('if(CUR==="turni"){');
  const pagaStart = extra.indexOf('if(CUR==="paga"){');
  const consultantStart = extra.indexOf('if(CUR==="consulente"){');
  assert.ok(turniStart >= 0 && pagaStart > turniStart && consultantStart > pagaStart,
    "Turni, Busta paga and Consulente must have separate active-page branches");
  const turni = extra.slice(turniStart, pagaStart);
  const paga = extra.slice(pagaStart, consultantStart);
  const consultant = extra.slice(consultantStart);
  assert.match(turni, /calHTML\(\)/, "calendar should be rebuilt on Turni");
  assert.match(turni, /chartHTML\(\)/, "annual chart should be rebuilt on Turni");
  assert.doesNotMatch(turni, /payrollArchiveHTML\(\)|payrollStatementHTML\(/,
    "hidden payslip panels must not be rebuilt on Turni");
  assert.match(paga, /payrollArchiveHTML\(\)/, "payslip archive should be rebuilt on Busta paga");
  assert.match(paga, /payrollStatementHTML\(/, "payslip statement should be rebuilt on Busta paga");
  assert.match(paga, /refreshArchivedLeavePayslip\\(\\);\\s*void refreshArchivedPayslipDisplay\\(\\)/,
    "existing leave and payslip archive refreshes must remain active on Busta paga");
  assert.doesNotMatch(paga, /calHTML\(\)|chartHTML\(\)|labourConsultantPanelHTML\(/,
    "hidden Turni and consultant panels must not be rebuilt on Busta paga");
  assert.match(consultant, /payrollArchiveManagerHTML\(\)/, "archive manager should be rebuilt on Consulente");
  assert.match(consultant, /labourConsultantPanelHTML\(\)/, "consultant panel should be rebuilt on Consulente");
  assert.doesNotMatch(consultant, /payrollArchiveHTML\(\)|payrollStatementHTML\(/,
    "hidden payslip panels must not be rebuilt on Consulente");
});

test("il cambio pagina aggiorna subito i pannelli della nuova schermata", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("const showScreenWithoutHistory=show;");
  const end = html.indexOf("try{", start);
  assert.notEqual(start, -1, "navigation wrapper must exist");
  const wrapper = html.slice(start, end);
  assert.match(wrapper, /const result=showScreenWithoutHistory\(p\);\s*extra\(\);\s*return result;/,
    "navigation must refresh the newly active page after showing it");
  assert.match(html, /const _render=render;render=function\(\)\{_render\(\);extra\(\)\}/,
    "data changes must continue to refresh the currently active page");
});

test("la riconciliazione dello statino viene caricata soltanto entrando in Busta paga", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /const shiftAttendanceReconciliationReady=import\(/,
    "the reconciliation engine must not be downloaded during startup");
  assert.match(html, /function ensureShiftAttendanceReconciliation\(\)/,
    "the reconciliation engine must have a guarded on-demand loader");
  assert.match(html, /if\(CUR==="paga"\)\{\s*if\(!shiftAttendanceReconciliationModule\)void ensureShiftAttendanceReconciliation\(\);/,
    "the reconciliation engine must load when Busta paga becomes active");
  assert.match(html, /if\(CUR==="paga"\)\{try\{if\(typeof render==="function"\)render\(\)\}/,
    "the active payslip page must refresh after the engine finishes loading");
  assert.match(html, /shiftAttendanceReconciliationLoading/,
    "concurrent renders must share one in-flight import");
});
