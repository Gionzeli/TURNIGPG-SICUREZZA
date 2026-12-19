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
    assert.match(html, new RegExp(`<symbol id="${small.slice(1)}"[^>]*>[^]*?fill="${color}"`));
    assert.match(html, new RegExp(`<symbol id="${large.slice(1)}"[^>]*>[^]*?fill="${color}"`));
    assert.match(html, new RegExp(`${role}:\\{[^}]*symbol:"\\${small}"[^}]*bigSymbol:"\\${large}"`));
  }
});

test("applyRole aggiorna anche i loghi grandi di accesso e onboarding", () => {
  assert.match(html, /document\.querySelectorAll\("svg\.lgbig use"\)\.forEach\(use=>use\.setAttribute\("href",identity\.bigSymbol\)\)/);
});

test("versione visualizzata e registrazione service worker sono allineate", () => {
  assert.match(html, /const APP_VER="3\.630"/);
  assert.match(html, /sw\.js\?v=turnigpg-tg-v3\.630/);
});
