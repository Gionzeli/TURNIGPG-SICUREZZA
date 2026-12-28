import assert from "node:assert/strict";
import { prepareLegacyShiftImport } from "../../src/core/legacy/legacy-read-adapter.js";

export function runLegacyShiftImportPlanTests() {
  const source = {
    app: "Turni Gpg/sicurezza online",
    params: { paga_base: 9999 },
    profile: { role: "Dato profilo da non trasferire" },
    shifts: [
      { id: "legacy-1", date: "2026-11-27", type: "turno", post: "Sede sintetica", start_time: "08:00", end_time: "16:00", hours: 8 },
      { id: "legacy-2", date: "2026-11-28", type: "turno_riposo", post: "Sede sintetica", start_time: "08:00", end_time: "16:00", hours: 8 },
      { id: "legacy-7", date: "2026-11-29", type: "turno", post: "", start_time: "08:00", end_time: "16:00", hours: 8, is_rest_not_enjoyed: true, rest_not_enjoyed_type: "compensativo" },
      { id: "legacy-8", date: "2026-12-01", type: "riposo_lavorato", post: "", start_time: "08:00", end_time: "16:00", hours: 8 },
      { id: "legacy-9", date: "2026-12-02", type: "riposo_compensativo_lavorato", post: "", start_time: "08:00", end_time: "16:00", hours: 8 },
      { id: "legacy-3", date: "2026-11-29", type: "malattia", post: "", hours: 0 },
      { id: "legacy-4", date: "2026-11-30", type: "ferie", post: "", hours: 0 },
      { id: "legacy-5", date: "2026-11-31", type: "turno", post: "Data impossibile", start_time: "08:00", end_time: "16:00", hours: 8 },
      { id: "legacy-6", date: "2026-11-30", type: "turno", post: "Sede", start_time: "08:00", end_time: "16:00", hours: 8, note: "Dato non mappato" }
    ],
    extra: { skills: [{ title: "Qualifica sintetica" }], tpl: [], real: {} }
  };
  const plan = prepareLegacyShiftImport(JSON.stringify(source));
  assert.equal(plan.mode, "explicit-import-plan");
  assert.equal(plan.eligibleCount, 5);
  assert.deepEqual(plan.records.map(item => item.sourceIndex), [0, 1, 2, 7, 8]);
  assert.equal(plan.records[2].data.rest_not_enjoyed_type, "compensativo");
  assert.equal(plan.records[3].data.type, "riposo_lavorato");
  assert.equal(plan.records[4].data.type, "riposo_compensativo_lavorato");
  assert.ok(plan.records.every(item => ["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato"].includes(item.data.type)));
  assert.equal(plan.quarantined.length, 2);
  assert.equal(plan.excluded.length, 2);
  assert.equal(plan.writesPerformed, false);
  assert.equal(JSON.stringify(plan).includes("9999"), false, "I parametri retributivi non devono entrare nel piano.");
  assert.equal(JSON.stringify(plan).includes("Dato profilo"), false, "Il profilo legacy non deve entrare nel piano.");
  assert.equal(JSON.stringify(plan).includes("Qualifica sintetica"), false, "Le qualifiche non devono entrare nel piano.");
  assert.equal(JSON.stringify(plan).includes("legacy-1"), false, "Gli ID legacy non devono essere riutilizzati.");
  assert.throws(() => prepareLegacyShiftImport(JSON.stringify({ ...source, extra: undefined, unknown: true })), /sezioni non mappate/i);
  return 9;
}
