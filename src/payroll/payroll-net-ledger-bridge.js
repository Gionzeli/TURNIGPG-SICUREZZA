const NET_FIELDS = [
  "grossCashCompetences",
  "nonTaxableReimbursements",
  "employeeSocialContributions",
  "irpefWithheld",
  "regionalAddizionaleWithheld",
  "municipalAddizionaleWithheld",
  "substituteTaxesWithheld",
  "otherWithholdings",
  "otherCredits",
  "advancesAlreadyPaid"
];

const EXPECTED_CATEGORIES = {
  grossCashCompetences: ["competence"],
  nonTaxableReimbursements: ["benefit"],
  employeeSocialContributions: ["employee-social-contribution"],
  irpefWithheld: ["withholding"],
  regionalAddizionaleWithheld: ["withholding"],
  municipalAddizionaleWithheld: ["withholding"],
  substituteTaxesWithheld: ["withholding", "tax"],
  otherWithholdings: ["withholding"],
  otherCredits: ["benefit"],
  advancesAlreadyPaid: ["withholding"]
};

const EXCLUDABLE_CATEGORIES = new Set([
  "tax-base", "tax-deduction", "employer-contribution",
  "social-contribution-review", "informational", "rounding"
]);

function euroCents(value) {
  return Math.round((value + Number.EPSILON) * 100);
}

/**
 * Strict adapter from the classified ledger to the arithmetic net calculator.
 * Every payroll role must be explicitly assigned to exactly one net field or
 * explicitly excluded. Deductions are normalized to positive amounts because
 * payroll readers may preserve their printed accounting sign.
 */
export function buildMonthlyNetInputFromLedger(
  ledger,
  { roleMap, excludedRoles = [], benefitTreatmentByRole = {}, allPayrollRowsReviewed = false, duplicatesResolved = false } = {}
) {
  if (!ledger || !Array.isArray(ledger.rows) || !Array.isArray(ledger.duplicateGroups)) {
    throw new TypeError("Registro contabile non valido");
  }
  if (!roleMap || typeof roleMap !== "object" || Array.isArray(roleMap)) {
    throw new TypeError("Mappatura esplicita delle causali richiesta");
  }
  if (!Array.isArray(excludedRoles) || excludedRoles.some(role => typeof role !== "string" || !role.trim())) {
    throw new TypeError("Elenco causali escluse non valido");
  }
  if (!benefitTreatmentByRole || typeof benefitTreatmentByRole !== "object" || Array.isArray(benefitTreatmentByRole)) {
    throw new TypeError("Trattamento esplicito delle voci benefit richiesto");
  }
  if (typeof allPayrollRowsReviewed !== "boolean" || typeof duplicatesResolved !== "boolean") {
    throw new TypeError("Conferme di verifica obbligatorie");
  }

  const assigned = new Map();
  for (const field of NET_FIELDS) {
    const roles = roleMap[field];
    if (!Array.isArray(roles)) throw new TypeError("Mappatura mancante per " + field);
    for (const role of roles) {
      if (typeof role !== "string" || !role.trim() || assigned.has(role)) {
        throw new TypeError("Causale vuota o assegnata più volte: " + String(role));
      }
      assigned.set(role, field);
    }
  }
  for (const role of excludedRoles) {
    if (assigned.has(role)) throw new TypeError("Causale assegnata e contemporaneamente esclusa: " + role);
    assigned.set(role, "excluded");
  }

  const unresolved = [];
  if (!allPayrollRowsReviewed) unresolved.push("Le voci del cedolino non sono tutte verificate");
  if (!duplicatesResolved || ledger.duplicateGroups.length) unresolved.push("I duplicati non sono confermati come risolti");
  if (ledger.rows.some(row => row.duplicateCandidate)) unresolved.push("Sono presenti righe candidate duplicate");
  if (ledger.rows.some(row => row.amountParseStatus !== "parsed" || row.amount === null)) {
    unresolved.push("Sono presenti importi non leggibili o non disponibili");
  }

  const totals = Object.fromEntries(NET_FIELDS.map(field => [field, 0]));
  const seenRoles = new Set();
  for (const row of ledger.rows) {
    if (!row.role || row.category === "unclassified") {
      unresolved.push("Esistono voci senza causale o categoria contabile verificata");
      continue;
    }
    const field = assigned.get(row.role);
    if (!field) {
      unresolved.push("Causale non mappata: " + row.role);
      continue;
    }
    if (seenRoles.has(row.role) && !roleMap[field]?.includes(row.role)) {
      unresolved.push("Causale ambigua: " + row.role);
      continue;
    }
    seenRoles.add(row.role);

    if (row.category === "benefit") {
      const treatment = benefitTreatmentByRole[row.role];
      const expectedTreatment = field === "nonTaxableReimbursements" ? "non-taxable-reimbursement"
        : field === "otherCredits" ? "cash-credit"
          : field === "excluded" ? "non-cash-benefit" : null;
      if (!expectedTreatment || treatment !== expectedTreatment) {
        unresolved.push("Trattamento economico/fiscale del benefit non verificato per " + row.role);
        continue;
      }
    }
    if (field === "excluded") {
      if (!EXCLUDABLE_CATEGORIES.has(row.category) &&
          !(row.category === "benefit" && benefitTreatmentByRole[row.role] === "non-cash-benefit")) {
        unresolved.push("Causale esclusa con categoria monetaria non ammessa: " + row.role);
      }
      continue;
    }
    if (!EXPECTED_CATEGORIES[field].includes(row.category)) {
      unresolved.push("Categoria contabile incompatibile per " + row.role + " (" + field + ")");
      continue;
    }
    const amount = Number(row.amount);
    if (!Number.isFinite(amount)) {
      unresolved.push("Importo non valido per " + row.role);
      continue;
    }
    if (field === "grossCashCompetences" || field === "nonTaxableReimbursements" || field === "otherCredits") {
      if (amount < 0) {
        unresolved.push("Importo negativo non ammesso per " + row.role);
        continue;
      }
      totals[field] += euroCents(amount);
    } else {
      totals[field] += euroCents(Math.abs(amount));
    }
  }

  for (const [field, roles] of Object.entries(roleMap)) {
    if (!NET_FIELDS.includes(field)) unresolved.push("Campo di mappatura non riconosciuto: " + field);
    if (Array.isArray(roles)) {
      for (const role of roles) if (!seenRoles.has(role)) unresolved.push("Causale mappata ma non presente nel cedolino: " + role);
    }
  }
  for (const role of excludedRoles) {
    if (!seenRoles.has(role)) unresolved.push("Causale esclusa ma non presente nel cedolino: " + role);
  }

  const input = Object.fromEntries(NET_FIELDS.map(field => [field, totals[field] / 100]));
  input.allPayrollRowsReviewed = allPayrollRowsReviewed;
  input.duplicatesResolved = duplicatesResolved && ledger.duplicateGroups.length === 0;
  return {
    input: unresolved.length ? null : input,
    status: unresolved.length ? "review-required" : "ready-for-net-calculation",
    unresolved: [...new Set(unresolved)],
    mappedRoles: [...assigned.keys()],
    note: "Bridge contabile prudenziale: ogni causale deve essere mappata esplicitamente; le trattenute con segno contabile negativo sono convertite in importi positivi per il calcolo del netto. I benefit richiedono anche una classificazione esplicita come rimborso non imponibile, credito monetario o benefit non monetario; in assenza di prova restano bloccati."
  };
}


