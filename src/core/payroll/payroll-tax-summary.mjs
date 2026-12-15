/**
 * Classifies withholding lines already read from an official payslip.
 * This is a ledger summary, not a tax calculator: it never estimates tax due.
 */
const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function classify(item) {
  const code = String(item?.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const label = normalize(item?.label);
  if (/F09110/.test(code) || /addizionale regionale/.test(label)) return "regional";
  if (/F09130|F09134|F09140/.test(code) || /addizionale comunale/.test(label)) return "municipal";
  if (/addizionale provinciale/.test(label)) return "provincial";
  if (/\birpef\b|imposta sul reddito/.test(label)) return "irpef";
  if (/\binps\b|contributi previdenziali|contributo previdenziale/.test(label)) return "inps";
  return "other";
}

const euro = value => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};

/**
 * @param {Array<{code?:string,label?:string,withholding?:number|string}>} lines
 * @returns grouped official deductions in euro, preserving source lines.
 */
export function summarizePayrollWithholdings(lines = []) {
  if (!Array.isArray(lines)) throw new TypeError("lines must be an array");
  const groups = Object.fromEntries(["inps","irpef","regional","municipal","provincial","other"].map(key => [key, { cents: 0, count: 0, lines: [] }]));
  for (const item of lines) {
    if (!item || typeof item !== "object") continue;
    const cents = euro(item.withholding);
    if (cents === null || cents <= 0) continue;
    const key = classify(item);
    groups[key].cents += cents;
    groups[key].count++;
    groups[key].lines.push({ code: String(item.code || ""), label: String(item.label || ""), amount: cents / 100 });
  }
  const result = {};
  for (const [key, group] of Object.entries(groups)) {
    result[key] = { total: group.cents / 100, count: group.count, lines: group.lines };
  }
  result.totalClassified = Object.values(groups).reduce((sum, group) => sum + group.cents, 0) / 100;
  result.note = "Somma delle sole trattenute positive lette nelle righe di dettaglio del cedolino. Non calcola IRPEF o contributi dovuti e non sostituisce il totale ufficiale.";
  return result;
}
