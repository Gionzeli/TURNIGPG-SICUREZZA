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

  check("training archive preview preserves original source IDs separately from generated preview IDs", () => {
    const report = inspectLegacyArchive({ tg_training_local_v1: JSON.stringify([
      { id: "cert-origin-42", title: "Corso con ID", provider: "Ente A" },
      { title: "Corso senza ID", provider: "Ente B" }
    ]) });
    assert.equal(report.training.ready[0].id, "legacy-training-0");
    assert.equal(report.training.ready[0].sourceId, "cert-origin-42");
    assert.equal(report.training.ready[1].id, "legacy-training-1");
    assert.equal(report.training.ready[1].sourceId, null);
    assert.equal(report.writesPerformed, false);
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
    assert.equal(report.writesPerformed, false);
    assert.equal(report.mode, "read-only-preview");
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


  check("training reconciliation identifies exact copies across backup and separate archive", () => {
    const skill = { title: "Primo soccorso", issuer: "Ente A", date: "2024-02-29", expiry: "2027-02-28", hours: 8 };
    const make = () => JSON.stringify({
      app: "Turni Gpg/sicurezza online", params: {}, profile: {}, shifts: [],
      extra: { quota: {}, real: {}, tpl: [], skills: [skill] }
    });
    const report = inspectLegacyReconciliation(
      [{ source: "backup-A", rawJson: make() }, { source: "backup-B", rawJson: make() }],
      { tg_training_local_v1: JSON.stringify([{ title: skill.title, provider: skill.issuer, date: skill.date, expiry: skill.expiry, hours: skill.hours }]) }
    );
    assert.equal(report.trainingReconciliation.identicalPairs, 1);
    assert.equal(report.trainingReconciliation.sameTitleDifferentDataPairs, 0);
    assert.equal(report.writesPerformed, false);
    assert.equal(report.automaticMergePerformed, false);
  });

  check("training reconciliation flags same-title records with divergent metadata", () => {
    const make = skill => JSON.stringify({
      app: "Turni Gpg/sicurezza online", params: {}, profile: {}, shifts: [],
      extra: { quota: {}, real: {}, tpl: [], skills: [skill] }
    });
    const report = inspectLegacyReconciliation([
      { source: "backup-A", rawJson: make({ title: "Antincendio", issuer: "Ente A", hours: 4 }) },
      { source: "backup-B", rawJson: make({ title: "Antincendio", issuer: "Ente B", hours: 6 }) }
    ], { tg_training_local_v1: JSON.stringify([
      { title: "Antincendio", provider: "Ente C", hours: 5 }
    ]) });
    assert.equal(report.trainingReconciliation.sameTitleDifferentDataPairs, 1);
    assert.equal(report.trainingReconciliation.needsReview, true);
    assert.equal(report.migrationReadiness.automaticImportAllowed, false);
  });

  check("training reconciliation reports absent or invalid archive as requiring review", () => {
    const raw = JSON.stringify({
      app: "Turni Gpg/sicurezza online", params: {}, profile: {}, shifts: [],
      extra: { quota: {}, real: {}, tpl: [], skills: [] }
    });
    const absent = inspectLegacyReconciliation([
      { source: "backup-A", rawJson: raw }, { source: "backup-B", rawJson: raw }
    ], {});
    assert.equal(absent.trainingReconciliation.archivePresent, false);
    assert.equal(absent.trainingReconciliation.needsReview, true);
    const invalid = inspectLegacyReconciliation([
      { source: "backup-A", rawJson: raw }, { source: "backup-B", rawJson: raw }
    ], { tg_training_local_v1: "not-json" });
    assert.equal(invalid.trainingReconciliation.archivePresent, true);
    assert.equal(invalid.trainingReconciliation.archiveValid, false);
    assert.equal(invalid.trainingReconciliation.needsReview, true);
  });


  check("training reconciliation marks repeated identical signatures as ambiguous", () => {
    const skill = { title: "Antincendio", issuer: "Ente A", date: "2024-02-29", hours: 4 };
    const make = () => JSON.stringify({
      app: "Turni Gpg/sicurezza online", params: {}, profile: {}, shifts: [],
      extra: { quota: {}, real: {}, tpl: [], skills: [skill, skill] }
    });
    const report = inspectLegacyReconciliation(
      [{ source: "backup-A", rawJson: make() }, { source: "backup-B", rawJson: make() }],
      { tg_training_local_v1: JSON.stringify([
        { title: "Antincendio", provider: "Ente A", date: "2024-02-29", hours: 4 },
        { title: "Antincendio", provider: "Ente A", date: "2024-02-29", hours: 4 }
      ]) }
    );
    assert.equal(report.trainingReconciliation.identicalPairs, 2);
    assert(report.trainingReconciliation.ambiguousGroups > 0);
    assert.equal(report.trainingReconciliation.needsReview, true);
    assert.equal(report.automaticMergePerformed, false);
  });

  check("training reconciliation preserves unmatched duplicate counts for review", () => {
    const skill = { title: "Primo soccorso", issuer: "Ente A", date: "2024-02-29", hours: 4 };
    const make = () => JSON.stringify({
      app: "Turni Gpg/sicurezza online", params: {}, profile: {}, shifts: [],
      extra: { quota: {}, real: {}, tpl: [], skills: [skill, skill] }
    });
    const report = inspectLegacyReconciliation(
      [{ source: "backup-A", rawJson: make() }, { source: "backup-B", rawJson: make() }],
      { tg_training_local_v1: JSON.stringify([
        { title: "Primo soccorso", provider: "Ente A", date: "2024-02-29", hours: 4 }
      ]) }
    );
    assert.equal(report.trainingReconciliation.identicalPairs, 1);
    assert.equal(report.trainingReconciliation.unmatchedBackupRecords, 3);
    assert(report.trainingReconciliation.ambiguousGroups > 0);
    assert.equal(report.trainingReconciliation.needsReview, true);
  });

  check("training reconciliation bounds pair references for large comparisons", () => {
    const skills = Array.from({ length: 41 }, (_, index) => ({
      title: "Corso " + index, issuer: "Ente A", date: "2024-02-29", hours: index + 1
    }));
    const archive = skills.map(skill => ({
      title: skill.title, provider: skill.issuer, date: skill.date, hours: skill.hours
    }));
    const make = () => JSON.stringify({
      app: "Turni Gpg/sicurezza online", params: {}, profile: {}, shifts: [],
      extra: { quota: {}, real: {}, tpl: [], skills }
    });
    const report = inspectLegacyReconciliation(
      [{ source: "backup-A", rawJson: make() }, { source: "backup-B", rawJson: make() }],
      { tg_training_local_v1: JSON.stringify(archive) }
    );
    assert.equal(report.trainingReconciliation.identicalPairs, 41);
    assert.equal(report.trainingReconciliation.comparisonTruncated, true);
    assert.equal(report.trainingReconciliation.identicalPairRefs.length, 20);
    assert.equal(JSON.stringify(report).includes("Ente A"), false);
  });


  check("empty valid training archive differs from missing archive and keeps backup records unmatched", () => {
    const skill = { title: "Antincendio", issuer: "Ente A", date: "2024-02-29", hours: 4 };
    const make = () => JSON.stringify({
      app: "Turni Gpg/sicurezza online", params: {}, profile: {}, shifts: [],
      extra: { quota: {}, real: {}, tpl: [], skills: [skill] }
    });
    const report = inspectLegacyReconciliation(
      [{ source: "backup-A", rawJson: make() }, { source: "backup-B", rawJson: make() }],
      { tg_training_local_v1: "[]" }
    );
    assert.equal(report.trainingReconciliation.archivePresent, true);
    assert.equal(report.trainingReconciliation.archiveValid, true);
    assert.equal(report.trainingReconciliation.archiveReady, 0);
    assert.equal(report.trainingReconciliation.identicalPairs, 0);
    assert.equal(report.trainingReconciliation.unmatchedBackupRecords, 2);
    assert.equal(report.trainingReconciliation.needsReview, true);
    assert.equal(report.automaticMergePerformed, false);
  });


  check("training signatures normalize repeated whitespace before exact matching", () => {
    const make = title => JSON.stringify({
      app: "Turni Gpg/sicurezza online", params: {}, profile: {}, shifts: [],
      extra: { quota: {}, real: {}, tpl: [], skills: [
        { title, issuer: "Ente   A", date: "2024-02-29", expiry: "2027-02-28", hours: 8 }
      ] }
    });
    const report = inspectLegacyReconciliation(
      [{ source: "backup-A", rawJson: make("Primo   soccorso") }, { source: "backup-B", rawJson: make("Primo   soccorso") }],
      { tg_training_local_v1: JSON.stringify([
        { title: " Primo soccorso ", provider: "Ente A", date: "2024-02-29", expiry: "2027-02-28", hours: 8 }
      ]) }
    );
    assert.equal(report.trainingReconciliation.identicalPairs, 1);
    assert.equal(report.trainingReconciliation.sameTitleDifferentDataPairs, 0);
  });

  check("same course title with a different expiry is review-only, not auto-deduplicated", () => {
    const report = inspectLegacyReconciliation(
      [
        { source: "backup-A", rawJson: JSON.stringify({
          app: "Turni Gpg/sicurezza online", params: {}, profile: {}, shifts: [],
          extra: { quota: {}, real: {}, tpl: [], skills: [
            { title: "Antincendio", issuer: "Ente A", date: "2024-02-29", expiry: "2027-02-28", hours: 8 }
          ] }
        }) },
        { source: "backup-B", rawJson: JSON.stringify({
          app: "Turni Gpg/sicurezza online", params: {}, profile: {}, shifts: [],
          extra: { quota: {}, real: {}, tpl: [], skills: [
            { title: "Antincendio", issuer: "Ente A", date: "2024-02-29", expiry: "2027-02-28", hours: 8 }
          ] }
        }) }
      ],
      { tg_training_local_v1: JSON.stringify([
        { title: "Antincendio", provider: "Ente A", date: "2024-02-29", expiry: "2028-02-29", hours: 8 }
      ]) }
    );
    assert.equal(report.trainingReconciliation.identicalPairs, 0);
    assert.equal(report.trainingReconciliation.sameTitleDifferentDataPairs, 1);
    assert.equal(report.trainingReconciliation.needsReview, true);
    assert.equal(report.automaticMergePerformed, false);
  });

  return count;
}
