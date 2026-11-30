import { inspectLegacyExport, prepareLegacyShiftImport } from "../core/legacy/legacy-read-adapter.js";
import { mountDSMCoreWorkspace } from "./dsm-core-workspace.js";

function node(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

function metric(label, value) {
  const card = node("div", "kpi");
  card.append(node("small", "", label), node("b", "", String(value)));
  return card;
}

/**
 * Migration checkpoint embedded in the existing application.
 * The selected backup is inspected in memory only. Explicit import writes
 * allowlisted shift data to account-scoped local IndexedDB in one transaction.
 */
export function mountLegacyMigrationPage(container) {
  if (!container || typeof container.replaceChildren !== "function") {
    throw new TypeError("Contenitore migrazione DSM non valido.");
  }

  const heading = node("h1", "", "Preparazione migrazione DSM");
  const intro = node("p", "hint",
    "Analizza un backup esportato dall'app esistente e individua i dati pronti, le anomalie e gli elementi da verificare prima del passaggio al nuovo core.");
  const privacy = node("p", "hint",
    "Analisi locale: il file non viene caricato né salvato. Il trasferimento richiede una sessione Firebase canonica verificata, attualmente disattivata in questa build; senza di essa la procedura resta in sola lettura.");
  const returnToCore = node("button", "", "Torna ai turni Core");
  returnToCore.type = "button";
  returnToCore.addEventListener("click", () => {
    const destination = document.querySelector('#nav button[data-p="turni"]');
    if (destination && !destination.hidden) destination.click();
  });
  const bridge = node("section", "card");
  bridge.id = "dsm-canonical-account-root";
  if (window.TURNI_DSM_CANONICAL_AUTH_ENABLED === true) {
    bridge.append(node("p", "hint", "Inizializzazione del collegamento account DSM…"));
  } else {
    bridge.append(
      node("h3", "", "Collegamento identità canonica"),
      node("p", "hint", "Il ponte con l'autenticazione Firebase e la verifica server-side delle appartenenze è predisposto nel codice. È disattivato in questa build: non viene contattato il progetto Firebase reale e non viene attivato alcun account.")
    );
  }
  const inviteRoot = node("section", "card");
  inviteRoot.id = "dsm-membership-invite-root";
  if (window.TURNI_DSM_CANONICAL_AUTH_ENABLED === true) {
    inviteRoot.append(node("p", "hint", "Inizializzazione gestione inviti DSM…"));
  } else {
    inviteRoot.append(node("h3", "", "Inviti collaboratori DSM"), node("p", "hint", "Gestione inviti predisposta ma disattivata insieme al collegamento Firebase. Non vengono effettuate chiamate remote."));
  }
  const form = node("form", "card noprint");
  const label = node("label", "", "Seleziona un backup JSON dell'app");
  const file = node("input");
  file.type = "file";
  file.accept = ".json,application/json";
  file.required = true;
  file.setAttribute("aria-label", "Seleziona un backup JSON");
  label.append(file);
  const actions = node("div", "row");
  const analyze = node("button", "pri", "Analizza backup");
  analyze.type = "submit";
  const reset = node("button", "", "Azzera");
  reset.type = "reset";
  actions.append(analyze, reset);
  const status = node("p", "hint", "Seleziona il backup esportato per iniziare.");
  status.id = "dsm-migration-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const results = node("section", "");
  results.setAttribute("aria-live", "polite");
  form.append(label, actions);
  container.replaceChildren(heading, intro, privacy, returnToCore, bridge, inviteRoot, form, status, results);

  if (window.TURNI_DSM_CANONICAL_AUTH_ENABLED === true) {
    import("./dsm-canonical-account-bootstrap.js").catch(() => {
      const message = node("p", "hint", "Collegamento account non disponibile. L'accesso DSM resta negato.");
      bridge.append(message);
    });
  }

  let disposed = false;
  let generation = 0;
  let activeCoreSession = null;
  let latestShiftPlan = null;
  let importButton = null;
  let importConsent = null;

  function onCoreSessionChange(event) {
    const session = event?.detail?.session ?? null;
    const active = session?.accountContext?.getActive?.() ?? null;
    activeCoreSession = active?.identitySource === "firebase" &&
      session?.lifecycle?.getStatus?.().state === "active" ? session : null;
    if (importConsent) importConsent.checked = false;
    if (importButton) importButton.disabled = !activeCoreSession || !latestShiftPlan || !importConsent?.checked;
    if (activeCoreSession) {
      status.textContent = "Sessione Core verificata e collegata. Puoi avviare il trasferimento locale dopo aver controllato l’anteprima e confermato il consenso.";
    } else if (!disposed) {
      status.textContent = "Sessione Core non attiva. L’analisi del backup resta disponibile in sola lettura.";
    }
  }
  document.addEventListener("dsm-core-session-change", onCoreSessionChange);

  function clearResults() {
    results.replaceChildren();
  }

  function render(preview, shiftPlan) {
    clearResults();
    latestShiftPlan = shiftPlan;
    importButton = null;
    const readiness = preview.coverage?.complete === true &&
      preview.snapshot.importable &&
      (preview.quarantinedShifts?.length ?? 0) === 0 &&
      preview.warnings.length === 0 &&
      (!preview.extras || (
        preview.extras.credentialsDetected === false &&
        preview.extras.skillsQuarantined === 0 &&
        preview.extras.templatesQuarantined === 0 &&
        (preview.extras.quarantinedItems?.length ?? 0) === 0
      ));
    const state = node("div", "card");
    state.append(
      node("h3", "", readiness ? "Anteprima senza anomalie rilevate" : "Anteprima incompleta o da verificare"),
      node("p", "hint", readiness
        ? "I controlli preliminari non hanno rilevato anomalie nelle sezioni analizzate. Non è un'autorizzazione all'importazione."
        : "Sono presenti anomalie, dati in quarantena o sezioni da verificare. Non è possibile considerare completa questa anteprima."),
      node("p", "hint", "L’analisi del file è in sola lettura. Un eventuale trasferimento nel database Core locale richiede sessione verificata e consenso separato.")
    );
    const stats = node("div", "kpis");
    stats.append(
      metric("Turni nel backup", preview.snapshot.shiftsTotal),
      metric("Turni validi", preview.snapshot.shiftsReady),
      metric("Turni da verificare", preview.snapshot.shiftsQuarantined),
      metric("Profilo", preview.snapshot.profileValid ? "Valido" : "Da verificare")
    );
    results.append(state, stats);

    const importPlanCard = node("div", "card");
    importPlanCard.append(
      node("h3", "", "Dati candidabili al trasferimento"),
      node("p", "hint", "Preparazione locale e non distruttiva: vengono considerati soltanto i turni di lavoro mappati. Riposi, ferie, permessi e malattia restano esclusi. Il trasferimento avviene solo dopo consenso esplicito."),
    );
    const importPlanStats = node("div", "kpis");
    importPlanStats.append(
      metric("Turni candidabili", shiftPlan.eligibleCount),
      metric("Record da verificare", shiftPlan.quarantined.length),
      metric("Tipi esclusi", shiftPlan.excluded.length)
    );
    importPlanCard.append(importPlanStats);
    const consentLabel = node("label", "hint");
    const consent = node("input");
    consent.type = "checkbox";
    consent.id = "dsm-legacy-import-consent";
    importConsent = consent;
    consentLabel.append(consent, document.createTextNode(" Confermo di voler copiare nel database locale Core soltanto i turni candidabili. I dati legacy originali resteranno intatti."));
    const importHint = node("p", "hint", "I record con testo libero nella sede, duplicati o conflitti vengono messi in quarantena. Nessuna sincronizzazione server è prevista.");
    importButton = node("button", "pri", "Importa nel Core locale");
    importButton.type = "button";
    importButton.disabled = !activeCoreSession || !consent.checked;
    consent.addEventListener("change", () => {
      importButton.disabled = !activeCoreSession || !latestShiftPlan || !consent.checked;
    });
    importButton.addEventListener("click", async () => {
      if (!consent.checked || !activeCoreSession || !latestShiftPlan || importButton.disabled) {
        status.textContent = "Per procedere serve una sessione Core verificata e il consenso esplicito.";
        return;
      }
      importButton.disabled = true;
      status.textContent = "Importazione atomica nel database locale in corso…";
      try {
        const result = await activeCoreSession.services.legacyShiftImport.importPlan(latestShiftPlan, { confirmed: true });
        status.textContent = "Importazione completata nel database locale: " + result.importedCount +
          " turni inseriti, " + result.quarantinedCount + " elementi in quarantena. Job " + result.jobId + ".";
      } catch (error) {
        status.textContent = error?.message || "Importazione non completata: nessun dato è stato confermato.";
        importButton.disabled = !activeCoreSession || !consent.checked;
      }
    });
    importPlanCard.append(consentLabel, importHint, importButton);
    results.append(importPlanCard);

    if (preview.coverage) {
      const coverageCard = node("div", "card");
      coverageCard.append(node("h3", "", "Copertura del backup"));
      const coverageList = node("ul", "");
      for (const section of preview.coverage.missingSections) {
        coverageList.append(node("li", "", `Sezione principale assente: ${section}`));
      }
      for (const section of preview.coverage.missingExtraKeys) {
        coverageList.append(node("li", "", `Sezione extra assente: ${section}`));
      }
      for (const section of preview.coverage.unknownSections) {
        coverageList.append(node("li", "", `Sezione non mappata: ${section}`));
      }
      for (const item of preview.coverage.excludedDomains) {
        coverageList.append(node("li", "", `Non inclusa in questo export — ${item.key}: ${item.reason}`));
      }
      coverageCard.append(coverageList);
      results.append(coverageCard);
    }

    if (preview.quarantinedShifts?.length) {
      const card = node("div", "card");
      card.append(node("h3", "", "Turni in quarantena"));
      const list = node("ul", "");
      for (const item of preview.quarantinedShifts) {
        list.append(node("li", "", `Record #${item.index + 1}: ${item.reason}`));
      }
      card.append(list);
      results.append(card);
    }

    if (preview.extras) {
      const extraStats = node("div", "kpis");
      extraStats.append(
        metric("Qualifiche", preview.extras.skills),
        metric("Qualifiche da verificare", preview.extras.skillsQuarantined),
        metric("Modelli turno", preview.extras.templates),
        metric("Modelli da verificare", preview.extras.templatesQuarantined),
        metric("Valori mensili", preview.extras.monthlyValues),
        metric("Credenziali legacy rilevate", preview.extras.credentialsDetected ? "Sì" : "No")
      );
      results.append(node("h3", "", "Altri dati rilevati"), extraStats);
      if (preview.extras.quarantinedItems?.length) {
        const card = node("div", "card");
        card.append(node("h3", "", "Altri elementi in quarantena"));
        const list = node("ul", "");
        for (const item of preview.extras.quarantinedItems) {
          list.append(node("li", "", `${item.type === "skill" ? "Qualifica" : "Modello turno"} #${item.index + 1}: ${item.reason}`));
        }
        card.append(list);
        results.append(card);
      }
    }

    if (preview.warnings.length) {
      const warningCard = node("div", "card");
      warningCard.append(node("h3", "", "Elementi da controllare"));
      const list = node("ul", "");
      for (const warning of preview.warnings) list.append(node("li", "", warning));
      warningCard.append(list);
      results.append(warningCard);
    } else {
      results.append(node("p", "hint", "Nessuna anomalia rilevata dal controllo preliminare."));
    }
  }

  async function onSubmit(event) {
    event.preventDefault();
    const current = ++generation;
    clearResults();
    const selected = file.files?.[0];
    if (!selected) {
      status.textContent = "Seleziona prima un file JSON.";
      return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      status.textContent = "Il file supera il limite di 5 MB previsto per l'analisi preliminare.";
      return;
    }
    status.textContent = "Analisi locale del backup in corso…";
    analyze.disabled = true;
    try {
      const raw = await selected.text();
      if (disposed || current !== generation) return;
      const preview = inspectLegacyExport(raw);
      if (disposed || current !== generation) return;
      const shiftPlan = prepareLegacyShiftImport(raw);
      if (disposed || current !== generation) return;
      render(preview, shiftPlan);
      status.textContent = "Analisi completata. Il backup originale non è stato modificato.";
    } catch {
      if (!disposed && current === generation) {
        status.textContent = "Backup non riconosciuto o non valido. Verifica che sia un export JSON dell'app e riprova.";
      }
    } finally {
      if (!disposed && current === generation) analyze.disabled = false;
    }
  }

  function onReset() {
    generation++;
    clearResults();
    latestShiftPlan = null;
    importButton = null;
    importConsent = null;
    status.textContent = "Analisi azzerata. Seleziona un backup per iniziare.";
  }

  form.addEventListener("submit", onSubmit);
  form.addEventListener("reset", onReset);

  return Object.freeze({
    destroy() {
      if (disposed) return;
      disposed = true;
      generation++;
      activeCoreSession = null;
      latestShiftPlan = null;
      importButton = null;
      importConsent = null;
      document.removeEventListener("dsm-core-session-change", onCoreSessionChange);
      form.removeEventListener("submit", onSubmit);
      form.removeEventListener("reset", onReset);
      container.replaceChildren();
    }
  });
}

const coreWorkspaceRoot = document.getElementById("dsm-core-workspace-root");
if (coreWorkspaceRoot) mountDSMCoreWorkspace(coreWorkspaceRoot);

const root = document.getElementById("dsm-migration-root");
if (root) mountLegacyMigrationPage(root);
