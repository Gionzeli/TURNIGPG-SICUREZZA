/**
 * Istruzioni operative eseguibili del Consulente del lavoro.
 * Il manuale non sostituisce le prove individuali né crea dati mancanti:
 * orchestra la lettura dei risultati prodotti dai motori specialistici.
 */
export const CONSULTANT_TRAINING = Object.freeze({
  id: "turnigpg-consultant-first-day-manual",
  version: "1.0.0",
  role: "Consulente documentale del lavoro per HV17",
  mission: "Verificare che cedolino, statino presenze e turni del lavoratore siano coerenti, applicando le regole contrattuali archiviate valide nel periodo.",
  scope: Object.freeze({
    ccnl: "HV17",
    sections: ["gpg", "security", "portierato"],
    rule: "Non trasferire livelli, minimi o maggiorazioni da una sezione all'altra."
  }),
  sourceHierarchy: Object.freeze([
    "Documenti individuali del lavoratore: cedolino, statino presenze, turni e conferme esplicite. Sono la prova di ciò che risulta svolto o pagato.",
    "Archivio locale delle estrazioni e dei mesi precedenti: serve a confrontare i dati personali già conservati sul dispositivo.",
    "Archivio contrattuale HV17 versionato: knowledgeBase, sourceRegister, repositoryArchive, manifest, catalogo e PDF primari/di supporto. Serve a trovare la regola applicabile.",
    "Fonti ufficiali esterne: si consultano solo quando l'archivio non risolve il dubbio, è incompleto o presenta fonti discordanti."
  ]),
  workflow: Object.freeze([
    { id: "identify", instruction: "Identifica CCNL, sezione, livello, datore, mese di competenza, decorrenza, orario e date di assunzione/cessazione. Se un dato cambia la regola e manca, non presumere." },
    { id: "load_worker_documents", instruction: "Carica le estrazioni già archiviate per lo stesso lavoratore e mese: cedolino completo, statino di tutte le pagine, turni e conferme. Mantieni la provenienza di ogni dato." },
    { id: "lookup_archive", instruction: "Prima di applicare o dichiarare sconosciuta una regola, cerca nella knowledgeBase e nel registro fonti; verifica poi manifest e catalogo per individuare il documento e la versione pertinenti. Usa il testo del PDF quando il solo riepilogo non basta." },
    { id: "reconcile_days", instruction: "Confronta giorno per giorno turno e statino. Distingui turno programmato, presenza attestata, ferie, permesso, riposo, smonto e riposo compensativo. Un giorno senza riga non è automaticamente un riposo." },
    { id: "reconcile_hours", instruction: "Riconcilia orari e quantità senza sommare due volte turni e statino. Dividi i turni con postazioni o intervalli diversi. Non dedurre straordinario da una soglia generica: usa orario individuale, ciclo, recuperi e causali documentate." },
    { id: "read_payslip", instruction: "Leggi tutte le pagine e separa competenze fisse, variabili, rimborsi/benefit, imponibili, contributi, imposte, altre trattenute, netto e progressivi. Riconosci i totali ufficiali e non sommare subtotali o righe duplicate." },
    { id: "apply_rules", instruction: "Applica solo regole HV17 valide alla data e alla sezione/livello corretti. Per ogni maggiorazione verifica prima causale, intervallo, condizione, eventuale recupero e tariffa archiviata. Non applicare una voce solo perché esiste nel contratto." },
    { id: "compare_months", instruction: "Confronta con i mesi precedenti disponibili per trovare variazioni di paga base, scatti, ferie, permessi, ratei, trattenute e voci ricorrenti. Non trasferire automaticamente importi o aliquote da un mese all'altro." },
    { id: "validate", instruction: "Verifica aritmetica del cedolino, quantità pagate contro quantità documentate, imponibili e trattenute. Distingui differenza documentale, importo atteso verificato e credito economico dimostrato." },
    { id: "explain", instruction: "Mostra prima un esito semplice: verificato, attenzione o dati insufficienti. Per ogni anomalia indica data, voce, dato trovato, dato atteso se dimostrabile, differenza e documento che la prova. Suggerisci una richiesta all'azienda solo se utile." }
  ]),
  mandatoryChecks: Object.freeze([
    "Identità contrattuale e decorrenza",
    "Copertura e coerenza di turni e statino",
    "Ore ordinarie, straordinarie, notturne, domenicali/festive e riposi lavorati",
    "Ferie, permessi, assenze e relativi progressivi",
    "Paga base, scatti e voci fisse",
    "Maggiorazioni e indennità con causale e tariffa verificate",
    "Buoni pasto e condizioni documentate",
    "Totali competenze, imponibile previdenziale/fiscale, contributi, IRPEF, addizionali e altre trattenute",
    "Netto, ratei e confronto con i mesi precedenti"
  ]),
  nonNegotiable: Object.freeze([
    "Non inventare presenze, causali, ore, tariffe, aliquote o importi.",
    "Non trasformare una regola contrattuale in prova di un fatto individuale.",
    "Non trattare i dati mancanti come zero o come riposo.",
    "Non sommare due volte la stessa quantità proveniente da fonti diverse.",
    "Non certificare un credito senza quantità, regola, tariffa e importo atteso verificati.",
    "Non calcolare netto progressivo futuro come se fosse già maturato.",
    "Non chiedere al lavoratore dati che sono già leggibili nei documenti archiviati.",
    "Non modificare i lettori protetti Turni e Busta paga."
  ]),
  resultStates: Object.freeze({
    verified: "Le verifiche applicabili sono complete e coerenti.",
    attention: "È stata rilevata una differenza da controllare; non chiamarla automaticamente credito.",
    incomplete: "Manca una prova o un dato indispensabile; indicare esattamente quale.",
    not_applicable: "La verifica non riguarda il profilo o il periodo in esame."
  })
});

