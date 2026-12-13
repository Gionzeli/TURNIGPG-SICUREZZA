const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

function amount(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new TypeError(label + " non valido");
  return number;
}

function integerRange(value, min, max, label) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw new TypeError(label + " non valido");
  return number;
}

/**
 * Estimates the current-period TFR accrual from explicitly supplied useful
 * remuneration. The 0.50% IVS adjustment is applied only when the caller
 * confirms that it is due and supplies its contribution base.
 */
export function calculateItalianTfrAccrual({
  usefulRemuneration,
  monthsAccrued = 12,
  ivsContributionDue = null,
  ivsContributionBase = null
}) {
  const remuneration = amount(usefulRemuneration, "Retribuzione utile TFR");
  const months = integerRange(monthsAccrued, 0, 12, "Mesi maturati");
  if (typeof ivsContributionDue !== "boolean") {
    throw new TypeError("Confermare se il contributo IVS dello 0,50% è dovuto");
  }
  let ivs = 0;
  if (ivsContributionDue) {
    if (ivsContributionBase === null || ivsContributionBase === undefined) {
      throw new TypeError("Imponibile IVS per lo 0,50% obbligatorio");
    }
    ivs = amount(ivsContributionBase, "Imponibile IVS") * 0.005;
  }
  const grossQuota = remuneration / 13.5 * months / 12;
  const contribution = ivs * months / 12;
  const netQuota = Math.max(0, grossQuota - contribution);
  return {
    usefulRemuneration: EURO(remuneration),
    monthsAccrued: months,
    grossQuotaBeforeIvs: EURO(grossQuota),
    ivsAdjustment: EURO(contribution),
    accruedTfrQuota: EURO(netQuota),
    method: "retribuzione_utile_diviso_13_5_meno_IVS_0_50_se_dovuto",
    requiresUsefulRemunerationReview: true,
    note: "La retribuzione utile va determinata secondo art. 2120 c.c. e CCNL/accordi applicabili. Non comprende automaticamente tutte le voci del cedolino."
  };
}

/**
 * Revalues an explicitly stated opening TFR fund using the official coefficient
 * supplied by the caller. The coefficient is expressed as a percentage.
 * Current-year accrual is not revalued by this function.
 */
export function calculateItalianTfrRevaluation({
  openingFund,
  revaluationCoefficientPercent,
  substituteTaxRatePercent = 17
}) {
  const fund = amount(openingFund, "Fondo TFR iniziale");
  const coefficient = amount(revaluationCoefficientPercent, "Coefficiente di rivalutazione");
  const taxRate = amount(substituteTaxRatePercent, "Aliquota imposta sostitutiva");
  if (taxRate > 100) throw new TypeError("Aliquota imposta sostitutiva non valida");
  const grossRevaluation = EURO(fund * coefficient / 100);
  const substituteTax = EURO(grossRevaluation * taxRate / 100);
  return {
    openingFund: EURO(fund),
    revaluationCoefficientPercent: coefficient,
    grossRevaluation,
    substituteTaxRatePercent: taxRate,
    substituteTax,
    netRevaluation: EURO(grossRevaluation - substituteTax),
    closingFundBeforeNewAccrual: EURO(fund + grossRevaluation - substituteTax),
    coefficientSourceRequired: true,
    finalTfrTaxCalculated: false,
    note: "Usare il coefficiente ISTAT/MEF del periodo corretto. La tassazione separata sulla liquidazione finale non è calcolata."
  };
}

/**
 * Combines an opening balance, net current accrual and net revaluation only
 * when all three are explicitly available. Advance payments and transfers
 * must be supplied as explicit reductions.
 */
export function reconcileItalianTfrFund({
  openingFund,
  accruedQuota,
  netRevaluation,
  advancesPaid = 0,
  transfersOut = 0
}) {
  const opening = amount(openingFund, "Fondo iniziale");
  const accrual = amount(accruedQuota, "Quota maturata");
  const revaluation = amount(netRevaluation, "Rivalutazione netta");
  const advances = amount(advancesPaid, "Anticipazioni");
  const transfers = amount(transfersOut, "Trasferimenti in uscita");
  const closing = opening + accrual + revaluation - advances - transfers;
  if (closing < -0.005) throw new RangeError("Riduzioni superiori al fondo disponibile: verificare i dati");
  return {
    openingFund: EURO(opening),
    accruedQuota: EURO(accrual),
    netRevaluation: EURO(revaluation),
    advancesPaid: EURO(advances),
    transfersOut: EURO(transfers),
    closingFund: EURO(Math.max(0, closing)),
    finalTfrTaxCalculated: false,
    destinationVerified: false,
    note: "Saldo contabile indicativo: verificare anticipazioni, destinazione a fondo pensione/Fondo Tesoreria, periodi e voci utili."
  };
}
