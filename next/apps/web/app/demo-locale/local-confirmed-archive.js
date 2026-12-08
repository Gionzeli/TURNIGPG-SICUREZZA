const DB_NAME = "turnigpg-local-confirmed-data";
const STORE_NAME = "confirmed-records";
const DB_VERSION = 1;

function openDatabase() {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Questo browser non supporta il salvataggio locale dei dati."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "documentKey" });
        store.createIndex("savedAt", "savedAt");
        store.createIndex("documentType", "documentType");
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error("Impossibile aprire l'archivio dei dati."));
    request.onblocked = () => reject(new Error("Archivio dati occupato da un'altra scheda. Chiudi le altre schede di Turni GPG e riprova."));
  });
}

function readableError(error) {
  if (error?.name === "QuotaExceededError") {
    return new Error("Spazio locale esaurito: esporta i dati e libera spazio sul dispositivo.");
  }
  if (error?.name === "SecurityError") {
    return new Error("Il browser ha bloccato il salvataggio locale. Controlla le impostazioni di privacy.");
  }
  return error instanceof Error ? error : new Error("Salvataggio locale non riuscito.");
}

async function runStore(mode, action) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      let result;
      let settled = false;
      const fail = error => {
        if (settled) return;
        settled = true;
        reject(readableError(error));
      };
      try {
        const tx = db.transaction(STORE_NAME, mode);
        const request = action(tx.objectStore(STORE_NAME));
        if (request) {
          request.onsuccess = () => { result = request.result; };
          request.onerror = () => fail(request.error);
        }
        tx.oncomplete = () => {
          if (settled) return;
          settled = true;
          resolve(result);
        };
        tx.onerror = () => fail(tx.error);
        tx.onabort = () => fail(tx.error || new Error("Transazione locale interrotta."));
      } catch (error) {
        fail(error);
      }
    });
  } finally {
    db.close();
  }
}

export function saveConfirmedDocument({ documentKey, documentType, sourceFile, rows }) {
  if (!documentKey || typeof documentKey !== "string" ||
      !["payslip", "shift_roster"].includes(documentType) ||
      !Array.isArray(rows) || !rows.every(row => row && typeof row === "object" && row.confirmed === true)) {
    return Promise.reject(new Error("Dati confermati incompleti."));
  }
  return runStore("readwrite", store => store.put({
    documentKey, documentType, sourceFile, rows,
    savedAt: new Date().toISOString()
  }));
}

export function listConfirmedDocuments() {
  return runStore("readonly", store => store.getAll()).then(records =>
    records.sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)))
  );
}

export function deleteConfirmedDocument(documentKey) {
  return runStore("readwrite", store => store.delete(documentKey));
}
