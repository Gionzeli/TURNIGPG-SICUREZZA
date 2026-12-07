import test from "node:test";
import assert from "node:assert/strict";
import { verifyPayrollAgainstShifts } from "../local-payroll-verifier.mjs";

const shifts = [
 { date:"2026-09-06", type:"turno", start_time:"06:00", end_time:"14:00", post:"Sede A", is_sunday:true },
 { date:"2026-09-06", type:"turno", start_time:"22:00", end_time:"06:00", post:"Sede B", is_night:true },
 { date:"2026-10-01", type:"turno", start_time:"08:00", end_time:"12:00", post:"Altro mese" }
];

test("calcola turni spezzati, notturni e domenicali nel solo mese richiesto", () => {
 const result = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"Zelano Gianfranco", month:"2026-09", hours:{ worked:16, night:8, sunday:10 } },
  shifts
 });
 assert.equal(result.status, "matched");
 assert.deepEqual(result.totals, { worked:16, worked_rest:0, worked_permission:0, night:8, sunday:10, holiday:null, byPost:{ "Sede A":8, "Sede B":8 } });
});

test("blocca il confronto tra dipendenti diversi", () => {
 const result = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"FILOGRANO KRISTIAN", month:"2026-09", hours:{ worked:16 } },
  shifts
 });
 assert.equal(result.status, "blocked");
 assert.equal(result.totals, null);
});

test("non inventa un confronto se il cedolino non fornisce ore", () => {
 const result = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"ZELANO GIANFRANCO", month:"2026-09", hours:{} },
  shifts
 });
 assert.equal(result.status, "review");
 assert.equal(result.totals.worked, 16);
 assert.equal(result.differences.length, 0);
});

test("rileva una differenza di ore dichiarate", () => {
 const result = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"ZELANO GIANFRANCO", month:"2026-09", hours:{ worked:15 } },
  shifts
 });
 assert.equal(result.status, "review");
 assert.deepEqual(result.differences[0], { category:"worked", shiftsHours:16, payrollHours:15, delta:1 });
});

import { extractPayrollComparison } from "../local-payroll-comparison.mjs";

test("estrae solo dipendente, competenza e ore esplicitamente etichettate", () => {
 const result = extractPayrollComparison([
  "Dipendente: ZELANO GIANFRANCO",
  "Periodo paga: Settembre 2026",
  "Totale ore lavorate: 168,00",
  "Ore notturne: 32,00",
  "Ore domenicali: 16,00"
 ].join("\n"));
 assert.equal(result.employee, "ZELANO GIANFRANCO");
 assert.equal(result.month, "2026-09");
 assert.deepEqual(result.hours, { worked:168, night:32, sunday:16 });
});

test("non inventa dati se etichette o valori sono ambigui", () => {
 const result = extractPayrollComparison([
  "Dipendente: ZELANO GIANFRANCO",
  "Periodo paga: settembre 2026",
  "Ore notturne: 8,00 / 12,00"
 ].join("\n"));
 assert.equal(result.employee, "ZELANO GIANFRANCO");
 assert.equal(result.month, "2026-09");
 assert.deepEqual(result.hours, {});
});


test("normalizza le coordinate PaddleOCR senza scambiare coordinate o voci economiche per ore", () => {
 const result = extractPayrollComparison([
  "PAGINA 1:",
  "RIGA 1: @120: Dipendente | @410: ZELANO GIANFRANCO",
  "RIGA 2: @120: Periodo paga | @410: Settembre 2026",
  "RIGA 3: @120: Totale ore lavorate | @650: 168,00",
  "RIGA 4: @120: Ore notturne | @650: 32,00",
  "RIGA 5: @120: Riposo non goduto | @650: 174,00 €",
  "RIGA 6: @120: Netto busta | @650: 23.056,65 €"
 ].join("\n"));
 assert.equal(result.employee, "ZELANO GIANFRANCO");
 assert.equal(result.month, "2026-09");
 assert.deepEqual(result.hours, { worked:168, night:32 });
});

test("non interpreta ore mensili contrattuali o straordinari come totale ore lavorate", () => {
 const result = extractPayrollComparison([
  "Ore mensili: 275,00",
  "Ore mensili straordinarie: 12,00",
  "Riposo non goduto: 13,00000 / 174,00"
 ].join("\n"));
 assert.deepEqual(result.hours, {});
});


