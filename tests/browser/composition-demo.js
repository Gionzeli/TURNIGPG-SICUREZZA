import { openDSMDatabase, closeDSMDatabase, getDSMDatabaseStatus } from "../../src/core/database/index.js";
import { createDSMComposition } from "../../src/ui/create-dsm-composition.js";
import { mountHistoryPage } from "../../src/ui/history-page.js";
import { mountShiftPage } from "../../src/ui/shift-page.js";

const status = document.querySelector("#demo-status");
const closeButton = document.querySelector("#demo-close");
const historyRoot = document.querySelector("#demo-history");
const shiftRoot = document.querySelector("#demo-shifts");
let composition;
let mountedSession;
let databaseName;
let terminating = false;

async function removeDemoDatabase() {
  if (!databaseName || getDSMDatabaseStatus().isOpen) return;
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(databaseName);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Cancellazione database demo bloccata."));
  });
}

async function startDemo() {
  databaseName = `dsm-local-demo-${crypto.randomUUID()}`;
  window.__dsmDemoDatabaseName = databaseName;
  const db = await openDSMDatabase({ name: databaseName });
  composition = createDSMComposition({
    db,
    accountId: "demo-account-synthetic-only",
    mount: async ({ session }) => {
      mountedSession = session;
      const examples = [
        { entityType: "shift", entityId: "demo-shift-001", action: "create", newRevision: 1 },
        { entityType: "profile", entityId: "demo-profile-001", action: "update", previousRevision: 1, newRevision: 2 },
        { entityType: "absence", entityId: "demo-absence-001", action: "create", newRevision: 1 }
      ];
      for (let index = 0; index < examples.length; index += 1) {
        await session.repositories.history.recordEvent(examples[index], {
          createdAt: new Date(Date.UTC(2026, 10, 24, 9, index * 15)).toISOString()
        });
      }
      if (new URLSearchParams(window.location.search).has("fail-mount")) {
        throw new Error("synthetic demo mount failure");
      }
      const historyView = await mountHistoryPage(historyRoot, {
        historyService: session.services.history,
        lifecycleCoordinator: session.lifecycle,
        pageSize: 10
      });
      const shiftView = await mountShiftPage(shiftRoot, {
        shiftService: session.services.shifts,
        lifecycleCoordinator: session.lifecycle
      });
      return () => {
        shiftView.destroy();
        historyView.destroy();
      };
    },
    closeDatabase: async () => {
      if (mountedSession?.lifecycle.getStatus().disposed !== true) {
        throw new Error("La sessione Core deve essere dismessa prima della chiusura IndexedDB.");
      }
      await closeDSMDatabase();
    }
  });
  await composition.start();

  // Smoke test Playwright della UI turni: crea e rimuove un record solo sintetico.
  const shiftForm = shiftRoot.querySelector("form");
  const shiftDate = shiftForm?.querySelector('input[type="date"]');
  const shiftType = shiftForm?.querySelector("select");
  const shiftPost = shiftForm?.querySelector('input[type="text"]');
  const shiftHours = shiftForm?.querySelector('input[type="number"]');
  if (!shiftForm || !shiftDate || !shiftType || !shiftPost || !shiftHours) {
    throw new Error("La vista turni non espone i controlli previsti.");
  }
  shiftDate.value = "2026-11-28";
  shiftType.value = "turno";
  shiftPost.value = "Sede sintetica test UI";
  shiftHours.value = "8";
  shiftForm.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  const waitForShiftState = async predicate => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error("Timeout durante lo smoke test della vista turni. Stato: " + status.textContent + " · Vista: " + shiftRoot.textContent);
  };
  await waitForShiftState(() => shiftRoot.querySelector(".dsm-shift-item")?.textContent.includes("Sede sintetica test UI"));
  const createdShift = shiftRoot.querySelector(".dsm-shift-item");
  const deleteShiftButton = createdShift
    ? [...createdShift.querySelectorAll("button")].find(button => button.textContent.trim() === "Elimina")
    : null;
  if (!createdShift || !deleteShiftButton) {
    throw new Error("Il turno sintetico creato non espone il comando elimina.");
  }
  // This isolated synthetic fixture explicitly confirms its own delete action.
  window.confirm = () => true;
  deleteShiftButton.click();
  await waitForShiftState(() => shiftRoot.querySelector(".dsm-shift-list")?.textContent.includes("Nessun turno registrato in questo mese."));
  document.documentElement.dataset.shiftSmokeResult = "pass";

  status.textContent = "3 eventi sintetici caricati — Sessione locale attiva; turni e cronologia collegati a DSM Core.";
  closeButton.disabled = false;
}

closeButton.addEventListener("click", async () => {
  if (terminating || !composition) return;
  terminating = true;
  closeButton.disabled = true;
  status.textContent = "Chiusura sessione dimostrativa…";
  try {
    await composition.teardown();
    await removeDemoDatabase();
    status.textContent = "Dimostrazione terminata. Viste distrutte e database temporaneo cancellato.";
    document.documentElement.dataset.demoResult = "closed";
  } catch {
    status.textContent = "Chiusura incompleta. Non riavviare: ripetere il teardown dopo aver risolto il problema.";
    document.documentElement.dataset.demoResult = "error";
    terminating = false;
    closeButton.disabled = false;
  }
});

try {
  await startDemo();
  document.documentElement.dataset.demoResult = "ready";
} catch (error) {
  console.error("DSM composition demo startup failed:", error?.stack || error);
  document.documentElement.dataset.demoError = String(error?.message || error || "errore non specificato") + " · stato=" + status.textContent + " · vista=" + shiftRoot.textContent;
  try {
    if (composition && composition.status !== "closed") await composition.teardown();
    await removeDemoDatabase();
  } catch {
    status.textContent = "Avvio non riuscito; cleanup incompleto del database temporaneo. Non riavviare la fixture.";
    document.documentElement.dataset.demoResult = "cleanup-error";
    closeButton.disabled = true;
  }
  if (document.documentElement.dataset.demoResult !== "cleanup-error") {
    status.textContent = "Impossibile avviare la dimostrazione locale. Il database temporaneo è stato chiuso e rimosso.";
    document.documentElement.dataset.demoResult = "error";
    closeButton.disabled = true;
  }
}
