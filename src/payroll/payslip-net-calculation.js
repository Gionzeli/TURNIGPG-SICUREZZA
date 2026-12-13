const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

function amount(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new TypeError(label + " non valido: inserire un importo esplicito, anche zero");
  }
  return number;
}

/**
 * Computes a monthly payslip net only from explicitly classified totals.
 * This is arithmetic reconciliation, not a legal calculation of tax,
 * contribution rates, taxable bases, or contractual entitlements.
 * Every component must be supplied, including explicit zeros.
 */
export function calculateMonthlyPayslipNet({
  grossCashCompetences,
  nonTaxableReimbursements,
  employeeSocialContributions,
  irpefWithheld,
  regionalAddizionaleWithheld,
  municipalAddizionaleWithheld,
  substituteTaxesWithheld,
  otherWithholdings,
  otherCredits,
  advancesAlreadyPaid,
  allPayrollRowsReviewed,
  duplicatesResolved
}) {
  const values = {
    grossCashCompetences: amount(grossCashCompetences, "Competenze monetarie lorde"),
    nonTaxableReimbursements: amount(nonTaxableReimbursements, "Rimborsi non imponibili"),
    employeeSocialContributions: amount(employeeSocialContributions, "Contributi lavoratore"),
    irpefWithheld: amount(irpefWithheld, "IRPEF trattenuta"),
    regionalAddizionaleWithheld: amount(regionalAddizionaleWithheld, "Addizionale regionale trattenuta"),
    municipalAddizionaleWithheld: amount(municipalAddizionaleWithheld, "Addizionale comunale trattenuta"),
    substituteTaxesWithheld: amount(substituteTaxesWithheld, "Imposte sostitutive trattenute"),
    otherWithholdings: amount(otherWithholdings, "Altre trattenute"),
    otherCredits: amount(otherCredits, "Altri crediti"),
    advancesAlreadyPaid: amount(advancesAlreadyPaid, "Anticipi già corrisposti")
  };

  if (typeof allPayrollRowsReviewed !== "boolean" || typeof duplicatesResolved !== "boolean") {
    throw new TypeError("Conferme di completezza e duplicati obbligatorie");
  }

  const totalDeductions = EURO(
    values.employeeSocialContributions +
    values.irpefWithheld +
    values.regionalAddizionaleWithheld +
    values.municipalAddizionaleWithheld +
    values.substituteTaxesWithheld +
    values.otherWithholdings +
    values.advancesAlreadyPaid
  );
  const totalCredits = EURO(values.nonTaxableReimbursements + values.otherCredits);
  const grossCashAndCredits = EURO(values.grossCashCompetences + totalCredits);

  if (!allPayrollRowsReviewed || !duplicatesResolved) {
    return {
      netPay: null,
      grossCashCompetences: EURO(values.grossCashCompetences),
      nonTaxableReimbursements: EURO(values.nonTaxableReimbursements),
      otherCredits: EURO(values.otherCredits),
      totalDeductions,
      totalCredits,
      status: "review-required",
      unresolved: [
        ...(!allPayrollRowsReviewed ? ["Voci del cedolino non ancora tutte classificate e verificate"] : []),
        ...(!duplicatesResolved ? ["Possibili duplicati non ancora risolti"] : [])
      ],
      note: "Netto non calcolato: prima verificare tutte le voci e i duplicati. Nessuna aliquota o voce contrattuale viene dedotta automaticamente."
    };
  }

  return {
    netPay: EURO(grossCashAndCredits - totalDeductions),
    grossCashCompetences: EURO(values.grossCashCompetences),
    nonTaxableReimbursements: EURO(values.nonTaxableReimbursements),
    otherCredits: EURO(values.otherCredits),
    totalCredits,
    totalDeductions,
    breakdown: {
      employeeSocialContributions: EURO(values.employeeSocialContributions),
      irpefWithheld: EURO(values.irpefWithheld),
      regionalAddizionaleWithheld: EURO(values.regionalAddizionaleWithheld),
      municipalAddizionaleWithheld: EURO(values.municipalAddizionaleWithheld),
      substituteTaxesWithheld: EURO(values.substituteTaxesWithheld),
      otherWithholdings: EURO(values.otherWithholdings),
      advancesAlreadyPaid: EURO(values.advancesAlreadyPaid)
    },
    status: "calculated-from-reviewed-explicit-amounts",
    note: "Calcolo aritmetico del netto mensile basato esclusivamente su totali espliciti e verificati. Non certifica la correttezza giuridica delle singole voci, delle aliquote o delle basi imponibili."
  };
}
