function requiredText(value, label) {
  const result = String(value ?? "").trim();
  if (!result) throw new TypeError(label + " obbligatorio");
  return result;
}

function nonNegative(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new TypeError(label + " deve essere un valore non negativo esplicito");
  }
  return number;
}

const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Calculates the INAIL premium only from the actual PAT applied rate and
 * the reviewed remuneration subject to INAIL. No generic sector rate,
 * tariff code, minimum remuneration or discount is inferred.
 *
 * The applied rate must be the final per-thousand rate communicated for the
 * PAT and period, including applicable oscillations/discounts already applied.
 */
export function calculateInailPremium2026({
  referenceDate,
  payrollPeriodId,
  patReference,
  tariffManagement,
  tariffItemCode,
  remunerationSubjectToInail,
  appliedRatePerThousand,
  rateValidFrom,
  rateValidTo = null,
  source,
  rulesVerified,
  remunerationBaseReviewed,
  rateReviewed
}) {
  const date = requiredText(referenceDate, "Data di riferimento INAIL");
  if (!/^2026-\\d{2}-\\d{2}$/.test(date)) {
    throw new TypeError("Il calcolo INAIL 2026 accetta date dal 2026");
  }
  const periodId = requiredText(payrollPeriodId, "Identificativo periodo paga");
  if (!/^2026-(0[1-9]|1[0-2])$/.test(periodId) || !date.startsWith(periodId)) {
    throw new TypeError("Il periodo INAIL deve coincidere con il mese della data di riferimento");
  }
  const pat = requiredText(patReference, "Riferimento PAT");
  const management = requiredText(tariffManagement, "Gestione tariffaria INAIL");
  const tariffCode = requiredText(tariffItemCode, "Voce tariffaria INAIL");
  const from = requiredText(rateValidFrom, "Decorrenza del tasso INAIL");
  if (!/^2026-\\d{2}-\\d{2}$/.test(from) || from > date) {
    throw new TypeError("Decorrenza del tasso INAIL non valida per la data indicata");
  }
  if (rateValidTo !== null && String(rateValidTo) < date) {
    throw new TypeError("Il tasso INAIL risulta scaduto alla data indicata");
  }
  const citation = requiredText(source, "Fonte ufficiale del tasso INAIL");
  if (rulesVerified !== true || remunerationBaseReviewed !== true || rateReviewed !== true) {
    throw new TypeError("Occorre confermare la verifica di imponibile, tasso e fonte INAIL");
  }
  const base = nonNegative(remunerationSubjectToInail, "Retribuzione imponibile INAIL");
  const rate = nonNegative(appliedRatePerThousand, "Tasso INAIL applicato per mille");
  if (rate > 1000) throw new TypeError("Tasso INAIL per mille non plausibile: verificare l'unità di misura");
  const premium = EURO(base * rate / 1000);

  return {
    taxYear: 2026,
    referenceDate: date,
    payrollPeriodId: periodId,
    patReference: pat,
    tariffManagement: management,
    tariffItemCode: tariffCode,
    remunerationSubjectToInail: EURO(base),
    appliedRatePerThousand: rate,
    rateValidFrom: from,
    rateValidTo,
    premiumAmount: premium,
    costItem: {
      code: "INAIL-" + periodId + "-" + tariffCode,
      type: "inail",
      label: "Premio INAIL - " + management + " - voce " + tariffCode,
      amount: premium,
      source: citation,
      rulesVerified: true
    },
    status: "calculated-from-reviewed-pat-rate-and-remuneration",
    note: "Calcolo aritmetico sul tasso applicato della PAT e sulla retribuzione imponibile INAIL già verificati. Non determina la classificazione tariffaria, i minimali, le agevolazioni, le oscillazioni o il tasso applicabile: questi dati devono provenire dalla comunicazione INAIL della PAT. Verificare che il tasso sia espresso in per mille e che la base riguardi lo stesso periodo."
  };
}