test("non confonde la diagnostica Zucchetti con ore lavorate", () => {
 const result = extractPayrollComparison([
  "Ore mensili straordinarie / @275:2025 @265:2025",
  "Riposo n.g. €: 174,00- @558: IMPORTOsBASE @132:riposo non goduto @121:13,00000 /",
  "@174:23.056,65",
  "INPS %: 36,00 @33:Codice Fiscale @176:Posizione aliquota inps",
  "CCNL/CNEL: HV17 Vigilanza Privata e Servizi di Sicurezza",
  "Livello: 4",
  "ZO0001 paga base - Competenze"
 ].join("\n"));
 assert.deepEqual(result.hours, {});
 assert.equal(result.employee, null);
 assert.equal(result.month, null);
});


test("estrae separatamente ore ordinarie, straordinarie e riposo lavorato solo con etichette esplicite", () => {
 const result = extractPayrollComparison([
  "Ore ordinarie: 94,25",
  "Ore straordinarie: 40,50",
  "Ore di riposo lavorato: 8,00",
  "Riposo non goduto: 174,00 €"
 ].join("\n"));
 assert.deepEqual(result.hours, { ordinary:94.25, overtime:40.5, worked_rest:8 });
 assert.match(result.evidence.ordinary, /Ore ordinarie/);
});

test("non inventa la ripartizione ordinaria o straordinaria da un totale unico", () => {
 const result = extractPayrollComparison("Totale ore lavorate: 168,00");
 assert.deepEqual(result.hours, { worked:168 });
});

test("ripartisce un turno notturno a cavallo del mese tra i due cedolini", () => {
 const crossMonth = [{ date:"2026-09-30", type:"turno", start_time:"22:00", end_time:"02:00", post:"Sede C" }];
 const september = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"ZELANO GIANFRANCO", month:"2026-09", hours:{ worked:2, night:2 } },
  shifts:crossMonth
 });
 const october = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"ZELANO GIANFRANCO", month:"2026-10", hours:{ worked:2, night:2 } },
  shifts:crossMonth
 });
 assert.equal(september.totals.worked, 2);
 assert.equal(september.totals.night, 2);
 assert.equal(october.totals.worked, 2);
 assert.equal(october.totals.night, 2);
});

test("separa riposi lavorati e permessi lavorati dal totale delle ore", () => {
 const result = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"ZELANO GIANFRANCO", month:"2026-09", hours:{ worked:12, worked_rest:8, worked_permission:4 } },
  shifts:[
   { date:"2026-09-03", type:"turno", start_time:"06:00", end_time:"10:00", post:"Sede A" },
   { date:"2026-09-04", type:"turno_riposo", start_time:"06:00", end_time:"14:00", post:"Sede A" },
   { date:"2026-09-05", type:"permesso_lavorato", start_time:"08:00", end_time:"12:00", post:"Sede B" }
  ]
 });
 assert.equal(result.totals.worked, 16);
 assert.equal(result.totals.worked_rest, 8);
 assert.equal(result.totals.worked_permission, 4);
 assert.deepEqual(result.differences, [{ category:"worked", shiftsHours:16, payrollHours:12, delta:4 }]);
});

test("segnala che ordinarie e straordinarie non sono confrontate senza regole contrattuali", () => {
 const result = verifyPayrollAgainstShifts({
  employee:"ZELANO GIANFRANCO",
  payroll:{ employee:"ZELANO GIANFRANCO", month:"2026-09", hours:{ ordinary:94.25, overtime:40.5 } },
  shifts:[{ date:"2026-09-06", type:"turno", start_time:"06:00", end_time:"14:00", post:"Sede A" }]
 });
 assert.equal(result.status, "review");
 assert.ok(result.issues.some(x => /regole contrattuali verificate/.test(x)));
 assert.deepEqual(result.differences, []);
});

test("estrae separatamente anche le ore di permesso lavorato", () => {
 const result = extractPayrollComparison("Ore di permesso lavorato: 4,00");
 assert.equal(result.hours.worked_permission, 4);
});
