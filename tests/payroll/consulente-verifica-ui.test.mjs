import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../../consulente-verifica.html", import.meta.url), "utf8");

test("la schermata consulente periodo carica il motore HV17 e i due lettori PDF locali", () => {
  const match = html.match(/<script type="module">([\s\S]*?)<\/script>/i);
  assert.ok(match, "script module presente");
  const script = match[1].replace(/^import\s+[^;]+;?\s*/gm, "");
  assert.match(script, /reviewHv17PayrollPeriod/);
  assert.match(script, /readLocalDocument/);
  assert.match(script, /pdfTextItemsToLines/);
  assert.match(script, /extractPayrollPageTexts/);
  assert.match(script, /getTextContent/);
  assert.match(html, /pdf-page-text.js/);
  assert.match(script, /function render\(r\)/);
  assert.match(html, /id="shiftPdf"/);
  assert.match(html, /id="payrollPdf"/);
  assert.match(html, /id="payloadFile"/);
  assert.match(html, /id="nightStart"/);
  assert.match(html, /id="restDates"/);
  assert.match(html, /id="riskDates"/);
  assert.doesNotMatch(html, /id="nightStart"[^>]*value=/);
  assert.doesNotMatch(html, /id="nightEnd"[^>]*value=/);
  assert.match(html, /Leggi entrambi i PDF in locale/);
  assert.match(html, /shiftResult/);
  assert.match(html, /payrollResult/);
  assert.match(html, /payrollPageTexts/);
  assert.match(html, /i due PDF vengono elaborati localmente/);
});

test("lo script della schermata è sintatticamente valido", () => {
  const match = html.match(/<script type="module">([\s\S]*?)<\/script>/i);
  assert.ok(match, "script module presente");
  const script = match[1].replace(/^import\s+[^;]+;?\s*/gm, "");
  assert.doesNotThrow(() => new vm.Script(script), "script inline valido");
});
