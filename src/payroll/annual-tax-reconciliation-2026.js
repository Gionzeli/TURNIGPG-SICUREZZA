const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

function amount(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new TypeError(label + " non valido");
  return number;
}

function difference(expected, withheld) {
  const value = EURO(expected - withheld);
  return {
    expected: EURO(expected),
    withheld: EURO(withheld),
    balance: value,
    additionalDue: value > 0 ? value : 0,
    credit: value < 0 ? EURO(-value) : 0
  };
}

/**
 * Reconcile annual tax and social-security amounts against the amounts
 * actually withheld on payslips/withholding certificates.
 *
 * Every expected tax/contribution component must already have been calculated
 * by a validated upstream rule or entered from an official statement. This
 * module only compares totals; it does not invent rates or compute net salary.
 */
export function reconcileAnnualPayrollSettlement2026({
  grossIrpefBeforeDeductions,
  employeeWorkTaxDeduction,
  additionalEmployeeTaxDeduction = 0,
  otherAdmittedTaxCredits = 0,
  expectedRegionalAddizionale,
  expectedMunicipalAddizionale,
  expectedEmployeeSocialContribution,
  expectedSubstituteTaxes = 0,
  treatmentIntegrativoEntitlement = 0,
  withheldIrpef,
  withheldRegionalAddizionale,
  withheldMunicipalAddizionale,
  withheldEmployeeSocialContribution,
  withheldSubstituteTaxes = 0,
  treatmentIntegrativoAlreadyPaid = 0
}) {
  const grossIrpef = amount(grossIrpefBeforeDeductions, "IRPEF lorda");
  const workDeduction = amount(employeeWorkTaxDeduction, "Detrazione lavoro");
  const additionalDeduction = amount(additionalEmployeeTaxDeduction, "Ulteriore detrazione lavoro");
  const otherCredits = amount(otherAdmittedTaxCredits, "Altri crediti ammessi");
  const expectedRegional = amount(expectedRegionalAddizionale, "Addizionale regionale attesa");
  const expectedMunicipal = amount(expectedMunicipalAddizionale, "Addizionale comunale attesa");
  const expectedInps = amount(expectedEmployeeSocialContribution, "Contributi lavoratore attesi");
  const expectedSubstitute = amount(expectedSubstituteTaxes, "Imposte sostitutive attese");
  const tiEntitlement = amount(treatmentIntegrativoEntitlement, "Trattamento integrativo spettante");

  const withheld = {
    irpef: amount(withheldIrpef, "IRPEF trattenuta"),
    regional: amount(withheldRegionalAddizionale, "Addizionale regionale trattenuta"),
    municipal: amount(withheldMunicipalAddizionale, "Addizionale comunale trattenuta"),
    inps: amount(withheldEmployeeSocialContribution, "Contributi lavoratore trattenuti"),
    substitute: amount(withheldSubstituteTaxes, "Imposte sostitutive trattenute"),
    treatmentIntegrativo: amount(treatmentIntegrativoAlreadyPaid, "Trattamento integrativo già pagato")
  };

  const irpefAfterCredits = EURO(Math.max(
    0,
    grossIrpef - workDeduction - additionalDeduction - otherCredits
  ));
  const irpef = difference(irpefAfterCredits, withheld.irpef);
  const regional = difference(expectedRegional, withheld.regional);
  const municipal = difference(expectedMunicipal, withheld.municipal);
  const social = difference(expectedInps, withheld.inps);
  const substitute = difference(expectedSubstitute, withheld.substitute);
  const treatmentIntegrativoBalance = EURO(tiEntitlement - withheld.treatmentIntegrativo);
  const treatmentIntegrativo = {
    entitlement: EURO(tiEntitlement),
    alreadyPaid: EURO(withheld.treatmentIntegrativo),
    balance: treatmentIntegrativoBalance,
    creditToWorker: treatmentIntegrativoBalance > 0 ? treatmentIntegrativoBalance : 0,
    amountPotentiallyToRecover: treatmentIntegrativoBalance < 0 ? EURO(-treatmentIntegrativoBalance) : 0,
    recoveryRequiresWithholdingAndStatutoryChecks: treatmentIntegrativoBalance < 0
  };

  // Only an unpaid entitlement is a worker credit in this settlement.
  // An overpayment is flagged separately as a possible recovery and must not
  // be converted automatically into tax/contribution debt.
  const taxAndContributionBalance = EURO(
    irpef.balance + regional.balance + municipal.balance +
    social.balance + substitute.balance - treatmentIntegrativo.creditToWorker
  );
  return {
    taxYear: 2026,
    irpef: {
      grossBeforeDeductions: EURO(grossIrpef),
      employeeWorkTaxDeduction: EURO(workDeduction),
      additionalEmployeeTaxDeduction: EURO(additionalDeduction),
      otherAdmittedTaxCredits: EURO(otherCredits),
      netExpected: irpefAfterCredits,
      ...irpef
    },
    regionalAddizionale: regional,
    municipalAddizionale: municipal,
    employeeSocialContribution: social,
    substituteTaxes: substitute,
    trattamentoIntegrativo: treatmentIntegrativo,
    totalBalance: {
      amount: taxAndContributionBalance,
      additionalDue: taxAndContributionBalance > 0 ? taxAndContributionBalance : 0,
      credit: taxAndContributionBalance < 0 ? EURO(-taxAndContributionBalance) : 0
    },
    finalNetPay: null,
    status: "annual-reconciliation-only",
    note: "Confronto annuale, non calcolo del netto in busta. Verificare che gli importi attesi derivino da basi imponibili e aliquote corrette e che i dati trattenuti provengano da tutti i cedolini/CU dell'anno. Non sommare due volte imposte già incluse in altri totali."
  };
}


