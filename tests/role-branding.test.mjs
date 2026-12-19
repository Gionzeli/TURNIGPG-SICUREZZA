import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("ogni mansione ha un logo piccolo e grande dedicato", () => {
  for (const [role, color, small, large] of [
    ["gpg", "#155EEF", "#lgm", "#lg"],
    ["sicurezza", "#087A50", "#lgm-security", "#lg-security"],
    ["portierato", "#087FA5", "#lgm-portierato", "#lg-portierato"],
  ]) {
    assert.ok(html.includes(`<symbol id="${small.slice(1)}"`), `logo piccolo mancante: ${role}`);
    assert.ok(html.includes(`<symbol id="${large.slice(1)}"`), `logo grande mancante: ${role}`);
    assert.ok(html.includes(`fill="${color}"`), `colore non presente: ${role}`);
    assert.ok(html.includes(`symbol:"${small}",bigSymbol:"${large}"`), `associazione logo errata: ${role}`);
  }
});

test("applyRole aggiorna anche i loghi grandi di accesso e onboarding", () => {
  assert.ok(html.includes('document.querySelectorAll("svg.lgbig use").forEach(use=>use.setAttribute("href",identity.bigSymbol))'));
});

test("versione visualizzata e registrazione service worker sono allineate", () => {
  assert.ok(html.includes('const APP_VER="3.630"'));
  assert.ok(html.includes('sw.js?v=turnigpg-tg-v3.630'));
});
