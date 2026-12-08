const DB_NAME = "turnigpg-local-documents";
const STORE_NAME = "original-pdfs";
const DB_VERSION = 1;

function openDatabase() {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Questo browser non supporta l'archivio locale IndexedDB."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true });
        store.createIndex("createdAt", "createdAt");
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error("Impossibile aprire l'archivio locale."));
    request.onblocked = () => reject(new Error("Archivio occupato da un'altra scheda. Chiudi le altre schede di Turni GPG e riprova."));
  });
}

function readableStorageError(error) {
  if (error?.name === "QuotaExceededError") {
    return new Error("Spazio locale esaurito. Libera spazio sul dispositivo oppure esporta e rimuovi alcuni PDF.");
  }
  if (error?.name === "SecurityError") {
    return new Error("Il browser ha bloccato l'archivio locale. Controlla le impostazioni di privacy del sito.");
  }
  return error instanceof Error ? error : new Error("Operazione sull'archivio locale non riuscita.");
}

async function withStore(mode, action) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      let request;
      let result;
      let settled = false;
      const fail = error => {
        if (settled) return;
        settled = true;
        reject(readableStorageError(error));
      };
      try {
        const transaction = db.transaction(STORE_NAME, mode);
        request = action(transaction.objectStore(STORE_NAME));
        if (request) {
          request.onsuccess = () => { result = request.result; };
          request.onerror = () => fail(request.error);
        }
        transaction.oncomplete = () => {
          if (settled) return;
          settled = true;
          resolve(result);
        };
        transaction.onerror = () => fail(transaction.error);
        transaction.onabort = () => fail(transaction.error || new DOMException("Spazio locale insufficiente.", "QuotaExceededError"));
      } catch (error) {
        fail(error);
      }
    });
  } finally {
    db.close();
  }
}

export function saveLocalPdf({ name, documentType, blob, size }) {
  return withStore("readwrite", store => store.add({
    name, documentType, blob, size, createdAt: new Date().toISOString()
  }));
}

export function listLocalPdfs() {
  return withStore("readonly", store => store.getAll()).then(rows =>
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  );
}

export function getLocalPdf(id) {
  return withStore("readonly", store => store.get(id));
}

export function deleteLocalPdf(id) {
  return withStore("readwrite", store => store.delete(id));
}

export async function getLocalStorageInfo() {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
    return { supported: false, persisted: null, usage: null, quota: null };
  }
  try {
    const estimate = await navigator.storage.estimate();
    let persisted = null;
    if (typeof navigator.storage.persisted === "function") {
      persisted = await navigator.storage.persisted();
    }
    return {
      supported: true,
      persisted,
      usage: Number.isFinite(estimate.usage) ? estimate.usage : null,
      quota: Number.isFinite(estimate.quota) ? estimate.quota : null
    };
  } catch {
    return { supported: false, persisted: null, usage: null, quota: null };
  }
}

// Call only from an explicit user action; browsers may deny persistent-storage requests.
export async function requestLocalPersistence() {
  if (typeof navigator === "undefined" || !navigator.storage) {
    return { supported: false, persisted: false };
  }
  if (typeof navigator.storage.persisted === "function" && await navigator.storage.persisted()) {
    return { supported: true, persisted: true };
  }
  if (typeof navigator.storage.persist !== "function") {
    return { supported: false, persisted: false };
  }
  try {
    return { supported: true, persisted: await navigator.storage.persist() };
  } catch {
    return { supported: true, persisted: false };
  }
}
