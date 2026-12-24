import test from "node:test";
import assert from "node:assert/strict";
import { adaptParsedPayroll } from "../src/core/payroll/payroll-ledger-adapter.mjs";

test("adapts parser's official totals and keeps benefits/tax bases non-additive", () => {
  const result = adaptParsedPayroll({
    profile: { cnel: "HV17", level: "4" },
    values: { paga_base: 1200, scatti: 40 },
    payroll_items: [
      { code: "A1", label: "Retribuzione", competence: 900, evidence: "synthetic" },
      { code: "B1", label: "IVS", withholding: 82, tax_base: 900 },
      { code: "C1", label: "Buoni pasto", benefit: 42 },
      { label: "TOTALE COMPETENZE", competence: 1000 },
      { label: "TOTALE TRATTENUTE", withholding: 200 },
      { label: "NETTO DEL MESE", competence: 800 },
      { label: "Arrotondamento", adjustment: 0 }
    ]
  });
  assert.equal(result.reconciliation.arithmetic.status, "balanced");
  assert.equal(result.reconciliation.detail.status, "not_checked");
  assert.equal(result.reconciliation.nonAdditiveFields.benefits[0].amount, 42);
  assert.equal(result.reconciliation.nonAdditiveFields.taxBases[0].amount, 900);
  assert.equal(result.automaticCorrection, false);
  assert.equal(result.persistencePerformed, false);
});

test("does not invent totals when parser omitted official summary", () => {
  const result = adaptParsedPayroll({
    payroll_items: [
      { label: "Retribuzione", competence: 950 },
      { label: "INPS", withholding: 80 }
    ]
  });
  assert.equal(result.reconciliation.arithmetic.status, "incomplete");
  assert.ok(result.warnings.some(w => /Riepilogo ufficiale incompleto/.test(w)));
});

test("uses explicit archived summary fields when totals are not repeated as payroll rows", () => {
  const result = adaptParsedPayroll({
    summary: {
      grossCompetence: "2.234,43",
      totalWithholding: "592,00",
      netPay: "1.643,00",
      socialContributions: "279,56",
      irpefWithholding: "463,58",
      substituteTaxWithholding: "11,01"
    },
    payroll_items: [{ code: "A1", label: "Retribuzione", competence: 900 }]
  });
  assert.equal(result.summary.grossCompetence, 2234.43);
  assert.equal(result.summary.totalWithholding, 592);
  assert.equal(result.summary.netPay, 1643);
  assert.equal(result.summary.socialContributions, 279.56);
  assert.equal(result.summary.irpefWithholding, 463.58);
  assert.equal(result.summary.substituteTaxWithholding, 11.01);
  assert.equal(result.reconciliation.arithmetic.status, "mismatch");
  assert.equal(result.reconciliation.arithmetic.difference, 0.57);
});

test("keeps all parser rows and never silently deduplicates possible repeats", () => {
  const result = adaptParsedPayroll({
    payroll_items: [
      { code: "OT", label: "Straordinario", competence: 120 },
      { code: "OT", label: "Straordinario", competence: 120 }
    ]
  });
  assert.equal(result.lines.length, 2);
  assert.equal(result.reconciliation.possibleDuplicates.length, 1);
});

test("uses current-month rounding, not prior-month rounding carried on the payslip", () => {
  const result = adaptParsedPayroll({
    profile: { cnel: "HV17", level: "4", employer: "Securpol" },
    values: { paga_base: 1468.88, scatti: 84.52 },
    payroll_items: [
      { code: "Z00001", label: "Retribuzione", competence: 896.19 },
      { code: "Z00250", label: "Ferie godute", competence: 657.21 },
      { code: "Z40030", label: "Straordinario 30%", competence: 472.75 },
      { code: "000293", label: "IND.LAV.DOMENICA", competence: 11.36 },
      { code: "001226", label: "Buoni pasto CIT BARI BAT", benefit: 68.77 },
      { code: "001367", label: "RIPOSI NON GODUTI 40%", competence: 167.29 },
      { code: "004095", label: "PIANT.FISSO DIURNO", competence: 4.55 },
      { code: "004096", label: "IND.LAV.NOTT. (SNPF)", competence: 25.08 },
      { code: "004101", label: "CONTRIBUTO COASCO (FIG.)", withholding: 1468.88 },
      { code: "400033", label: "Cessione salari", withholding: 64 },
      { code: "ZP9960", label: "Arrotond. mese pr.", adjustment: 0.71 },
      { code: "ZPS000", label: "Trattenuta sindacale", withholding: 14.69 },
      { label: "ARROTONDAMENTO", adjustment: 0.57 },
      { label: "TOTALE COMPETENZE", competence: 2234.43 },
      { label: "TOTALE TRATTENUTE", withholding: 592 },
      { label: "NETTO DEL MESE", competence: 1643 }
    ]
  });
  assert.equal(result.summary.grossCompetence, 2234.43);
  assert.equal(result.summary.totalWithholding, 592);
  assert.equal(result.summary.rounding, 0.57);
  assert.equal(result.summary.netPay, 1643);
  assert.equal(result.reconciliation.arithmetic.status, "balanced");
  assert.ok(result.lines.some(line => line.code === "ZP9960" && line.adjustment === 0.71));
  assert.ok(result.reconciliation.nonAdditiveFields.benefits.some(item => item.amount === 68.77));
  assert.equal(result.automaticCorrection, false);
  assert.equal(result.persistencePerformed, false);
});

