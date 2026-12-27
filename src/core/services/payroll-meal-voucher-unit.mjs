const parseMoney = value => {
  if (value === null || value === undefined || value === "") return null;
  const raw = String(value).trim().replace(/[€\\s\\u00a0]/g, "").replace(/EUR/gi, "");
  if (!raw) return null;
  const normalized = raw.includes(",")
    ? raw.replace(/\\./g, "").replace(",", ".")
    : /^[-+]?\\d{1,3}(?:\\.\\d{3})+$/.test(raw) ? raw.replace(/\\./g, "") : raw;
  const number = Number(normalized);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : null;
};

/**
 * Extracts a single meal-voucher unit value only when the printed unit rate,
 * quantity and monthly benefit total reconcile. Never treats the monthly
 * total as the value of one voucher.
 */
export function extractPayrollMealVoucherUnit(items) {
  const rows = (Array.isArray(items) ? items : []).filter(item => /\\bbuoni\\s+pasto\\b/i.test(String(item?.label || "")));
  if (!rows.length) return { value: null, evidence: null, reason: "Voce buoni pasto non rilevata." };
  const reconciled = rows.map(item => {
    const unit = parseMoney(item.base);
    const quantity = parseMoney(item.quantity);
    const total = parseMoney(item.benefit);
    if (!(unit > 0) || !(quantity > 0) || !(total >= 0)) return null;
    const calculated = Math.round(unit * quantity * 100) / 100;
    if (Math.abs(calculated - total) > 0.02) return null;
    return { unit, quantity, total };
  });
  if (reconciled.some(item => item === null)) {
    return { value: null, evidence: null, reason: "Tariffa, quantità e totale dei buoni pasto non sono tutti leggibili o coerenti." };
  }
  const rates = [...new Set(reconciled.map(item => item.unit.toFixed(2)))];
  if (rates.length !== 1) return { value: null, evidence: null, reason: "Nel cedolino sono presenti valori unitari diversi: serve una verifica." };
  const value = Number(rates[0]);
  const evidence = reconciled.map(item =>
    value.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " € × " +
    item.quantity.toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + " = " +
    item.total.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €"
  ).join("; ");
  return { value, evidence, reason: null };
}
