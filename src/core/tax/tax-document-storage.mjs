/* File e metadati fiscali sono conservati insieme in IndexedDB, solo sul dispositivo. */
import { TAX_DATABASE_NAME, TAX_DATABASE_VERSION } from "./income-map-storage.mjs";
import { createTaxDocumentRecord, normalizeTaxDocument, validateTaxDocumentInput } from "./tax-document.mjs";
const STORE = "taxDocuments";
function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error("Archivio locale non disponibile: IndexedDB non è supportato."));
    const request = indexedDB.open(TAX_DATABASE_NAME, TAX_DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("incomeMaps")) db.createObjectStore("incomeMaps", { keyPath: "id" });
      if (!db.objectStoreNames.contains("taxCases")) db.createObjectStore("taxCases", { keyPath: "id" });
      if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains("taxDocumentReads")) db.createObjectStore("taxDocumentReads", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Impossibile aprire l’archivio documenti."));
    request.onblocked = () => reject(new Error("Chiudi le altre schede dell’app per aggiornare l’archivio fiscale."));
  });
}
function checksumFile(file) {
  if (!globalThis.crypto?.subtle) throw new Error("La verifica locale dei duplicati non è disponibile in questo browser sicuro. Nessun file è stato salvato.");
  return file.arrayBuffer().then(buffer => crypto.subtle.digest("SHA-256", buffer)).then(hash =>
    Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("")
  );
}
function makeId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return "doc-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2,10);
}
function requestResult(request, message) {
  return new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error(message));
  });
}
export async function listTaxDocuments(caseId) {
  if (!caseId) return [];
  const db = await openDatabase();
  try {
    const records = await new Promise((resolve,reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error || new Error("Elenco documenti non disponibile."));
      tx.onabort = () => reject(tx.error || new Error("Lettura documenti interrotta."));
    });
    return records.filter(item => item.caseId === caseId).map(normalizeTaxDocument).filter(Boolean)
      .sort((a,b) => String(b.importedAt).localeCompare(String(a.importedAt)));
  } finally { db.close(); }
}
export async function findTaxDocumentDuplicate(caseId, checksum) {
  const docs = await listTaxDocuments(caseId);
  return docs.find(item => item.checksum === checksum) || null;
}
export async function saveTaxDocument({ caseId, file, metadata }) {
  const fileInfo = validateTaxDocumentInput(file);
  const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const starts = (...bytes) => bytes.every((byte,index) => signature[index] === byte);
  const validMagic =
    fileInfo.mimeType === "application/pdf" && starts(0x25,0x50,0x44,0x46,0x2d) ||
    fileInfo.mimeType === "image/png" && starts(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a) ||
    fileInfo.mimeType === "image/jpeg" && starts(0xff,0xd8,0xff) ||
    fileInfo.mimeType === "image/webp" && starts(0x52,0x49,0x46,0x46) && signature[8] === 0x57 && signature[9] === 0x45 && signature[10] === 0x42 && signature[11] === 0x50;
  if (!validMagic) throw new Error("Il contenuto del file non corrisponde al formato dichiarato. Nessun dato è stato salvato.");
  const cleanMetadata = { ...metadata, taxYear: Number(metadata?.taxYear) };
  const checksum = await checksumFile(file);
  const duplicate = await findTaxDocumentDuplicate(caseId, checksum);
  if (duplicate) return { duplicate, document: null };
  const db = await openDatabase();
  try {
    const previous = cleanMetadata.supersedesDocumentId
      ? await requestResult(db.transaction(STORE, "readonly").objectStore(STORE).get(cleanMetadata.supersedesDocumentId), "Versione precedente non leggibile.")
      : null;
    if (cleanMetadata.supersedesDocumentId && (!previous || previous.caseId !== caseId)) {
      throw new Error("Il documento da sostituire non appartiene a questo fascicolo.");
    }
    const id = makeId();
    const record = createTaxDocumentRecord({
      caseId, fileInfo, metadata: cleanMetadata, checksum, id,
      familyId: previous?.familyId || id
    });
    if (!record) throw new Error("Metadati del documento non validi.");
    await new Promise((resolve,reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).add({ ...record, file });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Salvataggio del documento non riuscito."));
      tx.onabort = () => reject(tx.error || new Error("Salvataggio del documento interrotto."));
    });
    return { duplicate: null, document: record };
  } finally { db.close(); }
}
export async function getTaxDocumentFile(caseId, documentId) {
  const db = await openDatabase();
  try {
    const record = await requestResult(db.transaction(STORE, "readonly").objectStore(STORE).get(documentId), "Documento non leggibile.");
    if (!record || record.caseId !== caseId || !(record.file instanceof Blob)) throw new Error("Documento non trovato in questo fascicolo.");
    return { file: record.file, document: normalizeTaxDocument(record) };
  } finally { db.close(); }
}
export async function deleteTaxDocument(caseId, documentId) {
  const db = await openDatabase();
  try {
    const existing = await requestResult(db.transaction(STORE, "readonly").objectStore(STORE).get(documentId), "Documento non leggibile.");
    if (!existing || existing.caseId !== caseId) throw new Error("Documento non trovato in questo fascicolo.");
    await new Promise((resolve,reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(documentId);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Eliminazione non riuscita."));
      tx.onabort = () => reject(tx.error || new Error("Eliminazione interrotta."));
    });
  } finally { db.close(); }
}
