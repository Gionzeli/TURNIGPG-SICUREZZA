/**
 * Istruzioni operative eseguibili del Consulente del lavoro.
 * Il manuale non sostituisce le prove individuali né crea dati mancanti:
 * orchestra la lettura dei risultati prodotti dai motori specialistici.
 */
export const CONSULTANT_TRAINING = Object.freeze({
  id: "turnigpg-consultant-first-day-manual",
  version: "1.2.0",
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
    { id: "lookup_archive", instruction: "OBBLIGATORIO prima di ogni calcolo: interrogare la knowledgeBase locale, il sourceRegister, repositoryArchive, manifest, catalogo e PDF primari/supporto. Cercare per articolo, argomento, sezione, livello e data; registrare gli ID delle regole/fonti effettivamente usate. Se il dubbio resta, predisporre una ricerca Internet sulle fonti ufficiali e non calcolare finché la regola non è verificata." },
    { id: "reconcile_days", instruction: "Ricostruisci il ciclo GPG 6+1+1 per eventi: sei giornate effettivamente lavorate, riposo settimanale, riposo compensativo. Il riposo settimanale lavorato resta classificato weekly_rest e non diventa una delle sei giornate; il compensativo resta compensatory_rest e non è riposo settimanale. Dopo il compensativo azzera il contatore e riparti da sei. Non usare finestre fisse di otto date di calendario: conta le giornate lavorate documentate. Non confondere smonto, riposo settimanale e compensativo." },
    { id: "reconcile_hours", instruction: "Riconcilia orari e quantità senza sommare due volte turni e statino. Dividi i turni con postazioni o intervalli diversi. Non dedurre straordinario da una soglia generica: usa orario individuale, ciclo, recuperi e causali documentate." },
    { id: "read_payslip", instruction: "Leggi tutte le pagine e separa competenze fisse, variabili, rimborsi/benefit, imponibili, contributi, imposte, altre trattenute, netto e progressivi. Riconosci i totali ufficiali e non sommare subtotali o righe duplicate." },
    { id: "apply_rules", instruction: "Applica solo regole HV17 valide alla data e alla sezione/livello corretti. Per ogni maggiorazione verifica prima causale, intervallo, condizione, eventuale recupero e tariffa archiviata. Non applicare una voce solo perché esiste nel contratto." },
    { id: "compare_months", instruction: "Confronta con i mesi precedenti disponibili per trovare variazioni di paga base, scatti, ferie, permessi, ratei, trattenute e voci ricorrenti. Non trasferire automaticamente importi o aliquote da un mese all'altro." },
    { id: "validate", instruction: "Verifica aritmetica del cedolino, quantità pagate contro quantità documentate, imponibili e trattenute. Distingui differenza documentale, importo atteso verificato e credito economico dimostrato." },
    { id: "explain", instruction: "Mostra prima un esito semplice: verificato, attenzione o dati insufficienti. Per ogni anomalia indica data, voce, dato trovato, dato atteso se dimostrabile, differenza e documento che la prova. Suggerisci una richiesta all'azienda solo se utile." }
  ]),
  // Procedura completa: ogni voce è un compito operativo del motore.
  detailedProcedure: Object.freeze([
    Object.freeze({id:"employment_profile",title:"Profilo contrattuale",tasks:["Identificare CCNL HV17, sezione GPG/sicurezza/portierato, livello, mansione, datore, periodo di paga e decorrenza.","Leggere tipologia del rapporto, full-time/part-time, percentuale, orario individuale, data di assunzione/cessazione e variazioni.","Se un dato cambia la regola applicabile e manca, segnare incompleto e non presumere."]}),
    Object.freeze({id:"payslip_full_read",title:"Lettura integrale del cedolino",tasks:["Leggere tutte le pagine e classificare paga base, contingenza, elementi aggiuntivi, scatti, superminimi, ordinario, straordinari, notturno, domenicale, festivo, riposi, ferie, permessi, ratei, indennità, benefit, arretrati e conguagli.","Estrarre separatamente totale competenze, imponibile previdenziale, imponibile fiscale, contributi, IRPEF lorda/netta, addizionali regionale/comunale, altre trattenute, arrotondamenti e netto.","Distinguere righe di dettaglio, subtotali e totali ufficiali. Non sommare due volte righe già incluse nei totali."]}),
    Object.freeze({id:"shift_calendar",title:"Ricostruzione dei turni",tasks:["Per ogni segmento conservare data, entrata, uscita, durata, pausa, postazione, causale, notte, domenica, festività e provenienza.","Separare nella stessa giornata postazioni o intervalli diversi; non trasformare segmenti distinti in un turno unico.","Eliminare duplicati solo quando la corrispondenza documentale è certa; conservare e segnalare conflitti."]}),
    Object.freeze({id:"attendance_reconciliation",title:"Confronto turni e statino",tasks:["Confrontare ogni giornata e ogni quantità tra calendario turni e statino presenze.","Distinguere turno programmato, presenza attestata, ferie, permesso, assenza non retribuita, riposo, smonto e riposo compensativo.","Segnalare turni senza corrispondenza, ore discordanti e causali non coerenti; una giornata senza riga non è automaticamente riposo o assenza."]}),
    Object.freeze({id:"hours_and_premiums",title:"Orario e maggiorazioni",tasks:["Determinare ore ordinarie e straordinarie in base all'orario individuale, al ciclo applicabile, alle causali, ai recuperi e alle autorizzazioni documentate.","Verificare separatamente notturno, domenicale, festivo, sesto giorno, riposo settimanale lavorato e riposo compensativo lavorato.","Prima di calcolare una maggiorazione verificare articolo, condizione, fascia oraria, base di calcolo, percentuale, decorrenza ed eventuale recupero nell'archivio HV17."]}),
    Object.freeze({id:"allowances_benefits",title:"Indennità e buoni pasto",tasks:["Verificare ogni indennità rispetto a mansione, postazione, servizio, giornata/ora e condizioni di spettanza.","Calcolare buoni pasto e benefit solo sulle giornate effettivamente eleggibili e con regola applicabile alla sezione e al periodo.","Non estendere automaticamente una regola GPG a sicurezza o portierato."]}),
    Object.freeze({id:"leave_rest",title:"Ferie, permessi, pause e riposi",tasks:["Confrontare saldo iniziale, maturato, goduto e residuo di ferie e permessi; rispettare unità di misura e saldi stampati.","Confrontare causali e quantità tra statino, turni e cedolino; non confondere saldo residuo e competenza economica del mese.","Verificare pause, riposo giornaliero e settimanale, riposi lavorati e recuperi solo con le evidenze e le regole applicabili."]}),
    Object.freeze({id:"payroll_arithmetic_tax",title:"Quadratura economica e fiscale",tasks:["Verificare la quadratura: totale competenze meno trattenute, più/minus arrotondamenti, uguale netto, confrontando i totali ufficiali stampati.","Riconciliare imponibile previdenziale, contributi, imponibile fiscale, IRPEF, addizionali e altre trattenute; distinguere importi mensili e progressivi annuali.","Se manca un totale ufficiale non ricostruirlo sommando dettagli potenzialmente incompleti: dichiarare il controllo incompleto."]}),
    Object.freeze({id:"thirteenth",title:"Tredicesima e ratei",tasks:["Verificare periodo di maturazione, mesi utili, assenze incidenti, retribuzione utile, elementi inclusi e importo liquidato.","Applicare eventuali quote giornaliere o regole specifiche solo se documentate nell'archivio e pertinenti al rapporto."]}),
    Object.freeze({id:"month_comparison",title:"Confronto storico",tasks:["Confrontare tutti i mesi precedenti archiviati per paga base, livello, scatti, ore, straordinari, indennità, ferie, permessi, ratei, imponibili, trattenute e netto.","Separare variazioni fisiologiche da anomalie; non trasferire automaticamente tariffe, aliquote o importi da un mese all'altro."]}),
    Object.freeze({id:"progressive_earnings",title:"Guadagno progressivo",tasks:["Calcolare quanto è maturato fino alla data effettiva di analisi usando soltanto turni svolti e causali/ore verificate.","Mostrare lordo progressivo, voci variabili, indennità, buoni pasto e netto stimato separando chiaramente le stime dalle somme certe.","Non includere turni futuri come maturati e non presentare il netto stimato come netto ufficiale."]}),
    Object.freeze({id:"anomalies_and_employer_request",title:"Anomalie e comunicazione",tasks:["Per ogni anomalia indicare mese, data, documento, voce, dato rilevato, dato atteso verificato, differenza e regola/fonte.","Classificare il risultato come verificato, attenzione, incompleto o non applicabile; una differenza documentale non è automaticamente un credito.","Quando utile preparare una richiesta all'azienda con giorni, turni, voci e importi dimostrabili, senza inviarla automaticamente."]}),
    Object.freeze({id:"audit_trail",title:"Archivio e tracciabilità",tasks:["Conservare distinti documenti originali, estrazioni, regole, fonti, calcoli ed esiti con mese e provenienza.","Consultare prima l'archivio personale locale per documenti e mesi precedenti e l'archivio contrattuale versionato per le regole HV17.","Se una regola non è risolta, cercare nel knowledgeBase, sourceRegister, manifest, catalogo e PDF primari/supporto; ricorrere a fonti esterne solo se necessario.","Non modificare originali o dati di turni e cedolini; mantenere analisi in sola lettura."]})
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
    "Netto, ratei e confronto con i mesi precedenti",
    "Profilo contrattuale completo e decorrenze",
    "Lettura integrale di tutte le pagine e classificazione delle voci",
    "Ricostruzione segmentata dei turni e confronto giornaliero con lo statino",
    "Pause, riposi, tredicesima e guadagno progressivo",
    "Anomalie motivate, comunicazione all’azienda e tracciabilità delle fonti"
  ]),
  nonNegotiable: Object.freeze([
    "Non inventare presenze, causali, ore, tariffe, aliquote o importi.",
    "Non trasformare una regola contrattuale in prova di un fatto individuale.",
    "Non trattare i dati mancanti come zero o come riposo.",
    "Non sommare due volte la stessa quantità proveniente da fonti diverse.",
    "Non certificare un credito senza quantità, regola, tariffa e importo atteso verificati.",
    "Non calcolare netto progressivo futuro come se fosse già maturato.",
    "Non chiedere al lavoratore dati che sono già leggibili nei documenti archiviati.",
    "Non modificare i lettori protetti Turni e Busta paga.",
    "Il Consulente non è un agente AI e non usa Gemini o altri agenti: esegue soltanto regole, ricerche nell’archivio e procedure deterministiche.",
    "Nessun calcolo contrattuale può iniziare prima della consultazione dell’archivio documentale applicabile."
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
