import { closeDSMDatabase, createDSMCoreSession, openDSMDatabase } from "../core/database/index.js";
import { mountShiftPage } from "./shift-page.js";
import { mountHistoryPage } from "./history-page.js";

const LOCAL_ACCOUNT_KEY = "turnigpg.dsm.core.local-account.v1";

function element(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text) item.textContent = text;
  return item;
}

function getLocalAccountId() {
  let accountId = localStorage.getItem(LOCAL_ACCOUNT_KEY);
  if (accountId && /^local-[0-9a-f-]{36}$/i.test(accountId)) return accountId;
  accountId = `local-${crypto.randomUUID()}`;
  localStorage.setItem(LOCAL_ACCOUNT_KEY, accountId);
  return accountId;
}

/**
 * Innesta il workspace Core nella schermata Turni.
 * In modalità locale usa un account casuale persistito solo nel browser:
 * non legge né copia i dati legacy e non attiva servizi remoti.
 */
export function mountDSMCoreWorkspace(container) {
  if (!container || typeof container.replaceChildren !== "function") {
    throw new TypeError("Contenitore workspace Core non valido.");
  }

  const heading = element("h2", "", "Area operativa DSM Core");
  const intro = element("p", "hint",
    "Il Core è l'area operativa principale per i nuovi turni. Puoi consultare e modificare i dati Core qui; i turni legacy si trasferiscono solo su tua conferma. Gli archivi restano distinti e non è attiva alcuna sincronizzazione server.");
  const status = element("p", "hint", "Preparazione dell'area Core locale…");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const navigation = element("nav", "row");
  navigation.setAttribute("aria-label", "Sezioni Core");
  const shiftsTab = element("button", "pri", "Turni");
  shiftsTab.type = "button";
  shiftsTab.setAttribute("aria-pressed", "true");
  const historyTab = element("button", "", "Cronologia");
  historyTab.type = "button";
  historyTab.setAttribute("aria-pressed", "false");
  const migrationTab = element("button", "", "Backup legacy");
  migrationTab.type = "button";
  migrationTab.setAttribute("aria-label", "Apri l’analisi e la procedura di migrazione del backup legacy");
  navigation.append(shiftsTab, historyTab, migrationTab);
  const shifts = element("section", "card");
  const history = element("section", "card");
  history.hidden = true;
  const workspace = element("div", "");
  workspace.hidden = true;
  workspace.append(navigation, shifts, history);
  container.replaceChildren(heading, intro, status, workspace);

  let generation = 0;
  let destroyed = false;
  let viewHandles = [];
  let localSession = null;
  let ownsLocalDatabase = false;
  let startupTask = null;

  function selectSection(section) {
    const showHistory = section === "history";
    shifts.hidden = showHistory;
    history.hidden = !showHistory;
    shiftsTab.classList.toggle("pri", !showHistory);
    historyTab.classList.toggle("pri", showHistory);
    shiftsTab.setAttribute("aria-pressed", String(!showHistory));
    historyTab.setAttribute("aria-pressed", String(showHistory));
  }
  shiftsTab.addEventListener("click", () => selectSection("shifts"));
  historyTab.addEventListener("click", () => selectSection("history"));
  migrationTab.addEventListener("click", () => {
    const destination = document.querySelector('#nav button[data-p="dsm"]');
    if (destination && !destination.hidden) destination.click();
    else status.textContent = "Procedura di migrazione non disponibile per questa sessione.";
  });

  async function publishLinkedShiftState(session, currentRecords = null) {
    if (!session || session.accountContext?.getActive?.()?.identitySource !== "local" ||
        session.lifecycle?.getStatus?.().state !== "active") return;
    const records = currentRecords ?? await session.services.shifts.getAll();
    if (destroyed || session !== localSession) return;
    const ids = records.map(record => record.data.legacy_source_id).filter(id => typeof id === "string" && id.length > 0);
    window.DSM_CORE_LINKED_SHIFT_IDS = new Set(ids);
    window.dispatchEvent(new CustomEvent("dsm-core-linked-legacy-shifts", { detail: { ids } }));
  }

  function disposeViews() {
    for (const handle of viewHandles.splice(0)) {
      try { handle.destroy(); } catch {}
    }
    shifts.replaceChildren();
    history.replaceChildren();
    workspace.hidden = true;
  }

  async function disposeLocalSession({ closeDatabase = false } = {}) {
    const session = localSession;
    localSession = null;
    if (session) await session.dispose();
    if (closeDatabase && ownsLocalDatabase) {
      ownsLocalDatabase = false;
      await closeDSMDatabase();
    }
  }

  async function mountSession(session, identitySource, currentGeneration) {
    const active = session?.accountContext?.getActive?.() ?? null;
    if (!session || active?.identitySource !== identitySource ||
        session.lifecycle?.getStatus?.().state !== "active") {
      status.textContent = "Sessione Core non attiva. Le funzioni operative restano disabilitate.";
      return;
    }

    status.textContent = "Collegamento delle funzioni Core…";
    workspace.hidden = false;
    try {
      const shiftView = await mountShiftPage(shifts, {
        shiftService: session.services.shifts,
        lifecycleCoordinator: session.lifecycle,
        onRecordsChange: identitySource === "local"
          ? records => publishLinkedShiftState(session, records)
          : null
      });
      if (destroyed || currentGeneration !== generation) {
        shiftView.destroy();
        return;
      }
      viewHandles.push(shiftView);
      const historyView = await mountHistoryPage(history, {
        historyService: session.services.history,
        lifecycleCoordinator: session.lifecycle
      });
      if (destroyed || currentGeneration !== generation) {
        historyView.destroy();
        return;
      }
      viewHandles.push(historyView);
      status.textContent = identitySource === "local"
        ? "Core locale attivo su questo browser. I dati sono separati dal calendario legacy."
        : "Core collegato alla sessione DSM verificata.";
      if (identitySource === "local") {
        window.dispatchEvent(new CustomEvent("dsm-core-workspace-state", { detail: { active: true } }));
        await publishLinkedShiftState(session);
      }
    } catch {
      if (!destroyed && currentGeneration === generation) {
        disposeViews();
        status.textContent = "Workspace Core non disponibile. I dati legacy non sono stati modificati.";
      }
    }
  }

  async function startLocalWorkspace() {
    const current = ++generation;
    status.textContent = "Apertura archivio Core locale…";
    try {
      const db = await openDSMDatabase();
      ownsLocalDatabase = true;
      const session = await createDSMCoreSession({ db, accountId: getLocalAccountId() });
      if (destroyed || current !== generation) {
        await session.dispose();
        if (ownsLocalDatabase) {
          ownsLocalDatabase = false;
          await closeDSMDatabase();
        }
        return;
      }
      localSession = session;
      await mountSession(session, "local", current);
    } catch {
      if (ownsLocalDatabase) {
        ownsLocalDatabase = false;
        try { await closeDSMDatabase(); } catch {}
      }
      if (!destroyed && current === generation) {
        status.textContent = "Core locale non avviato. Verifica che il browser consenta l'archiviazione locale.";
      }
    }
  }

  async function onSessionChange(event) {
    const current = ++generation;
    disposeViews();
    const session = event?.detail?.session ?? null;
    const active = session?.accountContext?.getActive?.() ?? null;
    if (!session || active?.identitySource !== "firebase" ||
        session.lifecycle?.getStatus?.().state !== "active") {
      status.textContent = "Sessione DSM canonica non attiva.";
      return;
    }
    try {
      await disposeLocalSession();
      if (destroyed || current !== generation) return;
      await mountSession(session, "firebase", current);
    } catch {
      if (!destroyed && current === generation) {
        status.textContent = "Impossibile completare il cambio sessione Core.";
      }
    }
  }

  async function onLegacyShiftCopy(event) {
    const source = event?.detail?.shift;
    if (!localSession || destroyed || window.TURNI_DSM_CANONICAL_AUTH_ENABLED === true ||
        localSession.lifecycle?.getStatus?.().state !== "active" ||
        localSession.accountContext?.getActive?.()?.identitySource !== "local") {
      status.textContent = "Copia non disponibile: il Core locale non è attivo.";
      return;
    }
    const allowed = ["legacy_source_id", "date", "type", "start_time", "end_time", "is_night", "is_sunday",
      "is_piantonato", "is_rest_not_enjoyed", "has_meal_voucher", "hours"];
    if (!source || Object.keys(source).some(key => !allowed.includes(key)) ||
        typeof source.legacy_source_id !== "string" || !source.legacy_source_id.trim() || source.legacy_source_id.length > 200 ||
        typeof source.date !== "string" || typeof source.type !== "string") {
      status.textContent = "Turno legacy non trasferibile: struttura non riconosciuta.";
      return;
    }
    const copy = {
      legacy_source_id: source.legacy_source_id,
      date: source.date, type: source.type, start_time: source.start_time || "",
      end_time: source.end_time || "", is_night: source.is_night === true,
      is_sunday: source.is_sunday === true, is_piantonato: source.is_piantonato === true,
      is_rest_not_enjoyed: source.is_rest_not_enjoyed === true,
      has_meal_voucher: source.has_meal_voucher === true,
      hours: Number(source.hours)
    };
    if (!Number.isFinite(copy.hours) || copy.hours < 0 || copy.hours > 48 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(copy.date)) {
      status.textContent = "Turno legacy non trasferibile: data o ore non valide.";
      return;
    }
    if (!window.confirm("Copia questo turno nel database locale Core? Il turno originale resterà nel calendario legacy. La postazione/nota testuale non verrà copiata.")) return;
    try {
      const existing = await localSession.services.shifts.getAll();
      if (destroyed || localSession.lifecycle?.getStatus?.().state !== "active") return;
      const linked = existing.filter(record => record.data.legacy_source_id === copy.legacy_source_id);
      if (linked.length > 1) {
        status.textContent = "Aggiornamento bloccato: il riferimento legacy è associato a più turni Core.";
        return;
      }
      const matching = linked.length === 1 ? linked : existing.filter(record => record.data.date === copy.date &&
        record.data.type === copy.type && record.data.start_time === copy.start_time &&
        record.data.end_time === copy.end_time);
      if (matching.length > 1) {
        status.textContent = "Aggiornamento non eseguito: più turni Core corrispondono a questo giorno e intervallo.";
        return;
      }
      if (matching.length === 1) {
        const current = matching[0];
        const linkedById = current.data.legacy_source_id === copy.legacy_source_id;
        const prompt = linkedById
          ? "Questo turno legacy è già collegato a un turno Core. Vuoi applicare le modifiche? La sede/nota Core già presente resterà invariata."
          : "Esiste già un turno Core nello stesso giorno e intervallo. Vuoi collegarlo e aggiornarlo con i dati legacy? La sede/nota Core già presente resterà invariata.";
        if (!window.confirm(prompt)) return;
        await localSession.services.shifts.update(current.id, copy, { expectedRevision: current.revision });
        await publishLinkedShiftState(localSession);
        await refreshCoreViews();
        status.textContent = "Turno Core aggiornato su tua conferma. Il calendario legacy non è stato modificato.";
        return;
      }
      const duplicate = existing.some(record => record.data.date === copy.date &&
        record.data.type === copy.type && record.data.start_time === copy.start_time &&
        record.data.end_time === copy.end_time && record.data.hours === copy.hours);
      if (duplicate) {
        status.textContent = "Turno non copiato: nel Core esiste già un turno equivalente.";
        return;
      }
      const conflict = copy.start_time && copy.end_time && existing.some(record =>
        record.data.date === copy.date && record.data.start_time === copy.start_time &&
        record.data.end_time === copy.end_time);
      if (conflict) {
        status.textContent = "Turno non copiato: nel Core esiste già un turno con lo stesso intervallo ma tipo diverso.";
        return;
      }
      await localSession.services.shifts.create(copy);
      await publishLinkedShiftState(localSession);
      await refreshCoreViews();
      status.textContent = "Turno copiato nel Core locale. L'originale legacy è rimasto invariato; postazione/nota esclusa.";
    } catch (error) {
      status.textContent = error?.message || "Copia del turno non riuscita.";
    }
  }

  async function refreshCoreViews() {
    disposeViews();
    const current = generation;
    if (localSession) await mountSession(localSession, "local", current);
  }

  document.addEventListener("dsm-core-session-change", onSessionChange);
  document.addEventListener("dsm-core-copy-legacy-shift", onLegacyShiftCopy);
  window.dispatchEvent(new CustomEvent("dsm-core-workspace-state", { detail: { active: false } }));
  if (window.TURNI_DSM_CANONICAL_AUTH_ENABLED === true) {
    status.textContent = "In attesa della sessione DSM canonica verificata.";
  } else {
    startupTask = startLocalWorkspace();
  }

  return Object.freeze({
    async destroy() {
      if (destroyed) return;
      destroyed = true;
      generation++;
      document.removeEventListener("dsm-core-session-change", onSessionChange);
      document.removeEventListener("dsm-core-copy-legacy-shift", onLegacyShiftCopy);
      window.dispatchEvent(new CustomEvent("dsm-core-workspace-state", { detail: { active: false } }));
      window.DSM_CORE_LINKED_SHIFT_IDS = new Set();
      window.dispatchEvent(new CustomEvent("dsm-core-linked-legacy-shifts", { detail: { ids: [] } }));
      disposeViews();
      try {
        await startupTask;
        await disposeLocalSession({ closeDatabase: true });
      } finally {
        container.replaceChildren();
      }
    }
  });
}
