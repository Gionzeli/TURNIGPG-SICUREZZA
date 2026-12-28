import { DatabaseError, DB_ERROR_CODES, toDatabaseError } from "../database/database-errors.js";
import { abortTransaction, transactionToPromise } from "../database/database-transactions.js";

const ALLOWED_TYPES = new Set(["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato"]);

function fail(message, code = DB_ERROR_CODES.VALIDATION_FAILED) {
  throw new DatabaseError(code, message);
}

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  fail("Generatore casuale sicuro non disponibile.", DB_ERROR_CODES.UNAVAILABLE);
}

function validRecord(record) {
  if (!record || typeof record !== "object" || Array.isArray(record) ||
      Object.keys(record).some(key => !["sourceIndex", "data"].includes(key)) ||
      !Number.isSafeInteger(record.sourceIndex) || record.sourceIndex < 0 ||
      !record.data || typeof record.data !== "object" || Array.isArray(record.data)) return false;
  const data = record.data;
  const keys = ["date", "type", "post", "start_time", "end_time", "is_night", "is_sunday",
    "is_piantonato", "is_rest_not_enjoyed", "rest_not_enjoyed_type", "has_meal_voucher", "hours"];
  if (Object.keys(data).some(key => !keys.includes(key)) ||
      typeof data.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return false;
  const [year, month, day] = data.date.split("-").map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return false;
  const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!ALLOWED_TYPES.has(data.type) || typeof data.post !== "string" || data.post.length > 80 ||
      (data.start_time !== "" && !timePattern.test(data.start_time)) ||
      (data.end_time !== "" && !timePattern.test(data.end_time)) ||
      ((data.start_time === "") !== (data.end_time === "")) ||
      (data.start_time !== "" && data.start_time === data.end_time) ||
      !["is_night", "is_sunday", "is_piantonato", "is_rest_not_enjoyed", "has_meal_voucher"].every(key => typeof data[key] === "boolean") ||
      (data.rest_not_enjoyed_type !== undefined && !["", "settimanale", "compensativo"].includes(data.rest_not_enjoyed_type)) ||
      typeof data.hours !== "number" || !Number.isFinite(data.hours) || data.hours < 0 || data.hours > 48) return false;
  return true;
}
function validIndexedEntry(item) {
  return !!item && typeof item === "object" && !Array.isArray(item) &&
    Number.isSafeInteger(item.index) && item.index >= 0 &&
    typeof item.reason === "string" && item.reason.length > 0 && item.reason.length <= 240 &&
    Object.keys(item).every(key => key === "index" || key === "reason");
}

function signature(data) {
  return JSON.stringify([data.date, data.type, data.start_time, data.end_time, data.hours,
    data.is_night, data.is_sunday, data.is_piantonato, data.is_rest_not_enjoyed,
    data.rest_not_enjoyed_type ?? "", data.has_meal_voucher, data.post]);
}

function timeKey(data) {
  return JSON.stringify([data.date, data.start_time, data.end_time]);
}

export class LegacyShiftImportService {
  constructor({ db, accountContext, lifecycleCoordinator }) {
    if (!db || !accountContext || !lifecycleCoordinator) {
      fail("Servizio di importazione legacy non configurato.");
    }
    for (const store of ["shifts", "history", "migration_jobs", "migration_quarantine"]) {
      if (!db.objectStoreNames.contains(store)) fail(`Object store non disponibile: ${store}.`);
    }
    this.db = db;
    this.accountContext = accountContext;
    this.lifecycle = lifecycleCoordinator;
  }

