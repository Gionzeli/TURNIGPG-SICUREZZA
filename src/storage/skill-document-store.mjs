const DB_NAME_PREFIX = "turnigpg-private-documents-v1-";
const STORE_NAME = "documents";
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_BACKUP_BYTES = 12 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

/** Each Firebase account gets a separate IndexedDB database. The old shared DB is never opened or changed. */
export function skillDocumentDatabaseName(ownerId) {
  const id = String(ownerId || "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new TypeError("Identità account non disponibile: archivio allegati bloccato.");
  }
  return DB_NAME_PREFIX + id;
}

export function validateSkillDocument(file) {
  if (!file || typeof file !== "object") return { ok: false, reason: "missing" };
  const type = String(file.type || "").toLowerCase();
  const size = Number(file.size);
  const name = String(file.name || "");
  if (!ALLOWED_TYPES.has(type)) return { ok: false, reason: "type" };
  if (!Number.isFinite(size) || size <= 0 || size > MAX_FILE_BYTES) return { ok: false, reason: "size" };
  if (!name || name.length > 180) return { ok: false, reason: "name" };
  return { ok: true, type, size, name };
}

function openDatabase(ownerId) {
  const databaseName = skillDocumentDatabaseName(ownerId);
  if (!globalThis.indexedDB) return Promise.reject(new Error("Archivio documenti non disponibile in questo browser."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Apertura archivio documenti non riuscita."));
    request.onblocked = () => reject(new Error("Archivio documenti occupato da un'altra scheda."));
  });
}

async function withStore(ownerId, mode, action) {
  const db = await openDatabase(ownerId);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const store = tx.objectStore(STORE_NAME);
      let result;
      try { result = action(store); } catch (error) { reject(error); return; }
      tx.oncomplete = () => resolve(result && typeof result === "object" && "result" in result ? result.result : result);
      tx.onerror = () => reject(tx.error || new Error("Operazione archivio documenti non riuscita."));
      tx.onabort = () => reject(tx.error || new Error("Operazione archivio documenti annullata."));
    });
  } finally {
    db.close();
  }
}

export async function saveSkillDocument(ownerId, id, file) {
  skillDocumentDatabaseName(ownerId);
  const check = validateSkillDocument(file);
  if (!check.ok) throw new Error(check.reason === "type" ? "Formato non supportato: usa PDF, JPG, PNG o WebP." : check.reason === "size" ? "Il documento deve pesare al massimo 8 MB." : "Documento non valido.");
  if (!id || String(id).length > 80) throw new Error("Identificativo documento non valido.");
  const record = { id: String(id), name: check.name, type: check.type, size: check.size, blob: file, updatedAt: new Date().toISOString() };
  await withStore(ownerId, "readwrite", store => store.put(record));
  return { id: record.id, name: record.name, type: record.type, size: record.size };
}

async function getLegacySkillDocument(id) {
  if (!globalThis.indexedDB) return null;
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("turnigpg-private-documents-v1", 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Archivio storico allegati non leggibile."));
    request.onblocked = () => reject(new Error("Archivio storico allegati occupato da un'altra scheda."));
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(String(id));
      request.onsuccess = () => resolve(request.result ? { ...request.result, legacySharedStore: true } : null);
      request.onerror = () => reject(request.error || new Error("Lettura allegato storico non riuscita."));
    });
  } finally {
    db.close();
  }
}

/** Explicit, read-only inspection of a legacy attachment before user-approved recovery. */
export async function getLegacySkillDocumentForRecovery(id) {
  if (!id) return null;
  return getLegacySkillDocument(String(id));
}

export async function getSkillDocument(ownerId, id) {
  skillDocumentDatabaseName(ownerId);
  if (!id) return null;
  // Account-scoped reads never fall back to the old shared database.
  return withStore(ownerId, "readonly", store => store.get(String(id)));
}

/**
 * Explicit recovery path for an attachment from the old shared database.
 * The legacy record is never modified or deleted. Call only after the user
 * has identified the document and confirmed that it belongs in this account.
 */
