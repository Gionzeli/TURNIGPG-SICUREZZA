import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Modifica turno chiude le finestre sorelle prima di aprire l'editor", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("function openShiftEditor(id){");
  const end = html.indexOf("\nfunction bindShiftEditButtons", start);
  assert.notEqual(start, -1, "openShiftEditor deve esistere");
  assert.notEqual(end, -1, "bindShiftEditButtons deve seguire l'editor");
  const editor = html.slice(start, end);
  assert.match(editor, /const shiftId=String\(id\)/);
  assert.match(editor, /editId=shiftId/);
  assert.match(editor, /querySelectorAll\("details\.fold\[open\]"\)/);
  assert.match(editor, /if\(fold!==editorFold&&fold\.parentElement===tiles\)fold\.open=false/);
  assert.ok(editor.indexOf("fold.open=false") < editor.indexOf("editorFold.open=true"),
    "le finestre sorelle devono chiudersi prima dell'apertura dell'editor");
  assert.match(editor, /const pop=\$\("pop"\);if\(pop\)pop\.hidden=true/);
});

test("Il salvataggio in modifica conserva l'ID e sostituisce il turno esistente", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /const previous=editId\?cloneData\(S\.shifts\.find\(x=>x\.id===editId\)\):null;if\(editId\)S\.shifts=S\.shifts\.map\(x=>x\.id===editId\?s:x\);else S\.shifts\.push\(s\)/);
});