  async importPlan(plan, { confirmed = false } = {}) {
    if (confirmed !== true) fail("È necessario confermare esplicitamente l'importazione.", DB_ERROR_CODES.ACCESS_DENIED);
    if (!plan || plan.mode !== "explicit-import-plan" || plan.source !== "legacy-unencrypted-export" ||
        plan.writesPerformed !== false ||
        Object.keys(plan).some(key => !["mode", "source", "eligibleCount", "quarantined", "excluded", "records", "writesPerformed"].includes(key)) ||
        !Array.isArray(plan.records) || !Array.isArray(plan.quarantined) || !Array.isArray(plan.excluded) ||
        plan.records.length > 5000 || plan.quarantined.length > 5000 || plan.excluded.length > 5000 ||
        plan.eligibleCount !== plan.records.length ||
        plan.records.length + plan.quarantined.length + plan.excluded.length < 1 || !plan.records.every(validRecord) ||
        !plan.quarantined.every(validIndexedEntry) || !plan.excluded.every(validIndexedEntry)) {
      fail("Piano di importazione non valido o non più supportato.");
    }

    const sourceIndexes = [
      ...plan.records.map(record => record.sourceIndex),
      ...plan.quarantined.map(item => item.index),
      ...plan.excluded.map(item => item.index)
    ];
    if (new Set(sourceIndexes).size !== sourceIndexes.length) {
      fail("Il piano contiene indici sorgente duplicati.");
    }

    const capture = this.lifecycle.capture();
    const account = this.accountContext.requireActive();
    if (account.identitySource !== "firebase" || account.accountId !== capture.accountId ||
        !account.uid || !Number.isFinite(account.expiresAt) || account.expiresAt <= Date.now()) {
      fail("L'importazione richiede una sessione Firebase verificata e attiva.", DB_ERROR_CODES.ACCESS_DENIED);
    }

    const transaction = this.db.transaction(
      ["shifts", "history", "migration_jobs", "migration_quarantine"], "readwrite"
    );
    const done = transactionToPromise(transaction);
    done.catch(() => {});
    const untrack = this.lifecycle.registerDisposable(() => abortTransaction(transaction));
    const shifts = transaction.objectStore("shifts");
    const history = transaction.objectStore("history");
    const jobs = transaction.objectStore("migration_jobs");
    const quarantine = transaction.objectStore("migration_quarantine");
    const existingRequest = shifts.index("accountId").getAll(account.accountId);
    let outcome = null;
    let operationError = null;

    existingRequest.onsuccess = () => {
      if (!this.lifecycle.isCurrent(capture)) {
        operationError = new DatabaseError(DB_ERROR_CODES.ACCESS_DENIED, "Sessione cambiata durante l'importazione.");
        abortTransaction(transaction);
        return;
      }
      try {
        const existing = existingRequest.result ?? [];
        const existingSignatures = new Set(existing.map(item => signature(item.data)));
        const existingTimes = new Set(existing.map(item => timeKey(item.data)));
        const seenSignatures = new Set();
        const seenTimes = new Set();
        const now = new Date().toISOString();
        let importedCount = 0;
        let quarantinedCount = 0;

        const addQuarantine = (sourceIndex, reason, noteCode) => {
          quarantine.add({
            id: createId(), accountId: account.accountId, createdAt: now, updatedAt: now,
            revision: 1, schemaVersion: 1,
            data: { itemType: "shift", sourceIndex, reason, resolutionStatus: "pending", noteCode }
          });
          quarantinedCount += 1;
        };

        for (const item of plan.quarantined) {
          if (!item || !Number.isSafeInteger(item.index) || item.index < 0) continue;
          addQuarantine(item.index, "invalid-data", "legacy-invalid-record");
        }

        for (const record of plan.records) {
          if (!this.lifecycle.isCurrent(capture)) {
            throw new DatabaseError(DB_ERROR_CODES.ACCESS_DENIED, "Sessione scaduta o cambiata durante l'importazione.");
          }
          const data = record.data;
          const sig = signature(data);
          const time = timeKey(data);
          if (data.post.trim()) {
            addQuarantine(record.sourceIndex, "manual-review", "free-text-not-imported");
            continue;
          }
          if (existingSignatures.has(sig) || seenSignatures.has(sig)) {
            addQuarantine(record.sourceIndex, "duplicate", "matching-shift-exists");
            continue;
          }
          if (existingTimes.has(time) || seenTimes.has(time)) {
            addQuarantine(record.sourceIndex, "conflict", "same-date-time-conflict");
            continue;
          }

          const id = createId();
          shifts.add({
            id, accountId: account.accountId, createdAt: now, updatedAt: now,
            revision: 1, schemaVersion: 1, data: { ...data, rest_not_enjoyed_type: data.rest_not_enjoyed_type ?? "", post: "" }
          });
          history.add({
            id: createId(), accountId: account.accountId, createdAt: now, updatedAt: now,
            revision: 1, schemaVersion: 1,
            data: { entityType: "shift", entityId: id, action: "create", newRevision: 1 }
          });
          seenSignatures.add(sig);
          seenTimes.add(time);
          importedCount += 1;
        }

        if (!this.lifecycle.isCurrent(capture)) {
          throw new DatabaseError(DB_ERROR_CODES.ACCESS_DENIED, "Sessione scaduta o cambiata prima della registrazione del job.");
        }
        const jobId = createId();
        jobs.add({
          id: jobId, accountId: account.accountId, createdAt: now, updatedAt: now,
          revision: 1, schemaVersion: 1,
          data: {
            status: "completed", mode: "explicit-import",
            sourceCount: plan.records.length + plan.quarantined.length + plan.excluded.length,
            processedCount: importedCount, quarantinedCount, errorCode: ""
          }
        });
        outcome = Object.freeze({ jobId, importedCount, quarantinedCount, writesPerformed: true, storage: "local-indexeddb" });
      } catch (error) {
        operationError = error;
        abortTransaction(transaction);
      }
    };

    try {
      await done;
      return outcome;
    } catch (error) {
      abortTransaction(transaction);
      await done.catch(() => {});
      if (operationError) throw operationError;
      throw toDatabaseError(error);
    } finally {
      untrack();
    }
  }
}
