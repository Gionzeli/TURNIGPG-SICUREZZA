import assert from "node:assert/strict";
import {
  INCOME_CATEGORIES, createIncomeMap, normalizeIncomeMap,
  setCategoryRelevance, addIncomeSource, removeIncomeSource
} from "../src/core/tax/income-map.mjs";

let map = createIncomeMap();
assert.equal(INCOME_CATEGORIES.length, 8);
assert.ok(INCOME_CATEGORIES.every(({id}) => map.categories[id].relevance === "unreviewed"));
assert.equal(Object.values(map.categories).reduce((n, c) => n + c.sources.length, 0), 0);

map = setCategoryRelevance(map, "pension", "later");
assert.equal(map.categories.pension.relevance, "later");
map = setCategoryRelevance(map, "property", "no");
assert.equal(map.categories.property.relevance, "no");

let nextId = 0;
const id = () => "id-" + (++nextId);
map = addIncomeSource(map, "employment", {label:"Datore A", payerOrInstitution:"Azienda A"}, id);
map = addIncomeSource(map, "employment", {label:"Datore B", payerOrInstitution:"Azienda B"}, id);
map = addIncomeSource(map, "pension", {label:"Prestazione 1"}, id);
assert.equal(map.categories.employment.sources.length, 2);
assert.equal(map.categories.pension.sources.length, 1);
assert.equal(map.categories.employment.relevance, "yes");
assert.equal(map.categories.employment.sources[1].payerOrInstitution, "Azienda B");
assert.throws(() => addIncomeSource(map, "employment", {label:" "}, id), /nome/);
assert.throws(() => addIncomeSource(map, "unknown", {label:"X"}, id), /Categoria/);
assert.throws(() => setCategoryRelevance(map, "employment", "maybe"), /Stato/);
assert.throws(() => setCategoryRelevance(map, "employment", "no"), /Rimuovi prima/);
assert.throws(() => addIncomeSource(map, "employment", {label:"Duplicato"}, () => "id-1"), /già presente/);

const normalized = normalizeIncomeMap({
  categories: {
    employment: { relevance:"yes", sources:[{id:"x",label:"Fonte",payerOrInstitution:"P".repeat(200),status:"user_verified"}] },
    pension: { relevance:"invalid", sources:[{id:"bad",label:""}] },
    injected: { relevance:"yes", sources:[{id:"evil",label:"Injected"}] }
  }
});
assert.equal(normalized.categories.employment.sources[0].payerOrInstitution.length, 120);
assert.equal(normalized.categories.employment.sources[0].status, "declared");
assert.equal(normalized.categories.pension.relevance, "unreviewed");
assert.equal(normalized.categories.pension.sources.length, 0);
assert.equal(normalized.categories.injected, undefined);

map = removeIncomeSource(map, "employment", "id-1");
assert.equal(map.categories.employment.sources.length, 1);
map = removeIncomeSource(map, "employment", "id-2");
assert.equal(map.categories.employment.sources.length, 0);
assert.equal(map.categories.employment.relevance, "unreviewed");
console.log("PASS — tax income map: multi-source, progressive relevance, validation and normalization");
