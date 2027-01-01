/* Persistenza esclusivamente locale della mappa fiscale, separata dagli archivi operativi. */
import { normalizeIncomeMap } from "./income-map.mjs";
export const TAX_DATABASE_NAME = "turnigpg-tax-assistant";
export const TAX_DATABASE_VERSION = 4;
const STORE_NAME = "incomeMaps";
const LEGACY_RECORD_ID = "income-map-v1";
const recordIdFor = caseId => caseId ? "case:" + String(caseId) : LEGACY_RECORD_ID;
function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error("IndexedDB non disponibile su questo dispositivo."));
    const request = indexedDB.open(TAX_DATABASE_NAME, TAX_DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
      if (!db.objectStoreNames.contains("taxCases")) db.createObjectStore("taxCases", { keyPath: "id" });
      if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "id" });
      if (!db.objectStoreNames.contains("taxDocuments")) db.createObjectStore("taxDocuments", { keyPath: "id" });
      if (!db.objectStoreNames.contains("taxDocumentReads")) db.createObjectStore("taxDocumentReads", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Impossibile aprire l'archivio fiscale locale."));
    request.onblocked = () => reject(new Error("Chiudi le altre schede dell'app per completare l'apertura dell'archivio fiscale."));
  });
}
export async function loadIncomeMap(caseId = null) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(recordIdFor(caseId));
      request.onsuccess = () => resolve(normalizeIncomeMap(request.result || null));
      request.onerror = () => reject(request.error || new Error("Lettura della mappa fiscale non riuscita."));
      tx.onabort = () => reject(tx.error || new Error("Lettura della mappa fiscale interrotta."));
    });
  } finally { db.close(); }
}
export async function saveIncomeMap(value, caseId = null) {
  const db = await openDatabase();
  try {
    const record = { ...normalizeIncomeMap(value), id: recordIdFor(caseId), updatedAt: new Date().toISOString() };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Salvataggio della mappa fiscale non riuscito."));
      tx.onabort = () => reject(tx.error || new Error("Salvataggio della mappa fiscale interrotto."));
    });
  } finally { db.close(); }
}
