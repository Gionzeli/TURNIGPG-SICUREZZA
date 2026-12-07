const DB_NAME = "turnigpg-local-documents";
const STORE_NAME = "original-pdfs";
const DB_VERSION = 1;

function openDatabase() {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Archivio locale non supportato da questo browser."));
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
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Impossibile aprire l'archivio locale."));
  });
}

async function withStore(mode, action) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode);
      const request = action(transaction.objectStore(STORE_NAME));
      let result;
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error || new Error("Operazione sull'archivio non riuscita."));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error || new Error("Operazione sull'archivio non riuscita."));
      transaction.onabort = () => reject(transaction.error || new Error("Operazione annullata: spazio locale insufficiente."));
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
