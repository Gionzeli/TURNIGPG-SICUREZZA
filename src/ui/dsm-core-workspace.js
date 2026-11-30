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
    "Turni e cronologia Core sono conservati in un archivio locale separato. I dati del calendario legacy non vengono letti, copiati o modificati; nessuna sincronizzazione server è attiva.");
  const status = element("p", "hint", "Preparazione dell'area Core locale…");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const shifts = element("section", "card");
  const history = element("section", "card");
  const workspace = element("div", "");
  workspace.hidden = true;
  workspace.append(shifts, history);
  container.replaceChildren(heading, intro, status, workspace);

  let generation = 0;
  let destroyed = false;
  let viewHandles = [];
  let localSession = null;
  let ownsLocalDatabase = false;
  let startupTask = null;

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
        lifecycleCoordinator: session.lifecycle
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

  document.addEventListener("dsm-core-session-change", onSessionChange);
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
