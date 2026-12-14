import test from "node:test";
import assert from "node:assert/strict";
import { pdfTextItemsToLines } from "../../src/payroll/pdf-page-text.js";

const item = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] });

test("ricostruisce le righe PDF preservando l'ordine visivo", () => {
  const result = pdfTextItemsToLines([
    item("€ 1468,88", 180, 700),
    item("Paga base", 20, 700),
    item("Scatti", 20, 680),
    item("€ 42,00", 180, 680)
  ]);
  assert.equal(result, "Paga base € 1468,88\nScatti € 42,00");
});

test("mantiene sulla stessa riga frammenti con baseline leggermente diverse", () => {
  const result = pdfTextItemsToLines([
    item("FERIE", 10, 500),
    item("Residuo", 80, 500.8),
    item("AP", 130, 499.5),
    item("12,50", 200, 500)
  ]);
  assert.equal(result, "FERIE Residuo AP 12,50");
});

test("usa il testo semplice quando PDF.js non fornisce coordinate", () => {
  assert.equal(pdfTextItemsToLines([{ str: "Paga" }, { str: "base" }]), "Paga base");
});

test("rifiuta input e tolleranze non validi", () => {
  assert.throws(() => pdfTextItemsToLines(null), /Elementi PDF non validi/);
  assert.throws(() => pdfTextItemsToLines([], 0), /Tolleranza righe non valida/);
});