export async function recoverLegacySkillDocument(ownerId, id) {
  skillDocumentDatabaseName(ownerId);
  if (!id) throw new TypeError("Identificativo documento storico non valido.");
  const legacy = await getLegacySkillDocument(String(id));
  if (!legacy) return { status: "not_found", document: null };
  if (!(legacy.blob instanceof Blob)) throw new Error("Il documento storico non contiene un file recuperabile.");
  const check = validateSkillDocument({
    name: legacy.name, type: legacy.type,
    size: Number(legacy.size || legacy.blob.size)
  });
  if (!check.ok || legacy.blob.size !== check.size) {
    throw new Error("Il documento storico non supera i controlli di formato o dimensione: nessuna copia è stata creata.");
  }
  const current = await getSkillDocument(ownerId, id);
  if (current) {
    const [existingBytes, legacyBytes] = await Promise.all([
      current.blob?.arrayBuffer?.(), legacy.blob.arrayBuffer()
    ]);
    if (!existingBytes || existingBytes.byteLength !== legacyBytes.byteLength ||
        new Uint8Array(existingBytes).some((value, index) => value !== new Uint8Array(legacyBytes)[index])) {
      throw new Error("Esiste già un documento diverso con questo identificativo nell'archivio personale: nessun dato è stato sovrascritto.");
    }
    return { status: "already_recovered", document: { id: current.id, name: current.name, type: current.type, size: current.size }, legacyPreserved: true };
  }
  const recovered = await saveSkillDocument(ownerId, String(id), new File(
    [legacy.blob], check.name, { type: check.type, lastModified: Date.now() }
  ));
  const verified = await getSkillDocument(ownerId, id);
  const [writtenBytes, sourceBytes] = await Promise.all([
    verified?.blob?.arrayBuffer?.(), legacy.blob.arrayBuffer()
  ]);
  if (!writtenBytes || writtenBytes.byteLength !== sourceBytes.byteLength ||
      new Uint8Array(writtenBytes).some((value, index) => value !== new Uint8Array(sourceBytes)[index])) {
    throw new Error("Verifica della copia storica non riuscita. L'originale storico è stato conservato.");
  }
  return { status: "recovered", document: recovered, legacyPreserved: true, verified: true };
}

export async function deleteSkillDocument(ownerId, id) {
  skillDocumentDatabaseName(ownerId);
  if (!id) return;
  await withStore(ownerId, "readwrite", store => store.delete(String(id)));
}

function toBase64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

