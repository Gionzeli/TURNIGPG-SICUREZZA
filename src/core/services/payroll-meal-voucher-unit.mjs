const parseMoney = value => {
 if (value === null || value === undefined || value === "") return null;
 const raw = String(value).trim().replace(/[€\s\u00a0]/g, "").replace(/EUR/gi, "");
 if (!raw) return null;
 const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : /^[-+]?\d{1,3}(?:\.\d{3})+$/.test(raw) ? raw.replace(/\./g, "") : raw;
 const n = Number(normalized);
 return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};
const voucherRow = item => /\bbuon[oi]\s+pasto\b/i.test(String(item?.label || "")) || String(item?.code || "").replace(/^0+/, "") === "7995";
export function extractPayrollMealVoucherUnit(items) {
 const rows = (Array.isArray(items) ? items : []).filter(voucherRow);
 if (!rows.length) return { value: null, evidence: null, reason: "Voce buono pasto (anche codice 007995) non rilevata." };
 const values = rows.map(item => {
  const unit = parseMoney(item.base), quantity = parseMoney(item.quantity), total = parseMoney(item.benefit);
  if (!(unit > 0) || !(quantity > 0) || !(total >= 0)) return null;
  return Math.abs(Math.round(unit * quantity * 100) / 100 - total) <= 0.02 ? { unit, quantity, total } : null;
 });
 if (values.some(x => x === null)) return { value: null, evidence: null, reason: "Tariffa, quantità e totale dei buoni pasto non sono tutti leggibili o coerenti." };
 const rates = [...new Set(values.map(x => x.unit.toFixed(2)))];
 if (rates.length !== 1) return { value: null, evidence: null, reason: "Nel cedolino sono presenti valori unitari diversi: serve una verifica." };
 const value = Number(rates[0]);
 const evidence = values.map(x => value.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " € × " + x.quantity + " = " + x.total.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €").join("; ");
 return { value, evidence, reason: null };
}
function normalizePayrollMonth(value) {
 const raw = String(value || "").trim().toUpperCase();
 if (/^\d{4}-\d{2}$/.test(raw)) return raw;
 const match = raw.match(/^(GENNAIO|FEBBRAIO|MARZO|APRILE|MAGGIO|GIUGNO|LUGLIO|AGOSTO|SETTEMBRE|OTTOBRE|NOVEMBRE|DICEMBRE)\s+(20\d{2})$/);
 if (!match) return "";
 const months = { GENNAIO: "01", FEBBRAIO: "02", MARZO: "03", APRILE: "04", MAGGIO: "05", GIUGNO: "06", LUGLIO: "07", AGOSTO: "08", SETTEMBRE: "09", OTTOBRE: "10", NOVEMBRE: "11", DICEMBRE: "12" };
 return match[2] + "-" + months[match[1]];
}
function addMonthsClamped(iso, months) {
 const p = String(iso || "").split("-").map(Number);
 if (p.length !== 3 || p.some(x => !x)) return null;
 const m = p[1] - 1 + months, y = p[0] + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
 const last = new Date(Date.UTC(y, mm + 1, 0)).getUTCDate();
 return new Date(Date.UTC(y, mm, Math.min(p[2], last))).toISOString().slice(0, 10);
}
/** Compare the printed rate with the documented GPG contract; never computes the post-18-month transition. */
export function evaluatePayrollMealVoucherRule(items, profile = {}, payrollMonth = "") {
 const actual = extractPayrollMealVoucherUnit(items);
 if (actual.value === null) return { ...actual, status: "da_verificare", expected: null, message: actual.reason };
 const section = String(profile?.section || "").toLowerCase();
 if (profile?.ccnl !== "HV17" || !(section === "vigilanza_armata" || section.includes("vigilanza privata"))) return { ...actual, status: "da_verificare", expected: null, message: "Inquadramento HV17 GPG non documentato nel profilo." };
 const evidence = (Array.isArray(items) ? items : []).filter(voucherRow).map(x => [x.label, x.original_text, x.evidence].join(" ")).join(" ");
 const territory = profile.mealVoucherTerritory || (/\bCIT\s*BARI[\s-]*BAT\b/i.test(evidence) ? "cip_bari_bat" : "");
 if (territory === "cip_bari_bat") {
  const hire = String(profile.mealVoucherHireDate || profile.employmentStartDate || "");
  const competenceMonth = normalizePayrollMonth(payrollMonth);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hire) || !/^\d{4}-\d{2}$/.test(competenceMonth)) return { ...actual, status: "da_verificare", expected: 2, message: "CIP Bari-BAT individuato: serve la data della prima assunzione e la competenza per verificare l'art. 16." };
  const anniversary = addMonthsClamped(hire, 18);
  const [year, month] = competenceMonth.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  if (monthEnd < anniversary) return { ...actual, expected: 2, status: actual.value === 2 ? "conforme" : "non_conforme", message: actual.value === 2 ? "Art. 16 CIP Bari-BAT: 2,00 € per buono, entro i primi 18 mesi." : "Art. 16 CIP Bari-BAT: attesi 2,00 € per buono; tariffa letta diversa." };
  return { ...actual, expected: null, status: "da_verificare", message: "Superamento o sovrapposizione del 18° mese: passaggio contrattuale da verificare. Nessuna transizione automatica applicata." };
 }
 if (territory === "old_gpg_529") return { ...actual, expected: 5.29, status: actual.value === 5.29 ? "conforme" : "non_conforme", message: actual.value === 5.29 ? "Profilo GPG con trattamento nazionale/precedente documentato: 5,29 € coerenti." : "Per il profilo selezionato è atteso il riferimento di 5,29 €; tariffa letta diversa." };
 return { ...actual, status: "da_verificare", expected: null, message: "Territorio/accordo applicabile non identificato: selezionare il trattamento documentato nel profilo." };
}