test("recognizes the actual Securpol/G4 parser summary labels", () => {
  const result = adaptParsedPayroll({
    payroll_items: [
      { label: "TOTALE LORDO", competence: 2234.43 },
      { label: "TOTALE TRATTENUTE", withholding: 592 },
      { label: "NETTO BUSTA", competence: 1643 },
      { label: "ARROTONDAMENTO", adjustment: 0.57 }
    ]
  });
  assert.equal(result.summary.grossCompetence, 2234.43);
  assert.equal(result.summary.totalWithholding, 592);
  assert.equal(result.summary.netPay, 1643);
  assert.equal(result.summary.rounding, 0.57);
  assert.deepEqual(result.lines.map(line => line.label), []);
  assert.equal(result.reconciliation.arithmetic.status, "balanced");
});


test("excludes every official subtotal and current rounding from detail lines", () => {
  const result = adaptParsedPayroll({
    payroll_items: [
      { code: "A1", label: "Retribuzione", competence: 900 },
      { code: "B1", label: "IVS", withholding: 82 },
      { label: "TOTALE LORDO", competence: 1000 },
      { label: "TOTALE CONTRIBUTI SOCIALI", withholding: 90 },
      { label: "TOTALE TRATTENUTE IRPEF", withholding: 120 },
      { label: "TOTALE TRATTENUTE", withholding: 200 },
      { label: "NETTO BUSTA ATTUALE", competence: 800 },
      { label: "ARROTONDAMENTO", adjustment: 0.57 },
      { code: "ZP9960", label: "Arrotond. mese pr.", adjustment: 0.71 }
    ]
  });
  assert.deepEqual(result.lines.map(line => line.label), ["Retribuzione", "IVS", "Arrotond. mese pr."]);
  assert.equal(result.summary.rounding, 0.57);
  assert.equal(result.summary.grossCompetence, 1000);
  assert.equal(result.summary.totalWithholding, 200);
  assert.equal(result.summary.netPay, 800);
});


test("recognizes current-month rounding aliases as summary, not payroll detail", () => {
  const result = adaptParsedPayroll({
    payroll_items: [
      { label: "TOTALE LORDO", competence: 1000 },
      { label: "TOTALE TRATTENUTE", withholding: 200 },
      { label: "NETTO BUSTA", competence: 800 },
      { label: "ARROTONDAMENTO DEL MESE CORRENTE", adjustment: 0.35 },
      { code: "ZP9960", label: "Arrotond. mese pr.", adjustment: 0.71 }
    ]
  });
  assert.equal(result.summary.rounding, 0.35);
  assert.deepEqual(result.lines.map(line => line.label), ["Arrotond. mese pr."]);
});


test("preserves G4 payslip columns and page evidence in the mirrored row", () => {
  const result = adaptParsedPayroll({
    payroll_items: [
      {
        code: "8016",
        label: "STRAO. DOMEN./FEST. 50%",
        hours_days: "5,00",
        base: "12,00000",
        rate: "50%",
        competence: "60,00",
        page: 2,
        line_number: 18,
        raw_text: "8016 STRAO. DOMEN./FEST. 50% 5,00 12,00000 60,00"
      },
      { label: "Somma integrativa", net_addition: 56.50, page: 2, line_number: 26 },
      { label: "TOTALE LORDO", competence: 1600.00 },
      { label: "TOTALE TRATTENUTE", withholding: 300.00 },
      { label: "NETTO BUSTA ATTUALE", competence: 1357 },
      { label: "ARROTONDAMENTO", adjustment: 0.50 }
    ]
  });
  const line = result.lines[0];
  assert.equal(line.code, "8016");
  assert.equal(line.quantity, "5,00");
  assert.equal(line.base, "12,00000");
  assert.equal(line.rate, "50%");
  assert.equal(line.competence, "60,00");
  assert.equal(line.source_page, 2);
  assert.equal(line.source_line, 18);
  assert.match(line.original_text, /12,00000/);
  assert.equal(result.lines[1].net_addition, 56.50);
  assert.equal(result.summary.grossCompetence, 1600.00);
  assert.equal(result.summary.totalWithholding, 300.00);
  assert.equal(result.summary.netPay, 1357);
  assert.equal(result.summary.rounding, 0.50);
  assert.equal(result.reconciliation.arithmetic.status, "balanced");
  assert.equal(result.reconciliation.totals.netAdditions, 56.50);
});


