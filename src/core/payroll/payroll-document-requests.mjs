/**
 * Personal missing-document request queue.
 * Requests are stored in a UID-scoped IndexedDB and are never sent to collaborators.
 * This module intentionally provides a local/admin preview workflow only.
 */
export const PAYROLL_REQUEST_DB_PREFIX = "turnigpg-payroll-requests-user-";
export const PAYROLL_REQUEST_DB_VERSION = 1;
const STORE = "requests";
const TYPES = new Set(["cedolino", "statino", "turni"]);
const STATUSES = new Set(["requested", "received", "in_review", "completed", "waived", "closed"]);

export function payrollRequestDatabaseName(ownerId) {
  const id = String(ownerId || "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new TypeError("Identità account non disponibile: richieste documenti bloccate.");
  }
  return PAYROLL_REQUEST_DB_PREFIX + id;
}

export function normalizeMissingDocumentRequest(input = {}) {
  const type = String(input.type || "").trim().toLowerCase();
  if (!TYPES.has(type)) throw new TypeError("Tipo documento richiesto non valido.");
  const month = String(input.month || "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new TypeError("Competenza richiesta nel formato YYYY-MM.");
  }
  const status = String(input.status || "requested").trim().toLowerCase();
  if (!STATUSES.has(status)) throw new TypeError("Stato richiesta non valido.");
  const company = String(input.company || "").trim().slice(0, 120);
  const note = String(input.note || "").trim().slice(0, 1000);
  const collaboratorId = String(input.collaboratorId || "").trim().slice(0, 128);
  const linkedDocumentId = input.linkedDocumentId ? String(input.linkedDocumentId).slice(0, 128) : null;
  return { type, month, company, note, collaboratorId, status, linkedDocumentId };
}

function reqValue(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Operazione annullata."));
  });
}

export function openPayrollDocumentRequests({ ownerId, indexedDB = globalThis.indexedDB } = {}) {
  let name;
  try { name = payrollRequestDatabaseName(ownerId); }
  catch (error) { return Promise.reject(error); }
  if (!indexedDB) return Promise.reject(new Error("IndexedDB non disponibile."));
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, PAYROLL_REQUEST_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("status", "status", { unique: false });
        store.createIndex("month", "month", { unique: false });
        store.createIndex("collaboratorId", "collaboratorId", { unique: false });
      }
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(createPayrollDocumentRequests(req.result));
  });
}

export function createPayrollDocumentRequests(db) {
  async function create(input) {
    const data = normalizeMissingDocumentRequest(input);
    const now = new Date().toISOString();
    const id = globalThis.crypto?.randomUUID?.() || `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const record = { id, ...data, createdAt: now, updatedAt: now, resolvedAt: null };
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).add(record);
    await txDone(tx);
    return record;
  }
  async function list({ status = null, month = null, collaboratorId = null } = {}) {
    const tx = db.transaction(STORE, "readonly");
    const rows = await reqValue(tx.objectStore(STORE).getAll());
    return rows.filter(row => (!status || row.status === status) &&
      (!month || row.month === month) &&
      (!collaboratorId || row.collaboratorId === collaboratorId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async function update(id, patch = {}) {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const current = await reqValue(store.get(id));
    if (!current) { tx.abort(); throw new Error("Richiesta non trovata."); }
    const next = normalizeMissingDocumentRequest({ ...current, ...patch });
    const now = new Date().toISOString();
    const resolved = ["completed", "waived", "closed"].includes(next.status);
    const record = { ...current, ...next, updatedAt: now,
      resolvedAt: resolved ? (current.resolvedAt || now) : null };
    store.put(record);
    await txDone(tx);
    return record;
  }
  async function remove(id) {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    await txDone(tx);
    return true;
  }
  return { create, list, update, remove, close: () => db.close() };
}

/** Safe message preview. No message is sent by this module. */
export function missingDocumentMessage(request) {
  const item = normalizeMissingDocumentRequest(request);
  const names = { cedolino: "cedolino paga", statino: "statino presenze", turni: "prospetto turni" };
  const employer = item.company ? ` dell'azienda ${item.company}` : "";
  const note = item.note ? `\\nNota: ${item.note}` : "";
  return `Per completare il controllo del mese ${item.month} manca il seguente documento: ${names[item.type]}${employer}.\\nRecuperalo dal portale o dall'e-mail aziendale e allegalo a questa richiesta.${note}`;
}

/** Link an imported archive record to its open request; never sends a notification. */
export async function markRequestDocumentReceived(requests, requestId, archivedDocument) {
  if (!requests || typeof requests.update !== "function") throw new TypeError("Archivio richieste non disponibile.");
  if (!archivedDocument?.id || !archivedDocument?.type || !archivedDocument?.month) {
    throw new TypeError("Documento archiviato incompleto: collegamento non eseguito.");
  }
  const request = (await requests.list()).find(item => item.id === requestId);
  if (!request) throw new Error("Richiesta non trovata.");
  const includedTypes = Array.isArray(archivedDocument.includes) ? archivedDocument.includes : [];
  const typeMatches = request.type === archivedDocument.type || includedTypes.includes(request.type);
  if (!typeMatches || request.month !== archivedDocument.month) {
    throw new Error("Il documento non corrisponde a tipo e mese richiesti.");
  }
  return requests.update(requestId, { status: "received", linkedDocumentId: archivedDocument.id });
}