function fromBase64(value) {
  const binary = atob(String(value || ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function exportSkillDocuments(ownerId, ids) {
  skillDocumentDatabaseName(ownerId);
  const unique = [...new Set((Array.isArray(ids) ? ids : []).filter(Boolean).map(String))];
  const output = [];
  let total = 0;
  for (const id of unique) {
    const record = await getSkillDocument(ownerId, id);
    if (!record || !(record.blob instanceof Blob)) throw new Error("Una scansione associata a una skill non è presente nell’archivio locale: non posso creare un backup incompleto.");
    const bytes = new Uint8Array(await record.blob.arrayBuffer());
    total += bytes.byteLength;
    if (total > MAX_BACKUP_BYTES) throw new Error("I documenti superano 12 MB complessivi: riduci o comprimi le scansioni prima del backup.");
    output.push({ id: record.id, ownerId: String(ownerId), name: record.name, type: record.type, size: bytes.byteLength, data: toBase64(bytes) });
  }
  return output;
}

export async function sameSkillDocumentContent(existingBlob, incomingBlob) {
  if (!(existingBlob instanceof Blob) || !(incomingBlob instanceof Blob)) return false;
  if (existingBlob.size !== incomingBlob.size || existingBlob.type !== incomingBlob.type) return false;
  const [left, right] = await Promise.all([existingBlob.arrayBuffer(), incomingBlob.arrayBuffer()]);
  const a = new Uint8Array(left), b = new Uint8Array(right);
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * Restores attachments without replacing existing records.
 * Existing identical IDs are treated as already present; different content is a hard conflict.
 * All blobs and validations are prepared before opening the write transaction.
 */
export async function restoreSkillDocuments(ownerId, items) {
  skillDocumentDatabaseName(ownerId);
  if (!Array.isArray(items)) return { documents: [], created: [] };
  if (items.length > 200) throw new Error("Il backup contiene troppi documenti allegati.");
  const prepared = [];
  const seen = new Set();
  let total = 0;
  for (const item of items) {
    if (!item || typeof item !== "object" || !item.id) throw new Error("Allegato nel backup non valido.");
    if (item.ownerId && item.ownerId !== String(ownerId)) throw new Error("Questo backup appartiene a un altro account: ripristino degli allegati bloccato.");
    const id = String(item.id);
    if (id.length > 80 || seen.has(id)) throw new Error("Il backup contiene identificativi allegato duplicati o non validi.");
    seen.add(id);
    const bytes = fromBase64(item.data);
    const file = { name: String(item.name || "documento"), type: String(item.type || "").toLowerCase(), size: bytes.byteLength };
    const check = validateSkillDocument(file);
    if (!check.ok || Number(item.size) !== bytes.byteLength) throw new Error("Un allegato del backup non supera i controlli di formato o dimensione.");
    total += bytes.byteLength;
    if (total > MAX_BACKUP_BYTES) throw new Error("Gli allegati del backup superano 12 MB complessivi.");
    prepared.push({ id, name: check.name, type: check.type, size: bytes.byteLength, blob: new Blob([bytes], { type: check.type }) });
  }

  const toInsert = [];
  const documents = [];
  for (const incoming of prepared) {
    const existing = await getSkillDocument(ownerId, incoming.id);
    if (existing) {
      if (!(await sameSkillDocumentContent(existing.blob, incoming.blob)) ||
          String(existing.type || "").toLowerCase() !== incoming.type ||
          Number(existing.size) !== incoming.size) {
        throw new Error("Esiste già un allegato diverso con identificativo " + incoming.id + ": nessun documento è stato sovrascritto.");
      }
      documents.push({ id: existing.id, name: existing.name, type: existing.type, size: existing.size });
      continue;
    }
    const record = { ...incoming, updatedAt: new Date().toISOString(), restoreToken: "backup-restore-" + Date.now() + "-" + Math.random().toString(36).slice(2) };
    toInsert.push(record);
    documents.push({ id: record.id, name: record.name, type: record.type, size: record.size });
  }

  if (toInsert.length) {
    // add() is intentionally used instead of put(): a concurrent insert causes the
    // whole IndexedDB transaction to abort rather than replacing another record.
    await withStore(ownerId, "readwrite", store => toInsert.forEach(record => store.add(record)));
  }
  return {
    documents,
    created: toInsert.map(({ id, name, type, size, updatedAt, restoreToken }) => ({ id, name, type, size, updatedAt, restoreToken }))
  };
}

/**
 * Roll back only records created by this restore operation. A record is removed
 * only when its creation marker still matches and no current skill references it.
 */
export async function removeRestoredSkillDocuments(ownerId, created, keepIds = []) {
  skillDocumentDatabaseName(ownerId);
  const candidates = Array.isArray(created) ? created.filter(item => item && item.id && item.updatedAt && item.restoreToken) : [];
  const keep = new Set((Array.isArray(keepIds) ? keepIds : []).filter(Boolean).map(String));
  if (!candidates.length) return 0;
  const db = await openDatabase(ownerId);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      let removed = 0;
      for (const candidate of candidates) {
        if (keep.has(String(candidate.id))) continue;
        const request = store.get(String(candidate.id));
        request.onsuccess = () => {
          const current = request.result;
          if (!current || current.restoreToken !== candidate.restoreToken || current.updatedAt !== candidate.updatedAt ||
              current.name !== candidate.name || current.type !== candidate.type ||
              Number(current.size) !== Number(candidate.size)) return;
          store.delete(String(candidate.id));
          removed++;
        };
      }
      tx.oncomplete = () => resolve(removed);
      tx.onerror = () => reject(tx.error || new Error("Annullamento allegati ripristinati non riuscito."));
      tx.onabort = () => reject(tx.error || new Error("Annullamento allegati ripristinati annullato."));
    });
  } finally {
    db.close();
  }
}

export async function removeOrphanedSkillDocuments(ownerId, keepIds) {
  const keep = new Set((Array.isArray(keepIds) ? keepIds : []).filter(Boolean).map(String));
  const db = await openDatabase(ownerId);
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        if (!keep.has(String(cursor.value.id))) cursor.delete();
        cursor.continue();
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Pulizia allegati non riuscita."));
      tx.onabort = () => reject(tx.error || new Error("Pulizia allegati annullata."));
    });
  } finally {
    db.close();
  }
}

export const SKILL_DOCUMENT_LIMITS = Object.freeze({ maxFileBytes: MAX_FILE_BYTES, maxBackupBytes: MAX_BACKUP_BYTES });
