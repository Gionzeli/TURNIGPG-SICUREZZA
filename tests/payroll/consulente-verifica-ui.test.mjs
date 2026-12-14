import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../../consulente-verifica.html", import.meta.url), "utf8");

test("la schermata consulente periodo carica il motore HV17 e contiene una UI di revisione", () => {
  const match = html.match(/<script type="module">([\\s\\S]*?)<\\/script>/i);
  assert.ok(match, "script module presente");
  const script = match[1].replace(/^import\\s+\\{[^}]+\\}\\s+from\\s+["'][^"']+["'];?\\s*/, "");
  assert.match(script, /reviewHv17PayrollPeriod/);
  assert.match(script, /function render\\(r\\)/);
  assert.match(html, /id="payloadFile"/);
  assert.match(html, /id="nightStart"/);
  assert.match(html, /id="restDates"/);
  assert.match(html, /id="riskDates"/);
  assert.doesNotMatch(html, /id="nightStart"[^>]*value=/);
  assert.doesNotMatch(html, /id="nightEnd"[^>]*value=/);
  assert.match(html, /shiftResult/);
  assert.match(html, /payrollResult/);
});

test("lo script della schermata è sintatticamente valido", () => {
  const match = html.match(/<script type="module">([\\s\\S]*?)<\\/script>/i);
  assert.ok(match, "script module presente");
  const script = match[1].replace(/^import\\s+\\{[^}]+\\}\\s+from\\s+["'][^"']+["'];?\\s*/, "");
  assert.doesNotThrow(() => new vm.Script(script), "script inline valido");
});