/**
 * Safe adapter from the reviewed employee-relief calculator into the annual
 * settlement. The ordinary employment deduction supplied by that calculator
 * already includes the €65 increase where applicable; the separate
 * additional-employment deduction is passed once, in its own field.
 *
 * Callers must not also provide either deduction in annualSettlementAmounts.
 */
export function reconcileAnnualPayrollSettlementWithEmployeeReliefs2026({
  employeeTaxReliefs,
  annualSettlementAmounts
}) {
  if (!employeeTaxReliefs || employeeTaxReliefs.taxYear !== 2026 ||
      !employeeTaxReliefs.employmentDeduction ||
      !employeeTaxReliefs.additionalEmploymentDeduction) {
    throw new TypeError("Detrazioni lavoro 2026 non valide o non verificate");
  }
  if (!annualSettlementAmounts || typeof annualSettlementAmounts !== "object" ||
      Array.isArray(annualSettlementAmounts)) {
    throw new TypeError("Importi annuali di conguaglio obbligatori");
  }
  if (Object.hasOwn(annualSettlementAmounts, "employeeWorkTaxDeduction") ||
      Object.hasOwn(annualSettlementAmounts, "additionalEmployeeTaxDeduction")) {
    throw new TypeError("Non inserire manualmente le detrazioni: vengono trasferite dal calcolo fiscale 2026");
  }

  const ordinary = amount(
    employeeTaxReliefs.employmentDeduction.proratedAmount,
    "Detrazione lavoro 2026"
  );
  const additional = amount(
    employeeTaxReliefs.additionalEmploymentDeduction.proratedAmount,
    "Ulteriore detrazione lavoro 2026"
  );
  const declaredTotal = amount(
    employeeTaxReliefs.totalEmployeeTaxDeductions,
    "Totale detrazioni lavoro 2026"
  );
  if (EURO(ordinary + additional) !== EURO(declaredTotal)) {
    throw new TypeError("Totale detrazioni non coerente: possibile doppio conteggio o dato incompleto");
  }

  const reconciliation = reconcileAnnualPayrollSettlement2026({
    ...annualSettlementAmounts,
    employeeWorkTaxDeduction: ordinary,
    additionalEmployeeTaxDeduction: additional
  });
  return {
    ...reconciliation,
    appliedEmployeeTaxReliefs: {
      ordinaryDeductionIncludingAny65EuroIncrease: EURO(ordinary),
      additionalEmploymentDeduction: EURO(additional),
      total: EURO(declaredTotal),
      includes65EuroIncrease: employeeTaxReliefs.employmentDeduction.includes65EuroIncrease === true
    },
    deductionIntegrationStatus: "reviewed-reliefs-applied-once"
  };
}
