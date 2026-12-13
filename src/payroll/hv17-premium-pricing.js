function finitePositive(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new TypeError(label + " non valido");
  return number;
}

function money(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Prices already-resolved HV17 premium candidates only when the corresponding
 * base rate and quantity are explicit. Returns the premium increment, not the
 * underlying ordinary wage. Overlapping candidates are never totalled here.
 *
 * quantities: { [candidateCode]: hours | attendances | events }
 */
export function priceHv17PremiumCandidates({
  candidates,
  hourlyBaseRate = null,
  dailyBaseRate = null,
  quantities = {},
  cumulationConfirmed = false
}) {
  if (!Array.isArray(candidates)) throw new TypeError("Elenco maggiorazioni obbligatorio");
  if (typeof cumulationConfirmed !== "boolean") throw new TypeError("Conferma cumulo non valida");
  if (!quantities || typeof quantities !== "object" || Array.isArray(quantities)) {
    throw new TypeError("Quantità delle maggiorazioni non valide");
  }
  const hourly = hourlyBaseRate === null ? null : finitePositive(hourlyBaseRate, "Paga oraria base");
  const daily = dailyBaseRate === null ? null : finitePositive(dailyBaseRate, "Paga giornaliera base");
  const priced = candidates.map(candidate => {
    const code = String(candidate?.code ?? "");
    const rule = candidate ?? {};
    const quantityValue = quantities[code];
    const quantity = quantityValue === undefined ? null : finitePositive(quantityValue, "Quantità " + code);
    let base = null;
    let rate = null;
    let unit = null;
    let reason = null;

    if (rule.manualReview || !code) {
      reason = "Regola non determinata: revisione manuale.";
    } else if (quantity === null) {
      reason = "Quantità non fornita: importo non calcolato.";
    } else if (Number.isFinite(rule.percent)) {
      if (hourly === null) reason = "Paga oraria base non fornita.";
      else {
        base = money(hourly * quantity);
        rate = rule.percent;
        unit = "hours";
      }
    } else if (Number.isFinite(rule.percentOfDailyPay)) {
      if (daily === null) reason = "Paga giornaliera base non fornita.";
      else {
        base = money(daily * quantity);
        rate = rule.percentOfDailyPay;
        unit = "events";
      }
    } else if (Number.isFinite(rule.amount) && rule.unit === "EUR/hour") {
      base = money(rule.amount * quantity);
      rate = null;
      unit = "hours";
    } else if (Number.isFinite(rule.amount) && rule.unit === "EUR/attendance") {
      base = money(rule.amount * quantity);
      rate = null;
      unit = "attendances";
    } else {
      reason = "Unità o regola non supportata: revisione manuale.";
    }

    return {
      code,
      quantity,
      unit,
      ratePercent: rate,
      premiumAmount: base === null ? null : rate === null ? base : money(base * rate / 100),
      status: base === null ? "manual-review" : "priced",
      reason
    };
  });

  const manualReview = priced.some(item => item.status !== "priced");
  const pricedCount = priced.filter(item => item.status === "priced").length;
  const cumulationReview = priced.length > 1 && !cumulationConfirmed;
  const totalAvailable = !manualReview && !cumulationReview;
  return {
    items: priced,
    pricedCount,
    manualReviewCount: priced.length - pricedCount,
    totalPremiumAmount: totalAvailable ? money(priced.reduce((sum, item) => sum + item.premiumAmount, 0)) : null,
    totalStatus: manualReview ? "incomplete" : cumulationReview ? "requires-cumulation-review" : "calculated",
    cumulationConfirmed,
    premiumsSummed: totalAvailable,
    note: "Gli importi sono incrementi di maggiorazione, non includono la paga base. Il totale resta nullo se manca una quantità/base oppure se più maggiorazioni richiedono conferma esplicita del cumulo. La conferma deve derivare dalla regola contrattuale applicabile, non da una supposizione."
  };
}
