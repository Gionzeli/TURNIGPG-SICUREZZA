import assert from "node:assert/strict";
import {
  inspectLegacySnapshot, inspectLegacyExtras, inspectLegacyArchive,
  inspectLegacyExport, inspectLegacyReconciliation
} from "../../src/core/legacy/legacy-read-adapter.js";

export function runLegacyRestoreAdapterTests() {
  let count = 0;
  const check = (name, fn) => { fn(); count++; console.log(`PASS — LEGACY-ADAPTER ${name}`); };

  check("real snapshot validator quarantines impossible dates and keeps leap day", () => {
    const report = inspectLegacySnapshot(JSON.stringify({ params: {}, profile: {}, shifts: [
      { date: "2024-02-29", type: "turno", hours: 8 },
      { date: "2026-02-30", type: "turno", hours: 8 },
      { date: "2026-03-01", type: "turno", hours: "8" }
    ] }));
    assert.equal(report.shifts.ready.length, 1);
    assert.equal(report.shifts.quarantined.length, 2);
    assert.equal(report.writesPerformed, false);
    assert.equal(report.importable, false);
  });

  check("real extras validator quarantines invalid training without leaking raw fields", () => {
    const report = inspectLegacyExtras(JSON.stringify({ skills: [
      { title: "Corso valido", hours: 8, date: "2024-02-29" },
      { title: "Ore errate", hours: "8" },
      { title: "Campo sconosciuto", privateNote: "secret" }
    ] }));
    assert.equal(report.data.skills.length, 1);
    assert.equal(report.skillsQuarantined.length, 2);
    assert.equal(JSON.stringify(report).includes("secret"), false);
    assert.equal(report.writesPerformed, false);
  });

  check("real archive validator quarantines out-of-order history events", () => {
    const event = (id, at) => ({ id, at, kind: "turn_add", before: null, after: { id: "s-" + id }, label: "Aggiunta" });
    const report = inspectLegacyArchive({ tg_change_history_v1: JSON.stringify([
      event("e1", "2026-11-29T10:00:00.000Z"),
      event("e2", "2026-11-29T09:00:00.000Z")
    ]) });
    assert.equal(report.history.ready, 1);
    assert.equal(report.history.quarantined.length, 1);
    assert.match(report.history.quarantined[0].reason, /temporale/);
    assert.equal(report.writesPerformed, false);
    assert.equal(JSON.stringify(report).includes("Aggiunta"), false);
  });

  check("real archive validator quarantines malformed separate training entries", () => {
    const report = inspectLegacyArchive({ tg_training_local_v1: JSON.stringify([
      { title: "Valido", date: "2024-02-29", hours: 2 },
      { title: "Data errata", date: "2026-02-30", hours: 2 },
      { title: "Campo extra", privateNote: "secret" }
    ]) });
    assert.equal(report.training.ready.length, 1);
    assert.equal(report.training.quarantined.length, 2);
    assert.equal(JSON.stringify(report).includes("secret"), false);
    assert.equal(report.writesPerformed, false);
  });

  check("real export preview reports omitted domains and never authorizes import", () => {
    const report = inspectLegacyExport(JSON.stringify({
      app: "Turni Gpg/sicurezza online", params: {}, profile: {}, shifts: [],
      extra: { quota: {}, real: {}, tpl: [], skills: [] }
    }));
    assert.equal(report.coverage.complete, false);
    assert(report.coverage.excludedDomains.some(item => item.key === "leavePayslip"));
    assert.equal(report.migrationReadiness.automaticImportAllowed, false);
    assert.equal(report.writesPerformed, false);
  });

  check("real reconciliation detects differences and never merges automatically", () => {
    const make = post => JSON.stringify({
      app: "Turni Gpg/sicurezza online", params: {}, profile: {},
      shifts: [{ id: "same-id", date: "2026-11-29", type: "turno", hours: 8, post }],
      extra: { quota: {}, real: {}, tpl: [], skills: [] }
    });
    const report = inspectLegacyReconciliation([
      { source: "backup-A", rawJson: make("Sede A") },
      { source: "backup-B", rawJson: make("Sede B") }
    ]);
    assert(report.conflicts.shiftIdConflicts > 0);
    assert.equal(report.writesPerformed, false);
    assert.equal(report.automaticMergePerformed, false);
    assert.equal(report.migrationReadiness.automaticImportAllowed, false);
  });

  return count;
}