const SECURPOL_NET_ROLE_POLICY = {
  "ordinary-pay": ["grossCashCompetences"],
  "vacation-paid": ["grossCashCompetences"],
  "overtime-30": ["grossCashCompetences"],
  "sunday-work-allowance": ["grossCashCompetences"],
  "weekly-rest-not-recovered-40": ["grossCashCompetences"],
  "fixed-day-post-allowance": ["grossCashCompetences"],
  "night-work-allowance-snpf": ["grossCashCompetences"],
  "ivs-employee-contribution": ["employeeSocialContributions"],
  "net-irpef-withheld": ["irpefWithheld"],
  "regional-additional-tax": ["regionalAddizionaleWithheld"],
  "municipal-additional-tax": ["municipalAddizionaleWithheld"],
  "substitute-tax": ["substituteTaxesWithheld"],
  "salary-assignment": ["otherWithholdings"],
  "union-dues": ["otherWithholdings"]
};

const SECURPOL_EXCLUDED_ROLE_POLICY = new Set([
  "coasco-figurative", "employer-health-fund", "fis-contribution",
  "cigs-contribution", "coasco-contribution-review", "income-taxable-base",
  "gross-irpef", "employee-tax-deduction", "additional-tax-deduction",
  "substitute-tax-base"
]);

/**
 * Creates a review proposal only for the exact Securpol/Zucchetti roles
 * already recognized by the reader. It never silently classifies benefits,
 * unknown roles, or G4 rows. Caller must still inspect all rows and explicitly
 * confirm review and duplicate resolution before calculation.
 */
