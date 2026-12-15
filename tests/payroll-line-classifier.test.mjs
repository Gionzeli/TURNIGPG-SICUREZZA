import test from "node:test";
import assert from "node:assert/strict";
import { analyzePayrollLines, classifyPayrollLine } from "../src/core/payroll/payroll-line-classifier.mjs";

test("classifies common GPG variable and rest labels without calculating entitlement", () => {
  assert.equal(classifyPayrollLine({label:"Straordinario feriale 30%"}).category, "overtime");
  assert.equal(classifyPayrollLine({label:"Lavoro notturno"}).category, "night_work");
  assert.equal(classifyPayrollLine({label:"Riposo non goduto"}).category, "worked_weekly_rest");
  assert.equal(classifyPayrollLine({label:"RIPOSI NON GODUTI 40%"}).category, "worked_weekly_rest");
  assert.equal(classifyPayrollLine({label:"IND.LAV.DOMENICA"}).category, "sunday_work");
  assert.equal(classifyPayrollLine({label:"Riposo compensativo lavorato"}).category, "worked_compensatory_rest");
  assert.equal(classifyPayrollLine({label:"Ferie godute"}).category, "leave");
});

test("keeps unknown labels visible and reports them as unclassified", () => {
  const result = analyzePayrollLines([
    {id:"a",label:"Voce aziendale speciale",competence:12.5},
    {id:"b",label:"Addizionale regionale",withholding:7.2}
  ]);
  assert.equal(result.unclassifiedCount, 1);
  assert.equal(result.lines[0].category, "unclassified");
  assert.equal(result.lines[1].category, "regional_tax");
  assert.equal(result.lines[0].competence, 12.5);
});

test("does not classify a missing label", () => {
  assert.equal(classifyPayrollLine({}).category, "unclassified");
});
