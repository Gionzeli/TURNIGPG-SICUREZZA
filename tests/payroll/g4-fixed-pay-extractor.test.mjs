import test from "node:test";
import assert from "node:assert/strict";
import { extractG4FixedPayHeader } from "../../src/payroll/g4-fixed-pay-extractor.js";

const page = `
RETRIBUZIONE DI FATTO          1.296,43
QUAL. QUALIFICA PORTIERE PRIVATO
P.B.T.C.                       1.281,43
SCATTI ANZ                     15,00
`;

test("extracts G4 printed header values without relabelling P.B.T.C. as contractual minimum", () => {
  const result = extractG4FixedPayHeader([{ pageNumber: 1, text: page }]);
  assert.equal(result.status, "extracted");
  assert.deepEqual(result.printedValues, {
    retribuzioneDiFatto: 1296.43,
    pbtc: 1281.43,
    scattiAnzianita: 15
  });
  assert.equal(result.pageNumber, 1);
});

test("requires every explicit G4 header label and amount", () => {
  const result = extractG4FixedPayHeader([{
    pageNumber: 1,
    text: page.replace("SCATTI ANZ                     15,00", "SCATTI ANZ")
  }]);
  assert.equal(result.status, "manual-review");
  assert.equal(result.printedValues, null);
});

test("does not accept duplicate candidate G4 pages", () => {
  const result = extractG4FixedPayHeader([
    { pageNumber: 1, text: page },
    { pageNumber: 2, text: page }
  ]);
  assert.equal(result.status, "manual-review");
  assert.equal(result.printedValues, null);
});

test("does not identify other payroll layouts as G4", () => {
  const result = extractG4FixedPayHeader([{
    pageNumber: 1,
    text: "Paga base 1.468,88 Scatti 84,52"
  }]);
  assert.equal(result.status, "not-found");
});