export function proposeSecurpolNetLedgerReview(ledger) {
  if (!ledger || !Array.isArray(ledger.rows)) {
    throw new TypeError("Registro contabile non valido");
  }
  const roleMap = Object.fromEntries(NET_FIELDS.map(field => [field, []]));
  const excludedRoles = [];
  const unresolvedRoles = [];
  for (const row of ledger.rows) {
    if (!row.role || row.category === "unclassified") {
      unresolvedRoles.push({ code: row.code, label: row.label, reason: "Causale non riconosciuta" });
      continue;
    }
    const fields = SECURPOL_NET_ROLE_POLICY[row.role];
    if (fields) {
      if (fields.length !== 1) {
        unresolvedRoles.push({ code: row.code, label: row.label, role: row.role, reason: "Mappatura non univoca" });
        continue;
      }
      roleMap[fields[0]].push(row.role);
      continue;
    }
    if (SECURPOL_EXCLUDED_ROLE_POLICY.has(row.role)) {
      excludedRoles.push(row.role);
      continue;
    }
    unresolvedRoles.push({ code: row.code, label: row.label, role: row.role, reason: "Ruolo non incluso nella politica prudenziale Securpol" });
  }
  for (const field of NET_FIELDS) roleMap[field] = [...new Set(roleMap[field])];
  return {
    roleMap,
    excludedRoles: [...new Set(excludedRoles)],
    benefitTreatmentByRole: {},
    unresolvedRoles,
    status: unresolvedRoles.length ? "review-required" : "proposal-ready-for-human-review",
    note: "Proposta per il solo layout Securpol/Zucchetti e per i ruoli esatti riconosciuti. Non è un calcolo automatico: verificare tutte le righe, soprattutto i benefit, e confermare manualmente prima di calcolare."
  };
}


const G4_NET_ROLE_POLICY = {
  "ordinary-pay-days": ["grossCashCompetences"],
  "sunday-holiday-premium-50": ["grossCashCompetences"],
  "sunday-premium-15": ["grossCashCompetences"],
  "night-overtime-35": ["grossCashCompetences"],
  "sixth-day-allowance": ["grossCashCompetences"],
  "overtime-25": ["grossCashCompetences"],
  "regional-additional-tax-prior-year": ["regionalAddizionaleWithheld"],
  "municipal-additional-tax-prior-year": ["municipalAddizionaleWithheld"],
  "substitute-tax-5": ["substituteTaxesWithheld"]
};

const G4_EXCLUDED_ROLE_POLICY = new Set([
  "fourteenth-month-accrual", "monthly-tfr-accrual",
  "substitute-tax-increase-base", "substitute-taxable-base-5",
  "fasiv-employer-contribution"
]);

/**
 * Conservative proposal for the exact G4 sample layout. Accrued 14th-month
 * and TFR amounts are informational, not cash paid in the current net.
 * Statutory additional sums/benefits remain unresolved pending proof of their
 * actual cash and tax treatment. Unknown roles always block readiness.
 */
export function proposeG4NetLedgerReview(ledger) {
  if (!ledger || !Array.isArray(ledger.rows)) {
    throw new TypeError("Registro contabile non valido");
  }
  const roleMap = Object.fromEntries(NET_FIELDS.map(field => [field, []]));
  const excludedRoles = [];
  const unresolvedRoles = [];
  for (const row of ledger.rows) {
    if (!row.role || row.category === "unclassified") {
      unresolvedRoles.push({ code: row.code, label: row.label, reason: "Causale non riconosciuta" });
      continue;
    }
    const fields = G4_NET_ROLE_POLICY[row.role];
    if (fields) {
      if (fields.length !== 1) {
        unresolvedRoles.push({ code: row.code, label: row.label, role: row.role, reason: "Mappatura non univoca" });
        continue;
      }
      roleMap[fields[0]].push(row.role);
      continue;
    }
    if (G4_EXCLUDED_ROLE_POLICY.has(row.role)) {
      excludedRoles.push(row.role);
      continue;
    }
    unresolvedRoles.push({ code: row.code, label: row.label, role: row.role, reason: "Ruolo G4 non incluso nella politica prudenziale" });
  }
  for (const field of NET_FIELDS) roleMap[field] = [...new Set(roleMap[field])];
  return {
    roleMap,
    excludedRoles: [...new Set(excludedRoles)],
    benefitTreatmentByRole: {},
    unresolvedRoles,
    status: unresolvedRoles.length ? "review-required" : "proposal-ready-for-human-review",
    note: "Proposta per il solo layout G4 riconosciuto. Le quote maturate ma non pagate sono escluse; somme e benefit non classificati restano bloccati. La proposta non conferma le righe né i duplicati e richiede revisione umana."
  };
}
