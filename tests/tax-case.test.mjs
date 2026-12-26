import assert from "node:assert/strict";
import { createTaxCase, normalizeTaxCase, validateTaxYear } from "../src/core/tax/tax-case.mjs";

assert.equal(validateTaxYear(2026), 2026);
assert.throws(() => validateTaxYear("20x6"), /anno/);
assert.throws(() => validateTaxYear(1800), /anno/);
const created = createTaxCase(2026, () => "case-2026", "2026-12-25T10:00:00.000Z");
assert.deepEqual(created, {
  id: "case-2026", taxYear: 2026, declarationYear: 2027, workflowVersion: 1,
  createdAt: "2026-12-25T10:00:00.000Z", updatedAt: "2026-12-25T10:00:00.000Z",
  status: "in_progress", annualRulesStatus: "unavailable",
  annualRulesNote: "Le regole e i modelli ufficiali per questa annualità non sono ancora stati verificati."
});
assert.equal(normalizeTaxCase({...created, annualRulesStatus:"verified"}).annualRulesStatus, "unavailable");
assert.equal(normalizeTaxCase(created).profileId, "personal-default");
assert.equal(normalizeTaxCase({...created, profileId:"collaborator-1"}).profileId, "collaborator-1");
assert.equal(normalizeTaxCase({...created, taxYear:9999}), null);
assert.equal(normalizeTaxCase({...created, id:""}), null);
assert.equal(normalizeTaxCase({...created, status:"evil"}).status, "in_progress");
console.log("PASS — tax case model: annuality, declaration year, validation and rule lock");