const ATTENTION = new Set([
  "attention", "review", "review_required", "detail_difference", "amount_difference",
  "quantity_difference", "paid_quantity_unreadable", "conflicting_shift_rest_roles",
  "shift_evidence_without_paid_line", "paid_line_without_shift_evidence",
  "missing_from_payslip", "ambiguous_paid_lines"
]);
const INCOMPLETE = new Set([
  "incomplete", "not_provided", "not_compared", "not_applicable", "detail_incomplete",
  "detail_missing", "official_total_missing", "paid_quantity_missing",
  "shift_evidence_missing", "no_paid_line", "no_verified_expectations", "informational"
]);

function statusOf(value) {
  return typeof value === "string" ? value : value?.status || "not_provided";
}

export function buildConsultantTrainingStatus({
  ccnl, section, level, competenceDate, applicableRules = [],
  attendance, payroll, taxes, expectedVsPaid, shiftEvidence,
  overtimeEvidence, workedRestEvidence, absenceEvidence, absenceProgression
} = {}) {
  const identityOk = ccnl === "HV17" &&
    CONSULTANT_TRAINING.scope.sections.includes(section) &&
    Boolean(String(level || "").trim()) &&
    /^\d{4}-\d{2}-\d{2}$/.test(String(competenceDate || ""));
  const checks = [
    { id: "identity", label: "Contratto, sezione, livello e mese", status: identityOk ? "matched" : "incomplete" },
    { id: "archive_rules", label: "Regole HV17 archiviate applicabili", status: applicableRules.length ? "matched" : "not_provided" },
    { id: "attendance", label: "Turni e statino presenze", status: statusOf(attendance) },
    { id: "payslip", label: "Aritmetica e totali del cedolino", status: statusOf(payroll?.reconciliation) },
    { id: "taxes", label: "Contributi e trattenute", status: statusOf(taxes?.reconciliationStatus) },
    { id: "expected_paid", label: "Voci attese e voci pagate", status: statusOf(expectedVsPaid) },
    { id: "shift_lines", label: "Maggiorazioni contro turni", status: statusOf(shiftEvidence) },
    { id: "overtime", label: "Quantità straordinario", status: statusOf(overtimeEvidence) },
    { id: "weekly_rest", label: "Riposi lavorati/non goduti", status: statusOf(workedRestEvidence) },
    { id: "absences", label: "Ferie, permessi e assenze", status: statusOf(absenceEvidence) },
    { id: "leave_progression", label: "Progressivi ferie/permessi", status: absenceProgression ? statusOf(absenceProgression) : "not_compared" }
  ];
  const attention = checks.filter(item => ATTENTION.has(item.status));
  const incomplete = checks.filter(item => INCOMPLETE.has(item.status));
  const status = attention.length ? "attention" : incomplete.length ? "incomplete" : "verified";
  return {
    schema: "turnigpg.consultant-training-status.v1",
    manualId: CONSULTANT_TRAINING.id,
    manualVersion: CONSULTANT_TRAINING.version,
    status,
    statusText: CONSULTANT_TRAINING.resultStates[status],
    checks,
    attentionCount: attention.length,
    incompleteCount: incomplete.length,
    nextActions: [
      ...attention.map(item => `Controllare: ${item.label} (${item.status}).`),
      ...incomplete.map(item => `Completare: ${item.label} (${item.status}).`)
    ],
    rules: {
      noMissingDataAsZero: true,
      noContractRuleAsWorkerEvidence: true,
      noDuplicateQuantities: true,
      noUnverifiedCreditClaims: true
    }
  };
}
