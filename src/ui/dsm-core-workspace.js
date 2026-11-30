import { mountShiftPage } from "./shift-page.js";
import { mountHistoryPage } from "./history-page.js";

function element(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text) item.textContent = text;
  return item;
}

/**
 * Collega le viste Core locali alla pagina DSM già presente nell'app legacy.
 * La sessione arriva esclusivamente dal bridge canonico esistente.
 */
export function mountDSMCoreWorkspace(container) {
  if (!container || typeof container.replaceChildren !== "function") {
    throw new TypeError("Contenitore workspace Core non valido.");
  }

  const heading = element("h2", "", "Area operativa DSM Core");
  const intro = element("p", "hint",
    "Queste funzioni usano i servizi Core e il database locale associato alla sessione verificata. Non modificano il calendario aziendale e non sincronizzano dati con il server.");
  const status = element("p", "hint", "In attesa di una sessione DSM canonica verificata.");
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

  function disposeViews() {
    for (const handle of viewHandles.splice(0)) {
      try { handle.destroy(); } catch {}
    }
    shifts.replaceChildren();
    history.replaceChildren();
    workspace.hidden = true;
  }

  async function onSessionChange(event) {
    const current = ++generation;
    disposeViews();
    const session = event?.detail?.session ?? null;
    const active = session?.accountContext?.getActive?.() ?? null;
    if (!session || active?.identitySource !== "firebase" ||
        session.lifecycle?.getStatus?.().state !== "active") {
      status.textContent = "Core non collegato. Verifica prima l'account DSM nella sezione qui sopra.";
      return;
    }

    status.textContent = "Collegamento delle funzioni Core alla sessione verificata…";
    workspace.hidden = false;
    try {
      const shiftView = await mountShiftPage(shifts, {
        shiftService: session.services.shifts,
        lifecycleCoordinator: session.lifecycle
      });
      if (destroyed || current !== generation) {
        shiftView.destroy();
        return;
      }
      viewHandles.push(shiftView);
      const historyView = await mountHistoryPage(history, {
        historyService: session.services.history,
        lifecycleCoordinator: session.lifecycle
      });
      if (destroyed || current !== generation) {
        historyView.destroy();
        return;
      }
      viewHandles.push(historyView);
      status.textContent = "Core collegato: turni locali e cronologia sono disponibili nella sessione attiva.";
    } catch {
      if (!destroyed && current === generation) {
        disposeViews();
        status.textContent = "Workspace Core non disponibile. La sessione e i dati legacy non sono stati modificati.";
      }
    }
  }

  document.addEventListener("dsm-core-session-change", onSessionChange);

  return Object.freeze({
    destroy() {
      if (destroyed) return;
      destroyed = true;
      generation++;
      document.removeEventListener("dsm-core-session-change", onSessionChange);
      disposeViews();
      container.replaceChildren();
    }
  });
}
