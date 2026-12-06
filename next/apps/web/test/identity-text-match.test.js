import test from "node:test";
import assert from "node:assert/strict";
import { checkIdentityTextPresence } from "../lib/identity-text-match.js";

test("identity text presence tolerates accents, case and line breaks", () => {
  const pages = [{ extracted_text: "ZELANO\nGIANFRANCO\nSECURPOL S.P.A." }];
  assert.equal(checkIdentityTextPresence("Zelano Gianfranco", pages), "found");
  assert.equal(checkIdentityTextPresence("Securpol S.p.A.", pages), "found");
});

test("identity text presence reports absence without inventing a mismatch", () => {
  assert.equal(
    checkIdentityTextPresence("FILOGRANO KRISTIAN", [{ extracted_text: "G4 VIGILANZA" }]),
    "not-found"
  );
});

test("identity check is not attempted for missing or too-short input", () => {
  assert.equal(checkIdentityTextPresence("", []), "not-checkable");
  assert.equal(checkIdentityTextPresence("ABC", []), "not-checkable");
});
