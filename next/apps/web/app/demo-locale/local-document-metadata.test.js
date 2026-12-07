import test from "node:test";
import assert from "node:assert/strict";
import { extractLocalDocumentMetadata } from "./local-document-metadata.js";

test("extracts G4 employee and monthly period from an order of service", () => {
  const result = extractLocalDocumentMetadata([
    { text: "PROGRAMMA ORDINE DI SERVIZIO DAL 16/11/2026 AL 22/11/2026\\nDipendente: V0942 - BUCCI NICOLA BARI" }
  ], "shift_roster");
  assert.equal(result.employeeKey, "BUCCI NICOLA");
  assert.equal(result.periodKey, "2026-11");
});

test("extracts Securpol payroll employee and reference month", () => {
  const result = extractLocalDocumentMetadata([
    { text: "PERIODO DI RIFERIMENTO Settembre 2026\\n0001907 ZELANO GIANFRANCO ZLNGFR73D24D643B" }
  ], "payslip");
  assert.equal(result.employeeKey, "ZELANO GIANFRANCO");
  assert.equal(result.periodKey, "2026-09");
});

test("does not invent missing employee or month metadata", () => {
  const result = extractLocalDocumentMetadata([{ text: "Documento senza dati identificativi" }], "payslip");
  assert.equal(result.employeeKey, null);
  assert.equal(result.periodKey, null);
});
