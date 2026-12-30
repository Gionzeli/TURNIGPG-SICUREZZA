import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("Busta paga distingue IRPEF, addizionali e agevolazioni fiscali", () => {
  assert.match(source, /Imposte, addizionali e agevolazioni fiscali registrate/);
  assert.match(source, /Addizionale regionale/);
  assert.match(source, /Addizionale comunale/);
  assert.match(source, /Addizionale provinciale/);
  assert.match(source, /Sgravi e defiscalizzazioni/);
  assert.match(source, /non sono sommate alle trattenute/);
});

test("le agevolazioni fiscali sono separate dalle imposte e dalle altre voci", () => {
  assert.match(source, /tax\.kind==="agevolazione_fiscale"/);
  assert.match(source, /tax\.kind!=="agevolazione_fiscale"/);
  assert.match(source, /localTaxReliefs\.map\(localTaxLineHtml\)/);
  assert.match(source, /localTaxDuties\.map\(localTaxLineHtml\)/);
});


test("il riepilogo trattenute mostra le singole righe originali per IRPEF e addizionali", () => {
  assert.match(source, /taxSummary\[key\]\\?\.lines\\?\.map/);
  assert.match(source, /esc\(line\.label\|\|label\)/);
  assert.match(source, /fmt\(line\.amount\)\+" €"/);
  assert.match(source, /\["irpef","regional","municipal","provincial"\]\.includes\(key\)/);
});
