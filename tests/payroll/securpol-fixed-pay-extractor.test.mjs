import test from "node:test";
import assert from "node:assert/strict";
import { extractSecurpolFixedPayFromPages } from "../../src/payroll/securpol-fixed-pay-extractor.js";

const samplePage = `
PERIODO DI RETRIBUZIONE Settembre 2026
ELEMENTI DELLA RETRIBUZIONE
Paga base           Scatti
RETRIBUZIONE
I I                         1.468,88000                 84,52000
PROSSIMO SCATTO                                      TOTALE
7-2027                                              1.553,40000
VOCI VARIABILI DEL MESE
`;

test("extracts only the two explicit fixed-pay columns from the Securpol header", () => {
  const result = extractSecurpolFixedPayFromPages([{ pageNumber: 2, text: samplePage }]);
  assert.equal(result.status, "extracted");
  assert.equal(result.pageNumber, 2);
  assert.deepEqual(result.readerValues, { paga_base: 1468.88, scatti: 84.52 });
  assert.equal(result.source, "securpol-zucchetti-fixed-pay-header-v1");
});

test("refuses a header with an ambiguous third amount", () => {
  const result = extractSecurpolFixedPayFromPages([{
    pageNumber: 2,
    text: samplePage.replace("1.468,88000                 84,52000", "1.468,88000 84,52000 20,00000")
  }]);
  assert.equal(result.status, "manual-review");
  assert.equal(result.readerValues, null);
});

test("does not mistake the total row for fixed-pay columns when labels are missing", () => {
  const result = extractSecurpolFixedPayFromPages([{
    pageNumber: 2,
    text: "RETRIBUZIONE 1.468,88000 84,52000 PROSSIMO SCATTO 1.553,40000"
  }]);
  assert.equal(result.status, "not-found");
  assert.equal(result.readerValues, null);
});

test("accepts identical fixed-pay headers repeated on continuation pages", () => {
  const result = extractSecurpolFixedPayFromPages([
    { pageNumber: 2, text: samplePage },
    { pageNumber: 3, text: samplePage }
  ]);
  assert.equal(result.status, "extracted");
  assert.deepEqual(result.readerValues, { paga_base: 1468.88, scatti: 84.52 });
  assert.deepEqual(result.pageNumbers, [2, 3]);
  assert.equal(result.repeatedIdenticalHeader, true);
});

test("blocks repeated fixed-pay headers when their values disagree", () => {
  const conflicting = samplePage.replace("1.468,88000                 84,52000", "1.500,00000                 84,52000");
  const result = extractSecurpolFixedPayFromPages([
    { pageNumber: 2, text: samplePage },
    { pageNumber: 3, text: conflicting }
  ]);
  assert.equal(result.status, "manual-review");
  assert.equal(result.readerValues, null);
});
