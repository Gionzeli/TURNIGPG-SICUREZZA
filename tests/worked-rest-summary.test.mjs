import test from "node:test";
import assert from "node:assert/strict";
import { summarizeWorkedRestDays } from "../src/core/payroll/worked-rest-summary.mjs";
import { prepareLegacyShiftImport } from "../src/core/legacy/legacy-read-adapter.js";

const row = (date, data) => ({ data: { date, ...data } });

test("riconosce le causali esplicite settimanali e compensative", () => {
  const result = summarizeWorkedRestDays([
    row("2026-12-01", { type: "turno_riposo" }),
    row("2026-12-02", { type: "riposo_lavorato" }),
    row("2026-12-03", { type: "riposo_compensativo_lavorato" })
  ]);
  assert.deepEqual(result, { weekly: 2, compensatory: 1, unclassified: 0, conflicts: 0 });
});

test("il piano legacy importa entrambe le causali esplicite dei riposi lavorati", () => {
  const plan = prepareLegacyShiftImport(JSON.stringify({
    app: "Turni Gpg/sicurezza online",
    shifts: [
      { date: "2026-12-01", type: "riposo_lavorato", post: "", start_time: "08:00", end_time: "16:00", hours: 8 },
      { date: "2026-12-02", type: "riposo_compensativo_lavorato", post: "", start_time: "08:00", end_time: "16:00", hours: 8 }
    ]
  }));
  assert.deepEqual(plan.records.map(item => item.data.type), ["riposo_lavorato", "riposo_compensativo_lavorato"]);
  assert.equal(plan.eligibleCount, 2);
});

test("usa il ruolo canonico solo quando il riposo risulta lavorato", () => {
  const result = summarizeWorkedRestDays([
    row("2026-12-01", { type: "riposo", rest_role: "weekly_rest", rest_worked: true }),
    row("2026-12-02", { type: "riposo", rest_role: "compensatory_rest", rest_worked: true }),
    row("2026-12-03", { type: "riposo", rest_role: "weekly_rest", rest_worked: false })
  ]);
  assert.deepEqual(result, { weekly: 1, compensatory: 1, unclassified: 0, conflicts: 0 });
});

test("le causali esplicite prevalgono su ruoli discordanti", () => {
  const result = summarizeWorkedRestDays([
    row("2026-12-01", { type: "turno_riposo", rest_role: "compensatory_rest", rest_worked: true }),
    row("2026-12-02", { type: "riposo_compensativo_lavorato", rest_role: "weekly_rest", rest_worked: true })
  ]);
  assert.deepEqual(result, { weekly: 1, compensatory: 1, unclassified: 0, conflicts: 0 });
});

test("deduplica più postazioni nella stessa data", () => {
  const result = summarizeWorkedRestDays([
    row("2026-12-01", { type: "turno_riposo", post: "A" }),
    row("2026-12-01", { type: "turno_riposo", post: "B" })
  ]);
  assert.deepEqual(result, { weekly: 1, compensatory: 0, unclassified: 0, conflicts: 0 });
});

test("segnala una data con categorie settimanale e compensativa in conflitto", () => {
  const result = summarizeWorkedRestDays([
    row("2026-12-01", { type: "turno_riposo" }),
    row("2026-12-01", { type: "riposo_compensativo_lavorato" })
  ]);
  assert.deepEqual(result, { weekly: 0, compensatory: 0, unclassified: 0, conflicts: 1 });
});

test("non deduce riposi da turni ordinari, ore o smonti", () => {
  const result = summarizeWorkedRestDays([
    row("2026-12-01", { type: "turno", hours: 12 }),
    row("2026-12-02", { type: "smonto", rest_role: "smonto", rest_worked: true }),
    row("2026-12-03", { type: "riposo", hours: 8 })
  ]);
  assert.deepEqual(result, { weekly: 0, compensatory: 0, unclassified: 0, conflicts: 0 });
});

test("mantiene da classificare il riposo lavorato senza categoria verificabile", () => {
  const result = summarizeWorkedRestDays([
    row("2026-12-01", { type: "turno", is_rest_not_enjoyed: true }),
    row("2026-12-02", { type: "riposo", rest_worked: true, rest_role: "rest_unspecified" })
  ]);
  assert.deepEqual(result, { weekly: 0, compensatory: 0, unclassified: 2, conflicts: 0 });
});


test("riutilizza il ciclo GPG 6+1+1 per classificare i turni ordinari già archiviati", () => {
  const records = [
    row("2026-12-01", { type: "riposo_compensativo", start_time: "", end_time: "", hours: 0 }),
    ...["02", "03", "04", "05", "06", "07"].map(day =>
      row(`2026-12-${day}`, { type: "turno", start_time: "08:00", end_time: "16:00", hours: 8 })),
    row("2026-12-08", { type: "turno", start_time: "08:00", end_time: "16:00", hours: 8 }),
    row("2026-12-09", { type: "turno", start_time: "08:00", end_time: "16:00", hours: 8 })
  ];
  assert.deepEqual(summarizeWorkedRestDays(records), {
    weekly: 1, compensatory: 1, unclassified: 0, conflicts: 0
  });
});


test("usa il calendario archiviato dei mesi precedenti per classificare il mese selezionato", () => {
  const records = [
    row("2026-11-25", { type: "riposo_compensativo" }),
    ...["26", "27", "28", "29", "30"].map(day =>
      row(`2026-11-${day}`, { type: "turno", start_time: "08:00", end_time: "16:00", hours: 8 })),
    row("2026-12-01", { type: "turno", start_time: "08:00", end_time: "16:00", hours: 8 }),
    row("2026-12-02", { type: "turno", start_time: "08:00", end_time: "16:00", hours: 8 }),
    row("2026-12-03", { type: "turno", start_time: "08:00", end_time: "16:00", hours: 8 })
  ];
  assert.deepEqual(summarizeWorkedRestDays(records, "2026-12"), {
    weekly: 1, compensatory: 1, unclassified: 0, conflicts: 0
  });
});


test("il riepilogo del mese esclude i riposi lavorati degli altri mesi", () => {
  const records = [
    row("2026-11-30", { type: "riposo_lavorato" }),
    row("2026-12-01", { type: "riposo_lavorato" }),
    row("2027-01-01", { type: "riposo_compensativo_lavorato" })
  ];
  assert.deepEqual(summarizeWorkedRestDays(records, "2026-12"), {
    weekly: 1, compensatory: 0, unclassified: 0, conflicts: 0
  });
});

test("classifica il riposo non goduto usando la categoria esplicita salvata nel turno", () => {
  const result = summarizeWorkedRestDays([
    row("2026-12-07", { type: "turno", is_rest_not_enjoyed: true, rest_not_enjoyed_type: "settimanale" }),
    row("2026-12-08", { type: "turno", is_rest_not_enjoyed: true, rest_not_enjoyed_type: "compensativo" })
  ], "2026-12");
  assert.deepEqual(result, { weekly: 1, compensatory: 1, unclassified: 0, conflicts: 0 });
});
