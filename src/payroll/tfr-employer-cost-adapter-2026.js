function requiredText(value, label) {
  const result = String(value ?? "").trim();
  if (!result) throw new TypeError(label + " obbligatoria");
  return result;
}

function amount(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new TypeError(label + " deve essere un importo non negativo esplicito");
  }
  return Math.round((number + Number.EPSILON) * 100) / 100;
}

/**
 * Converts reviewed TFR calculator outputs into cost-ledger rows.
 * Review confirmations and legal/ISTAT sources are mandatory: the adapter
 * does not decide which remuneration is useful for TFR or which coefficient
 * applies to the period.
 */
export function buildTfrEmployerCostItems2026({
  accrualResult,
  accrualReviewed,
  accrualSource,
  revaluationResult = null,
  revaluationReviewed = false,
  revaluationSource = null
}) {
  if (!accrualResult || typeof accrualResult !== "object" ||
      accrualResult.method !== "retribuzione_utile_diviso_13_5_meno_IVS_0_50_se_dovuto") {
    throw new TypeError("Risultato di maturazione TFR non riconosciuto");
  }
  if (accrualReviewed !== true || accrualResult.requiresUsefulRemunerationReview !== true) {
    throw new TypeError("Confermare la verifica della retribuzione utile TFR");
  }
  const accrualCitation = requiredText(accrualSource, "Fonte della quota TFR");
  const items = [{
    code: "TFR_ACCRUAL",
    type: "tfr_accrual",
    label: "Quota TFR maturata nel periodo",
    amount: amount(accrualResult.accruedTfrQuota, "Quota TFR maturata"),
    source: accrualCitation,
    rulesVerified: true
  }];

  if (revaluationResult !== null) {
    if (!revaluationResult || typeof revaluationResult !== "object" ||
        revaluationResult.coefficientSourceRequired !== true) {
      throw new TypeError("Risultato rivalutazione TFR non riconosciuto");
    }
    if (revaluationReviewed !== true) {
      throw new TypeError("Confermare la verifica del coefficiente di rivalutazione TFR");
    }
    const revaluationCitation = requiredText(revaluationSource, "Fonte del coefficiente di rivalutazione TFR");
    items.push({
      code: "TFR_REVALUATION",
      type: "tfr_revaluation",
      label: "Rivalutazione netta del fondo TFR",
      amount: amount(revaluationResult.netRevaluation, "Rivalutazione netta TFR"),
      source: revaluationCitation,
      rulesVerified: true
    });
  }

  return {
    items,
    status: "reviewed-tfr-cost-items",
    note: "Importi trasferiti dal calcolatore TFR dopo conferma delle basi e delle fonti. La rivalutazione riguarda il fondo pregresso, non la quota TFR maturata nell'anno."
  };
}
