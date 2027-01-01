import test from "node:test";
import assert from "node:assert/strict";
import { classifyHv17GpgService, classifyHv17GpgServices } from "../src/core/payroll/hv17-gpg-service-classification.mjs";
import { buildLabourConsultantReport } from "../src/core/payroll/labour-consultant-engine.mjs";

test("recognizes explicit fixed-post description from a shift post field", () => {
  const result = classifyHv17GpgService({ post: "Piantonamento fisso notturno" });
  assert.equal(result.is_piantonato, true);
  assert.equal(result.is_road_transport, false);
  assert.equal(result.serviceClassification, "fixed_post");
  assert.equal(result.serviceClassificationSource, "post");
});

test("recognizes road and valuables services but does not invent banking anti-robbery", () => {
  const result = classifyHv17GpgService({ service_type: "Trasporto valori" });
  assert.equal(result.is_road_transport, true);
  assert.equal(result.is_bank_anti_robbery, false);
  assert.equal(result.serviceClassification, "road_or_values_service");
});

test("keeps generic locations unclassified", () => {
  for (const post of ["Ospedale", "Ronda", "Varco", "Ginecologia e Ostetricia"]) {
    const result = classifyHv17GpgService({ post });
    assert.equal(result.serviceClassification, "unclassified");
    assert.equal(result.is_piantonato, false);
    assert.equal(result.is_road_transport, false);
  }
});

test("preserves explicit source flags over descriptive classification", () => {
  const result = classifyHv17GpgService({ post: "Ospedale", is_piantonato: true });
  assert.equal(result.is_piantonato, true);
  assert.equal(result.serviceClassification, "explicit_shift_flag");
});

test("consultant passes explicit service classification into the GPG allowance engine", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-18", type: "turno", start_time: "06:00", end_time: "14:00", post: "Piantonamento fisso" }]
  });
  assert.equal(report.restCycle.days[0].is_piantonato, true);
  assert.ok(report.fixedAllowances.items.some(item => item.code === "risk_allowance_fixed_day"));
});

test("classifies a list without mutating its source records", () => {
  const source = [{ post: "Trasporto valori" }];
  const result = classifyHv17GpgServices(source);
  assert.equal(source[0].is_road_transport, undefined);
  assert.equal(result[0].is_road_transport, true);
});