test("G4 net additions are included only when explicitly identified by the parser", () => {
  const withExplicitAddition = adaptParsedPayroll({
    payroll_items: [
      { label: "TOTALE LORDO", competence: 1600.00 },
      { label: "TOTALE TRATTENUTE", withholding: 300.00 },
      { label: "NETTO BUSTA ATTUALE", competence: 1357 },
      { label: "ARROTONDAMENTO", adjustment: 0.50 },
      { label: "SOMMA ART.1 C.4 L.207/24", net_addition: 56.50 }
    ]
  });
  assert.equal(withExplicitAddition.reconciliation.totals.netAdditions, 56.50);
  assert.equal(withExplicitAddition.reconciliation.arithmetic.status, "balanced");

  const withoutExplicitAddition = adaptParsedPayroll({
    payroll_items: [
      { label: "TOTALE LORDO", competence: 1600.00 },
      { label: "TOTALE TRATTENUTE", withholding: 300.00 },
      { label: "NETTO BUSTA ATTUALE", competence: 1357 },
      { label: "ARROTONDAMENTO", adjustment: 0.50 },
      { label: "SOMMA ART.1 C.4 L.207/24", competence: 56.50 }
    ]
  });
  assert.equal(withoutExplicitAddition.reconciliation.totals.netAdditions, 0);
  assert.equal(withoutExplicitAddition.reconciliation.arithmetic.status, "mismatch");
  assert.equal(withoutExplicitAddition.reconciliation.arithmetic.difference, 56.50);
});


test("reconciles archived Securpol November 2026 totals when OCR places rounding in the competence column", () => {
  const result = adaptParsedPayroll({
    profile: { cnel: "HV17", level: "4", employer: "Securpol" },
    payroll_items: [
      { label: "TOTALE COMPETENZE", competence: "3.042,21" },
      { label: "TOTALE TRATTENUTE", withholding: "905,66" },
      { label: "ARROTONDAMENTO", competence: "0,45" },
      { label: "NETTO DEL MESE", competence: "2.137,00" }
    ]
  });
  assert.equal(result.summary.grossCompetence, 3042.21);
  assert.equal(result.summary.totalWithholding, 905.66);
  assert.equal(result.summary.rounding, 0.45);
  assert.equal(result.summary.netPay, 2137);
  assert.equal(result.reconciliation.arithmetic.status, "balanced");
  assert.equal(result.reconciliation.arithmetic.expectedNet, 2137);
  assert.equal(result.reconciliation.arithmetic.difference, 0);
  assert.deepEqual(result.lines, []);
});


test("rebuilds official totals from archived source rows instead of a stale derived ledger summary", () => {
  const result = adaptParsedPayroll({
    payroll_items: [
      { label: "TOTALE COMPETENZE", competence: 3042.21 },
      { label: "TOTALE TRATTENUTE", withholding: 905.66 },
      { label: "ARROTONDAMENTO", competence: 0.45 },
      { label: "NETTO DEL MESE", competence: 2137.00 }
    ],
    ledger: {
      summary: {
        grossCompetence: 3000,
        totalWithholding: 900,
        rounding: 0,
        netPay: 2100
      }
    }
  });
  assert.equal(result.summary.grossCompetence, 3042.21);
  assert.equal(result.summary.totalWithholding, 905.66);
  assert.equal(result.summary.rounding, 0.45);
  assert.equal(result.summary.netPay, 2137.00);
  assert.equal(result.reconciliation.arithmetic.status, "balanced");
  assert.equal(result.reconciliation.arithmetic.difference, 0);
});


test("source payroll rows override stale archived explicit summary values", () => {
  const result = adaptParsedPayroll({
    summary: {
      grossCompetence: 3000,
      totalWithholding: 900,
      rounding: 0,
      netPay: 2100
    },
    payroll_items: [
      { label: "TOTALE COMPETENZE", competence: "3.042,21" },
      { label: "TOTALE TRATTENUTE", withholding: "905,66" },
      { label: "ARROTONDAMENTO", competence: "0,45" },
      { label: "NETTO DEL MESE", competence: "2.137,00" }
    ]
  });
  assert.equal(result.summary.grossCompetence, 3042.21);
  assert.equal(result.summary.totalWithholding, 905.66);
  assert.equal(result.summary.rounding, 0.45);
  assert.equal(result.summary.netPay, 2137);
  assert.equal(result.reconciliation.arithmetic.status, "balanced");
  assert.equal(result.reconciliation.arithmetic.expectedNetCents, 213700);
  assert.equal(result.reconciliation.arithmetic.differenceCents, 0);
});
