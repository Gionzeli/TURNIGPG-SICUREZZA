/* Fascicoli fiscali locali: DB dedicato, nessuna sincronizzazione o rete. */
import { createTaxCase, normalizeTaxCase, validateTaxYear } from "./tax-case.mjs";
import { TAX_DATABASE_NAME, TAX_DATABASE_VERSION } from "./income-map-storage.mjs";
const CASES = "taxCases";
const SETTINGS = "settings";
const CURRENT_KEY = "current-tax-case";
const currentKeyFor = profileId => CURRENT_KEY + ":" + String(profileId || "personal-default");
const DEFAULT_PROFILE = "personal-default";
function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error("IndexedDB non disponibile su questo dispositivo."));
    const request = indexedDB.open(TAX_DATABASE_NAME, TAX_DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CASES)) db.createObjectStore(CASES, { keyPath: "id" });
      if (!db.objectStoreNames.contains(SETTINGS)) db.createObjectStore(SETTINGS, { keyPath: "id" });
      if (!db.objectStoreNames.contains("incomeMaps")) db.createObjectStore("incomeMaps", { keyPath: "id" });
      if (!db.objectStoreNames.contains("taxDocuments")) db.createObjectStore("taxDocuments", { keyPath: "id" });
      if (!db.objectStoreNames.contains("taxDocumentReads")) db.createObjectStore("taxDocumentReads", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Impossibile aprire il fascicolo fiscale locale."));
    request.onblocked = () => reject(new Error("Chiudi le altre schede dell'app per aggiornare l'archivio fiscale."));
  });
}
export async function listTaxCases(profileId = DEFAULT_PROFILE) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CASES, "readonly");
      const req = tx.objectStore(CASES).getAll();
      req.onsuccess = () => resolve(req.result.map(normalizeTaxCase).filter(item => item && (item.profileId || DEFAULT_PROFILE) === profileId).sort((a,b)=>b.taxYear-a.taxYear));
      req.onerror = () => reject(req.error || new Error("Elenco dei fascicoli non disponibile."));
      tx.onabort = () => reject(tx.error || new Error("Lettura dei fascicoli interrotta."));
    });
  } finally { db.close(); }
}
export async function getCurrentTaxCase(profileId = DEFAULT_PROFILE) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([CASES, SETTINGS], "readonly");
      const settings = tx.objectStore(SETTINGS);\n      const req = settings.get(currentKeyFor(profileId));
      req.onsuccess = () => {
        const id = req.result?.caseId;
        if (!id) { resolve(null); return; }
        const caseReq = tx.objectStore(CASES).get(id);
        caseReq.onsuccess = () => { const item = normalizeTaxCase(caseReq.result); resolve(item && (item.profileId || DEFAULT_PROFILE) === profileId ? item : null); };
        caseReq.onerror = () => reject(caseReq.error || new Error("Fascicolo corrente non leggibile."));
      };
      req.onerror = () => reject(req.error || new Error("Impostazione del fascicolo non leggibile."));
      tx.onabort = () => reject(tx.error || new Error("Lettura del fascicolo interrotta."));
    });
  } finally { db.close(); }
}
export async function openTaxCase(taxYear, profileId = DEFAULT_PROFILE) {
  const year = validateTaxYear(taxYear);
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([CASES, SETTINGS], "readwrite");
      const store = tx.objectStore(CASES);
      const req = store.getAll();
      let selected = null;
      req.onsuccess = () => {
        selected = req.result.map(normalizeTaxCase).find(item => item?.taxYear === year) || createTaxCase(year);
        if (!req.result.some(item => item?.id === selected.id)) store.add(selected);
        tx.objectStore(SETTINGS).put({ id: CURRENT_KEY, caseId: selected.id, updatedAt: new Date().toISOString() });
      };
      req.onerror = () => reject(req.error || new Error("Impossibile cercare il fascicolo per l'anno scelto."));
      tx.oncomplete = () => resolve(normalizeTaxCase(selected));
      tx.onerror = () => reject(tx.error || new Error("Creazione/apertura del fascicolo non riuscita."));
      tx.onabort = () => reject(tx.error || new Error("Creazione/apertura del fascicolo interrotta."));
    });
  } finally { db.close(); }
}
export async function selectTaxCase(caseId, profileId = DEFAULT_PROFILE) {
  if (typeof caseId !== "string" || !caseId) throw new TypeError("Fascicolo non valido.");
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([CASES, SETTINGS], "readwrite");
      const req = tx.objectStore(CASES).get(caseId);
      let selected = null;
      req.onsuccess = () => {
        selected = normalizeTaxCase(req.result);
        if (!selected) { tx.abort(); return; }
        tx.objectStore(SETTINGS).put({ id: CURRENT_KEY, caseId, updatedAt: new Date().toISOString() });
      };
      req.onerror = () => reject(req.error || new Error("Fascicolo non trovato."));
      tx.oncomplete = () => resolve(selected);
      tx.onerror = () => reject(tx.error || new Error("Selezione del fascicolo non riuscita."));
      tx.onabort = () => reject(tx.error || new Error("Fascicolo non trovato."));
    });
  } finally { db.close(); }
}
