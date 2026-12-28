import test from "node:test";
import assert from "node:assert/strict";
import { CONSULTANT_TRAINING, buildConsultantTrainingStatus } from "../src/core/payroll/consultant-training-manual.mjs";

test("the consultant manual contains every mandatory operational domain", () => {
  const expected = [
    "employment_profile", "payslip_full_read", "shift_calendar",
    "attendance_reconciliation", "hours_and_premiums", "allowances_benefits",
    "leave_rest", "payroll_arithmetic_tax", "thirteenth", "month_comparison",
    "progressive_earnings", "anomalies_and_employer_request", "audit_trail"
  ];
  const actual = CONSULTANT_TRAINING.detailedProcedure.map(step => step.id);
  for (const id of expected) assert.ok(actual.includes(id), `missing procedure: ${id}`);
  for (const step of CONSULTANT_TRAINING.detailedProcedure) {
    assert.ok(step.title, `missing title: ${step.id}`);
    assert.ok(Array.isArray(step.tasks) && step.tasks.length >= 2, `missing actionable tasks: ${step.id}`);
  }
});

test("the consultant is instructed to consult worker and HV17 archives before external research", () => {
  const hierarchy = CONSULTANT_TRAINING.sourceHierarchy.join(" ");
  assert.match(hierarchy, /Archivio locale/);
  assert.match(hierarchy, /Archivio contrattuale HV17/);
  assert.match(hierarchy, /Fonti ufficiali esterne/);
  assert.match(CONSULTANT_TRAINING.workflow.find(step => step.id === "lookup_archive").instruction, /knowledgeBase/);
});

test("missing November documents cannot produce a false verified result", () => {
  const status = buildConsultantTrainingStatus({
    ccnl: "HV17",
    section: "gpg",
    level: "4",
    competenceDate: "2026-11-01",
    applicableRules: [{ id: "HV17-ART74-PAUSA" }]
  });
  assert.equal(status.status, "incomplete");
  assert.ok(status.incompleteCount > 0);
  assert.ok(status.nextActions.some(item => /Turni e statino/.test(item)));
  assert.equal(status.rules.noMissingDataAsZero, true);
  assert.equal(status.rules.noDuplicateQuantities, true);
});


test("the consultant is a deterministic archive-driven engine, not an AI agent", () => {
  assert.match(CONSULTANT_TRAINING.nonNegotiable.join(" "), /non è un agente AI/);
  assert.match(CONSULTANT_TRAINING.workflow.find(step => step.id === "lookup_archive").instruction, /OBBLIGATORIO prima di ogni calcolo/);
  assert.match(CONSULTANT_TRAINING.workflow.find(step => step.id === "reconcile_days").instruction, /dopo il compensativo azzera il contatore/i);
});
