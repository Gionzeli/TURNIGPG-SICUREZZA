import assert from "node:assert/strict";

const values = new Map();
globalThis.localStorage = {
  getItem(key) { return values.has(key) ? values.get(key) : null; },
  setItem(key, value) { values.set(key, String(value)); },
  removeItem(key) { values.delete(key); }
};
const profiles = await import("../src/core/tax/tax-profile-storage.mjs");
assert.deepEqual(profiles.listTaxProfiles().map(({ id, name }) => ({ id, name })), [
  { id: "personal-default", name: "Profilo personale" }
]);
assert.equal(profiles.getActiveTaxProfileId(), "personal-default");

const collaborator = profiles.createTaxProfile("Collaboratore 1");
assert.equal(collaborator.name, "Collaboratore 1");
assert.equal(profiles.getActiveTaxProfileId(), collaborator.id);
assert.deepEqual(profiles.listTaxProfiles().map(item => item.name), ["Profilo personale", "Collaboratore 1"]);
assert.throws(() => profiles.createTaxProfile(" Collaboratore 1 "), /già un profilo/);
assert.throws(() => profiles.createTaxProfile(" "), /almeno due caratteri/);

profiles.setActiveTaxProfile("personal-default");
assert.equal(profiles.getActiveTaxProfileId(), "personal-default");
profiles.setActiveTaxProfile(collaborator.id);
assert.equal(profiles.getActiveTaxProfileId(), collaborator.id);
assert.throws(() => profiles.setActiveTaxProfile("missing"), /non trovato/);

console.log("PASS — tax profiles remain separate, selectable and uniquely named on the local device");
