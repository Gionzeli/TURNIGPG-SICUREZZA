import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

test("Modifica turno chiude le finestre sorelle prima di aprire l'editor", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("function openShiftEditor(id){");
  const end = html.indexOf("\nfunction dispatchShiftEdit", start);
  assert.notEqual(start, -1, "openShiftEditor deve esistere");
  assert.notEqual(end, -1, "il dispatcher unico deve seguire l'editor");
  const editor = html.slice(start, end);
  assert.match(editor, /const shiftId=String\(id\)/);
  assert.match(editor, /editId=shiftId/);
  assert.match(editor, /querySelectorAll\("details\\.fold\\[open\\]"\)/);
  assert.match(editor, /if\(fold!==editorFold&&fold\.parentElement===tiles\)fold\.open=false/);
  assert.ok(editor.indexOf("fold.open=false") < editor.indexOf("editorFold.open=true"),
    "le finestre sorelle devono chiudersi prima dell'apertura dell'editor");
  assert.match(editor, /const pop=\$\("pop"\);if\(pop\)pop\.hidden=true/);
});

test("Il dispatcher unico inoltra il tocco Modifica all'editor", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("function dispatchShiftEdit(event,button){");
  const end = html.indexOf("\nconst handleShiftAction", start);
  assert.notEqual(start, -1, "dispatcher Modifica mancante");
  assert.notEqual(end, -1, "gestore delegato mancante");
  let opened = null, prevented = false, stopped = false;
  const sandbox = { openShiftEditor: id => { opened = id; } };
  runInNewContext(html.slice(start, end) + "\nglobalThis.dispatchShiftEdit=dispatchShiftEdit;", sandbox);
  const event = { preventDefault(){prevented=true;}, stopPropagation(){stopped=true;} };
  const handled = sandbox.dispatchShiftEdit(event, { dataset: { e: "turno-123" } });
  assert.equal(handled, true);
  assert.equal(opened, "turno-123");
  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.equal(sandbox.dispatchShiftEdit(event, { dataset: {} }), false);
});

test("Il gestore delegato copre elenco e calendario senza doppio binding", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("const handleShiftAction=e=>{");
  const end = html.indexOf('; document.addEventListener("click",handleShiftAction,true)', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const handler = html.slice(start, end);
  assert.match(handler, /#list button\[data-e\]/);
  assert.match(handler, /#popc button\[data-e\]/);
  assert.match(handler, /dispatchShiftEdit\(e,tg\)/);
  assert.doesNotMatch(handler, /if\(!tg\|\|tg\.dataset\.e\)return/);
  assert.doesNotMatch(html, /bindShiftEditButtons/);
});

test("Il salvataggio in modifica conserva l'ID e sostituisce il turno esistente", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /const previous=editId\?cloneData\(S\.shifts\.find\(x=>x\.id===editId\)\):null;if\(editId\)S\.shifts=S\.shifts\.map\(x=>x\.id===editId\?s:x\);else S\.shifts\.push\(s\)/);
});
