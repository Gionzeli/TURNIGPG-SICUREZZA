/* Fascicoli fiscali locali: DB dedicato, nessuna sincronizzazione o rete. */
import { createTaxCase, normalizeTaxCase, validateTaxYear } from "./tax-case.mjs";
import { TAX_DATABASE_NAME, TAX_DATABASE_VERSION } from "./income-map-storage.mjs";
const CASES = "taxCases";
const SETTINGS = "settings";
const CURRENT_KEY = "current-tax-case";
const DEFAULT_PROFILE = "personal-default";
const currentKeyFor = profileId => CURRENT_KEY + ":" + String(profileId || DEFAULT_PROFILE);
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
      req.onsuccess = () => resolve(req.result.map(normalizeTaxCase).filter(item => item && item.profileId === profileId).sort((a,b)=>b.taxYear-a.taxYear));
      req.onerror = () => reject(req.error || new Error("Elenco dei fascicoli non disponibile."));
      tx.onabort = () => reject(tx.error || new Error("Lettura dei fascicoli interrotta."));
    });
  } finally { db.close(); }
}
export async function getCurrentTaxCase(profileId = DEFAULT_PROFILE) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([CASES, SETTINGS], "readwrite");
      const settings = tx.objectStore(SETTINGS);
      const req = settings.get(currentKeyFor(profileId));
      req.onsuccess = () => {
        const useLegacy = profileId === DEFAULT_PROFILE && !req.result;
        const legacyRequest = useLegacy ? settings.get(CURRENT_KEY) : null;
        const readCase = setting => {
          const id = setting?.caseId;
          if (!id) { resolve(null); return; }
          const caseReq = tx.objectStore(CASES).get(id);
          caseReq.onsuccess = () => {
            const item = normalizeTaxCase(caseReq.result);
            if (item && item.profileId === profileId && useLegacy) settings.put({ id: currentKeyFor(profileId), caseId: id, updatedAt: new Date().toISOString() });
            resolve(item && item.profileId === profileId ? item : null);
          };
          caseReq.onerror = () => reject(caseReq.error || new Error("Fascicolo corrente non leggibile."));
        };
        if (legacyRequest) {
          legacyRequest.onsuccess = () => readCase(legacyRequest.result);
          legacyRequest.onerror = () => reject(legacyRequest.error || new Error("Impostazione del fascicolo non leggibile."));
        } else readCase(req.result);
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
        selected = req.result.map(normalizeTaxCase).find(item => item?.taxYear === year && item.profileId === profileId) || { ...createTaxCase(year), profileId };
        if (!req.result.some(item => item?.id === selected.id)) store.add(selected);
        tx.objectStore(SETTINGS).put({ id: currentKeyFor(profileId), caseId: selected.id, updatedAt: new Date().toISOString() });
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
        if (!selected || selected.profileId !== profileId) { tx.abort(); return; }
        tx.objectStore(SETTINGS).put({ id: currentKeyFor(profileId), caseId, updatedAt: new Date().toISOString() });
      };
      req.onerror = () => reject(req.error || new Error("Fascicolo non trovato."));
      tx.oncomplete = () => resolve(selected);
      tx.onerror = () => reject(tx.error || new Error("Selezione del fascicolo non riuscita."));
      tx.onabort = () => reject(tx.error || new Error("Fascicolo non trovato o appartenente a un altro profilo."));
    });
  } finally { db.close(); }
}
