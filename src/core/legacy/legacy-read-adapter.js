import { DatabaseError, DB_ERROR_CODES } from "../database/database-errors.js";

const PARAMETER_KEYS = [
  "paga_base", "scatti", "altre_fisse", "ore_mensili", "ore_turno", "straordinario_perc",
  "straordinario_ora", "notturno_turno", "piantonato_turno", "domenica_ora",
  "riposo_non_goduto", "buono_pasto", "inps_rate", "irpef_rate", "sindacato",
  "cessione", "altre_trattenute"
];
const PROFILE_KEYS = ["ccnl", "section", "level", "role", "effective_date"];
const SHIFT_TYPES = new Set(["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato", "riposo", "riposo_compensativo", "ferie", "permesso", "malattia"]);
const SHIFT_FLAGS = ["is_night", "is_sunday", "is_piantonato", "is_rest_not_enjoyed", "has_meal_voucher"];
const SHIFT_FIELDS = ["date", "type", "post", "start_time", "end_time", ...SHIFT_FLAGS, "rest_not_enjoyed_type", "hours", "id"];

function invalid(message) {
  throw new DatabaseError(DB_ERROR_CODES.VALIDATION_FAILED, message);
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function isRealDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  // setUTCFullYear avoids Date.UTC's special handling of years 0–99.
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function validTime(value) {
  return value === "" || (typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));
}

function validateProfileSection(value) {
  if (value !== undefined && !isObject(value)) return "La sezione profile non è un oggetto semplice.";
  const profile = value ?? {};
  for (const key of Object.keys(profile)) {
    if (!PROFILE_KEYS.includes(key)) return `Campo profilo non riconosciuto: ${key}.`;
  }
  for (const key of PROFILE_KEYS) {
    const item = profile[key] ?? "";
    if (typeof item !== "string" || item.length > 120) return `Valore profilo non valido: ${key}.`;
  }
  if (profile.effective_date && !isRealDate(profile.effective_date)) return "Data di decorrenza inesistente o non valida.";
  return null;
}

function validateParams(value) {
  if (value !== undefined && !isObject(value)) return "La sezione params non è un oggetto semplice.";
  const params = value ?? {};
  for (const [key, item] of Object.entries(params)) {
    if (!PARAMETER_KEYS.includes(key)) return `Parametro non riconosciuto: ${key}.`;
    if (typeof item !== "number" || !Number.isFinite(item) || item < 0) return `Parametro non numerico o negativo: ${key}.`;
    if (["straordinario_perc", "inps_rate", "irpef_rate"].includes(key) && item > 100) return `Percentuale fuori intervallo: ${key}.`;
  }
  return null;
}

function inspectShift(item, index, seenIds) {
  const quarantine = reason => ({ index, reason, raw: item });
  if (!isObject(item)) return quarantine("Il turno non è un oggetto semplice.");
  if (!isRealDate(item.date)) return quarantine("Data turno inesistente o non valida.");
  if (!SHIFT_TYPES.has(item.type)) return quarantine("Tipo turno non riconosciuto.");
  if (typeof (item.post ?? "") !== "string" || (item.post ?? "").length > 80) return quarantine("Sede/nota non valida o oltre 80 caratteri.");
  if (!validTime(item.start_time ?? "") || !validTime(item.end_time ?? "")) return quarantine("Orario non valido.");
  if (typeof (item.hours ?? 0) !== "number" || !Number.isFinite(item.hours ?? 0) || (item.hours ?? 0) < 0 || (item.hours ?? 0) > 48) {
    return quarantine("Ore non numeriche o fuori intervallo 0–48.");
  }
  for (const key of SHIFT_FLAGS) {
    if (item[key] !== undefined && typeof item[key] !== "boolean") return quarantine(`Indicatore ${key} non booleano; richiede verifica.`);
  }
  if (item.rest_not_enjoyed_type !== undefined && !["", "settimanale", "compensativo"].includes(item.rest_not_enjoyed_type)) {
    return quarantine("Categoria del riposo non goduto non riconosciuta.");
  }
  const unknown = Object.keys(item).filter(key => !SHIFT_FIELDS.includes(key));
  if (unknown.length) return quarantine(`Campi aggiuntivi da mappare esplicitamente: ${unknown.join(", ")}.`);
  let id = null;
  if (item.id !== undefined && item.id !== null && String(item.id)) {
    id = String(item.id).replace(/[^\w-]/g, "");
    if (!id || id.length > 200) return quarantine("Identificativo turno non valido dopo la normalizzazione legacy.");
    if (seenIds.has(id)) return quarantine("Identificativo turno duplicato dopo la normalizzazione legacy.");
    seenIds.add(id);
  }
  const normalized = {
    date: item.date,
    type: item.type,
    post: item.post ?? "",
    start_time: item.start_time ?? "",
    end_time: item.end_time ?? "",
    is_night: item.is_night ?? false,
    is_sunday: item.is_sunday ?? false,
    is_piantonato: item.is_piantonato ?? false,
    is_rest_not_enjoyed: item.is_rest_not_enjoyed ?? false,
    rest_not_enjoyed_type: item.rest_not_enjoyed_type ?? "",
    has_meal_voucher: item.has_meal_voucher ?? false,
    hours: item.hours ?? 0
  };
  return { index, legacyId: id, normalized, warnings: id !== null && id !== item.id ? ["L'ID verrà normalizzato come nel vecchio cleanShift."] : [] };
}

/**
 * Analizza una stringa JSON esportata dalla chiave legacy tg_online_v1.
 * Non legge LocalStorage, non apre IndexedDB e non scrive né modifica dati.
 */
export function inspectLegacySnapshot(rawJson) {
  if (typeof rawJson !== "string" || !rawJson.trim()) invalid("Snapshot legacy vuoto o non testuale.");
  let source;
  try { source = JSON.parse(rawJson); }
  catch { invalid("Snapshot legacy non è JSON valido."); }
  if (!isObject(source)) invalid("Snapshot legacy deve contenere un oggetto JSON.");
  for (const key of Object.keys(source)) {
    if (!["params", "profile", "shifts"].includes(key)) invalid(`Sezione legacy non riconosciuta: ${key}.`);
  }
  if (source.shifts !== undefined && !Array.isArray(source.shifts)) invalid("La sezione shifts deve essere un array.");

  const paramsError = validateParams(source.params);
  const profileError = validateProfileSection(source.profile);
  const seenIds = new Set();
  const shiftResults = (source.shifts ?? []).map((item, index) => inspectShift(item, index, seenIds));
  const ready = shiftResults.filter(item => !item.reason);
  const quarantined = shiftResults.filter(item => item.reason);
  const warnings = [];
  if (source.params?.ore_turno === 7.15) warnings.push("ore_turno vale 7,15: il vecchio runtime può correggerlo automaticamente a 7,25; nessuna correzione è stata applicata.");
  if (source.params?.ore_turno === 12) warnings.push("ore_turno vale 12: il vecchio runtime può correggerlo automaticamente a 7,25; nessuna correzione è stata applicata.");
  if (paramsError) warnings.push(paramsError);
  if (profileError) warnings.push(profileError);

  return Object.freeze({
    source: "tg_online_v1",
    mode: "read-only-preview",
    importable: !paramsError && !profileError && quarantined.length === 0,
    profile: {
      valid: !paramsError && !profileError,
      params: isObject(source.params) ? { ...source.params } : {},
      profile: isObject(source.profile) ? { ...source.profile } : {},
      errors: [paramsError, profileError].filter(Boolean)
    },
    shifts: { total: shiftResults.length, ready, quarantined },
    warnings,
    writesPerformed: false
  });
}

const EXTRA_TOP_KEYS = new Set(["quota", "real", "tpl", "leavePayslip", "skills", "pin", "salt", "name", "role", "mig", "onb", "it"]);

function finiteNonNegative(value) {
  const number = Number(value);
  return value !== null && value !== undefined && Number.isFinite(number) && number >= 0 ? number : null;
}

/**
 * Analizza la chiave tg_extra_v1 senza restituire PIN hash o salt.
 * Nessun accesso a LocalStorage/IndexedDB e nessuna scrittura.
 */
export function inspectLegacyExtras(rawJson) {
  if (typeof rawJson !== "string" || !rawJson.trim()) invalid("Snapshot extra legacy vuoto o non testuale.");
  let source;
  try { source = JSON.parse(rawJson); }
  catch { invalid("Snapshot extra legacy non è JSON valido."); }
  if (!isObject(source)) invalid("Snapshot extra legacy deve contenere un oggetto JSON.");

  const warnings = Object.keys(source).filter(key => !EXTRA_TOP_KEYS.has(key)).map(key => `Campo extra non riconosciuto: ${key}.`);
  const quotaSource = isObject(source.quota) ? source.quota : {};
  if (source.quota !== undefined && !isObject(source.quota)) warnings.push("La sezione quota non è un oggetto.");
  const quota = {};
  for (const field of ["ferie", "perm"]) {
    const parsed = finiteNonNegative(quotaSource[field]);
    quota[field] = parsed ?? 0;
    if (quotaSource[field] !== undefined && parsed === null) warnings.push(`Quota ${field} non valida: il valore non viene considerato attendibile.`);
  }
  const real = {};
  if (isObject(source.real)) {
    for (const [month, value] of Object.entries(source.real)) {
      if (/^\d{4}-\d{2}$/.test(month) && finiteNonNegative(value) !== null) real[month] = Number(value);
      else warnings.push(`Valore mensile extra da verificare: ${month}.`);
    }
  } else if (source.real !== undefined) warnings.push("La sezione real non è un oggetto.");

  const templates = [];
  const templatesQuarantined = [];
  if (Array.isArray(source.tpl)) {
    source.tpl.forEach((item, index) => {
      if (index >= 12) {
        templatesQuarantined.push({ index, reason: "Modello oltre il limite di 12: richiede revisione, non viene scartato." });
        return;
      }
      if (!isObject(item) || !SHIFT_TYPES.has(item.type)) {
        templatesQuarantined.push({ index, reason: "Modello turno non valido." });
        return;
      }
      if (!validTime(item.st ?? "") || !validTime(item.en ?? "") ||
          typeof (item.post ?? "") !== "string" || (item.post ?? "").length > 80) {
        templatesQuarantined.push({ index, reason: "Orario o sede modello non validi." });
        return;
      }
      const flags = ["n", "sun", "p", "rs", "mv"];
      if (flags.some(key => item[key] !== undefined && typeof item[key] !== "boolean")) {
        templatesQuarantined.push({ index, reason: "Indicatori modello non booleani." });
        return;
      }
      templates.push({
        type: item.type, post: item.post ?? "", st: item.st ?? "", en: item.en ?? "",
        n: item.n ?? false, sun: item.sun ?? false, p: item.p ?? false,
        rs: item.rs ?? false, mv: item.mv ?? false
      });
    });
  } else if (source.tpl !== undefined) warnings.push("La sezione tpl non è un array.");

  const skills = [];
  const skillsQuarantined = [];
  if (Array.isArray(source.skills)) {
    source.skills.forEach((item, index) => {
      const quarantine = reason => skillsQuarantined.push({ index, reason });
      if (index >= 200) {
        quarantine("Voce oltre il limite di 200: richiede revisione, non viene scartata.");
        return;
      }
      if (!isObject(item) || typeof item.title !== "string" || !item.title.trim() || item.title.length > 100) {
        quarantine("Voce formazione senza titolo valido o oltre 100 caratteri.");
        return;
      }
      const allowedSkillFields = new Set(["id", "type", "title", "issuer", "date", "expiry", "hours", "notes", "added"]);
      const unknownSkillFields = Object.keys(item).filter(field => !allowedSkillFields.has(field));
      if (unknownSkillFields.length) {
        quarantine("Campi formazione non riconosciuti: " + unknownSkillFields.join(", ") + ".");
        return;
      }
      for (const [field, max] of [["type", 30], ["issuer", 100], ["notes", 500], ["added", 40], ["id", 60]]) {
        if (item[field] !== undefined && (typeof item[field] !== "string" || item[field].length > max)) {
          quarantine(`Campo ${field} non testuale o oltre ${max} caratteri.`);
          return;
        }
      }
      const validOptionalDate = value => value === undefined || value === null || value === "" || isRealDate(value);
      if (!validOptionalDate(item.date) || !validOptionalDate(item.expiry)) {
        quarantine("Data formazione o scadenza inesistente/non valida.");
        return;
      }
      let hours = null;
      if (item.hours != null) {
        hours = typeof item.hours === "number" ? finiteNonNegative(item.hours) : null;
        if (hours === null || hours > 10000) {
          quarantine("Ore formazione non numeriche o fuori intervallo 0–10000.");
          return;
        }
      }
      skills.push({
        id: item.id ?? `legacy-skill-${index}`, type: item.type ?? "Altro",
        title: item.title, issuer: item.issuer ?? "",
        date: item.date ?? "", expiry: item.expiry ?? "", hours,
        notes: item.notes ?? "", added: item.added ?? ""
      });
    });
  } else if (source.skills !== undefined) warnings.push("La sezione skills non è un array.");

  const payslip = isObject(source.leavePayslip) ? source.leavePayslip : null;
  const leavePayslip = payslip ? { importedAt: typeof payslip.importedAt === "string" ? payslip.importedAt : "", ferie: {}, permessi: {} } : null;
  if (leavePayslip) {
    for (const group of ["ferie", "permessi"]) for (const field of ["maturate", "godute", "residue"]) {
      leavePayslip[group][field] = finiteNonNegative(payslip[group]?.[field]);
    }
  }

  const credentialMaterialPresent = typeof source.pin === "string" && /^[0-9a-f]{64}$/.test(source.pin) &&
    typeof source.salt === "string" && /^[0-9a-f]{32}$/.test(source.salt);
  if (source.pin !== undefined || source.salt !== undefined) {
    warnings.push("Sono presenti dati PIN/hash/salt legacy: non vengono restituiti né importati da questo adapter.");
  }
  if (credentialMaterialPresent) warnings.push("Credenziali locali rilevate; serve un flusso di transizione autenticazione dedicato.");
  if (source.role !== undefined && !["gpg", "sicurezza", "portierato"].includes(source.role)) warnings.push("Ruolo legacy non riconosciuto.");
  if (source.name !== undefined && typeof source.name !== "string") warnings.push("Nome legacy non testuale.");

  return Object.freeze({
    source: "tg_extra_v1",
    mode: "read-only-preview",
    data: {
      quota, real, templates, skills, leavePayslip,
      role: ["gpg", "sicurezza", "portierato"].includes(source.role) ? source.role : "",
      name: typeof source.name === "string" ? source.name.slice(0, 60) : "",
      migratedFlag: source.mig === 1,
      onboardingFlag: source.onb === 1
    },
    credentials: { present: credentialMaterialPresent, valuesExposed: false, imported: false },
    templatesQuarantined, skillsQuarantined, warnings,
    writesPerformed: false
  });
}


const ARCHIVE_KEYS = new Set([
  "tg_online_v1", "tg_extra_v1",
  "tg_online_v1_pre_local_backup", "tg_extra_v1_pre_local_backup",
  "tg_change_history_v1", "tg_training_local_v1"
]);

function parseArchiveJson(raw, label) {
  if (typeof raw !== "string" || !raw.trim()) return { error: `${label}: contenuto vuoto o non testuale.` };
  try { return { value: JSON.parse(raw) }; }
  catch { return { error: `${label}: JSON non valido.` }; }
}

function summarizeSnapshot(raw, label) {
  const parsed = parseArchiveJson(raw, label);
  if (parsed.error) return { valid: false, error: parsed.error };
  const source = parsed.value;
  if (!isObject(source)) return { valid: false, error: `${label}: il contenuto non è un oggetto.` };
  const preview = inspectLegacySnapshot(JSON.stringify({ params: source.params, profile: source.profile, shifts: source.shifts }));
  return {
    valid: true, importable: preview.importable,
    shifts: { total: preview.shifts.total, ready: preview.shifts.ready.length, quarantined: preview.shifts.quarantined.length },
    profileValid: preview.profile.valid, warnings: preview.warnings
  };
}

function summarizeExtras(raw, label) {
  const parsed = parseArchiveJson(raw, label);
  if (parsed.error) return { valid: false, error: parsed.error };
  const preview = inspectLegacyExtras(raw);
  return {
    valid: true,
    counts: { templates: preview.data.templates.length, templatesQuarantined: preview.templatesQuarantined.length,
      skills: preview.data.skills.length, skillsQuarantined: preview.skillsQuarantined.length,
      monthlyValues: Object.keys(preview.data.real).length },
    credentialsPresent: preview.credentials.present, warnings: preview.warnings
  };
}

/**
 * Inventario read-only di un export manuale delle chiavi LocalStorage legacy.
 * L'oggetto in ingresso mappa i nomi delle chiavi ai rispettivi valori JSON
 * testuali. I suffissi per-utente, i contenuti dello storico e i segreti
 * non vengono restituiti. I backup cifrati sono riconosciuti ma non decifrati.
 */
export function inspectLegacyArchive(entries) {
  if (!isObject(entries)) invalid("L'archivio legacy deve essere un oggetto semplice chiave/valore.");
  const inventory = {
    mode: "read-only-inventory", recognizedKeys: [], snapshots: {},
    perUser: { online: 0, extras: 0, onlineValid: 0, extrasValid: 0 },
    history: { present: false, valid: false, count: 0, ready: 0, quarantined: [], kinds: [] },
    training: { present: false, valid: false, ready: [], quarantined: [] },
    encryptedBackups: [], unknownKeys: [], warnings: [], writesPerformed: false
  };

  for (const [key, raw] of Object.entries(entries)) {
    if (ARCHIVE_KEYS.has(key)) {
      inventory.recognizedKeys.push(key);
      if (key === "tg_online_v1" || key === "tg_online_v1_pre_local_backup") {
        inventory.snapshots[key] = summarizeSnapshot(raw, key);
      } else if (key === "tg_extra_v1" || key === "tg_extra_v1_pre_local_backup") {
        inventory.snapshots[key] = summarizeExtras(raw, key);
      } else if (key === "tg_change_history_v1") {
        inventory.history.present = true;
        const parsed = parseArchiveJson(raw, key);
        if (parsed.error) inventory.warnings.push(parsed.error);
        else if (Array.isArray(parsed.value)) {
          inventory.history.count = parsed.value.length;
          const seenIds = new Set();
          let previousTimestamp = null;
          const allowedKinds = new Set(["params", "turn_add", "turn_edit", "turn_delete"]);
          parsed.value.forEach((event, index) => {
            const quarantine = reason => inventory.history.quarantined.push({ index, reason });
            if (!isObject(event)) { quarantine("Evento storico non strutturato."); return; }
            const expectedKeys = ["id", "at", "kind", "before", "after", "label"];
            if (Object.keys(event).some(field => !expectedKeys.includes(field)) ||
                expectedKeys.some(field => !Object.hasOwn(event, field))) {
              quarantine("Campi evento mancanti o non mappati."); return;
            }
            if (typeof event.id !== "string" || !event.id.trim() || event.id.length > 80) {
              quarantine("Identificativo evento non valido."); return;
            }
            if (seenIds.has(event.id)) { quarantine("Identificativo evento duplicato."); return; }
            if (typeof event.at !== "string" || !Number.isFinite(Date.parse(event.at)) ||
                new Date(event.at).toISOString() !== event.at) {
              quarantine("Timestamp evento non valido o non canonico."); return;
            }
            const timestamp = Date.parse(event.at);
            if (previousTimestamp !== null && timestamp < previousTimestamp) {
              quarantine("Ordine temporale dello storico regressivo."); return;
            }
            if (!allowedKinds.has(event.kind)) { quarantine("Tipo evento non riconosciuto."); return; }
            if (typeof event.label !== "string" || !event.label.trim() || event.label.length > 200) {
              quarantine("Etichetta evento non valida."); return;
            }
            const beforeObject = isObject(event.before), afterObject = isObject(event.after);
            const hasRecordId = value => isObject(value) && typeof value.id === "string" && value.id.length > 0;
            const validPayload = event.kind === "params"
              ? beforeObject && afterObject
              : event.kind === "turn_add"
                ? event.before === null && hasRecordId(event.after)
                : event.kind === "turn_edit"
                  ? hasRecordId(event.before) && hasRecordId(event.after) && event.before.id === event.after.id
                  : hasRecordId(event.before) && event.after === null;
            if (!validPayload) { quarantine("Contenuto prima/dopo incoerente con il tipo evento."); return; }
            seenIds.add(event.id);
            previousTimestamp = timestamp;
            inventory.history.ready++;
          });
          inventory.history.kinds = [...new Set(parsed.value
            .filter(item => isObject(item) && typeof item.kind === "string" && allowedKinds.has(item.kind))
            .map(item => item.kind))].sort();
          inventory.history.valid = inventory.history.quarantined.length === 0;
          if (!inventory.history.valid) inventory.warnings.push("Lo storico contiene eventi incompleti, duplicati o non validi: verificare gli indici in quarantena.");
        } else inventory.warnings.push("Lo storico legacy non è un array.");
      } else if (key === "tg_training_local_v1") {
        inventory.training.present = true;
        const parsed = parseArchiveJson(raw, key);
        if (parsed.error) inventory.warnings.push(parsed.error);
        else if (Array.isArray(parsed.value)) {
          inventory.training.valid = true;
          parsed.value.forEach((item, index) => {
            const quarantine = reason => inventory.training.quarantined.push({ index, reason });
            if (index >= 200) {
              quarantine("Voce oltre il limite di 200: richiede revisione, non viene scartata.");
              return;
            }
            if (!isObject(item) || typeof item.title !== "string" || !item.title.trim() || item.title.length > 100) {
              quarantine("Voce formazione senza titolo valido o oltre 100 caratteri.");
              return;
            }
            for (const [field, max] of [["id", 60], ["provider", 100], ["added", 40]]) {
              if (item[field] !== undefined && (typeof item[field] !== "string" || item[field].length > max)) {
                quarantine(`Campo ${field} non testuale o oltre ${max} caratteri.`);
                return;
              }
            }
            const unknownFields = Object.keys(item).filter(field =>
              !["id", "title", "provider", "date", "expiry", "hours", "added"].includes(field));
            if (unknownFields.length) {
              quarantine("Campi formazione non mappati: voce da verificare.");
              return;
            }
            const validOptionalDate = value => value === undefined || value === null || value === "" || isRealDate(value);
            if (!validOptionalDate(item.date) || !validOptionalDate(item.expiry)) {
              quarantine("Data formazione o scadenza inesistente/non valida.");
              return;
            }
            const hours = item.hours == null ? null :
              (typeof item.hours === "number" ? finiteNonNegative(item.hours) : null);
            if (item.hours != null && (hours === null || hours > 10000)) {
              quarantine("Ore formazione non numeriche o fuori intervallo 0–10000.");
              return;
            }
            inventory.training.ready.push({
              id: `legacy-training-${index}`, sourceId: item.id ?? null, title: item.title,
              issuer: item.provider ?? "",
              date: item.date ?? "", expiry: item.expiry ?? "", hours,
              added: item.added ?? ""
            });
          });
          inventory.training.valid = inventory.training.quarantined.length === 0;
          if (!inventory.training.valid) inventory.warnings.push("La formazione legacy contiene voci in quarantena da verificare.");
        } else inventory.warnings.push("La formazione legacy non è un array.");
      }
      continue;
    }

    const userMatch = key.match(/^tg_(online|extra)_v1_user_(.+)$/);
    if (userMatch) {
      const kind = userMatch[1], parsed = parseArchiveJson(raw, `chiave per-utente ${kind}`);
      if (kind === "online") {
        inventory.perUser.online++;
        if (!parsed.error && isObject(parsed.value)) {
          const summary = summarizeSnapshot(raw, "snapshot per-utente");
          if (summary.valid) inventory.perUser.onlineValid++;
          else inventory.warnings.push(summary.error);
        } else inventory.warnings.push(parsed.error ?? "Snapshot per-utente online non strutturato.");
      } else {
        inventory.perUser.extras++;
        if (!parsed.error && isObject(parsed.value)) {
          const summary = summarizeExtras(raw, "extra per-utente");
          if (summary.valid) inventory.perUser.extrasValid++;
          else inventory.warnings.push(summary.error);
        } else inventory.warnings.push(parsed.error ?? "Snapshot extra per-utente non strutturato.");
      }
      continue;
    }

    if (/^backup(?:[-_].*)?$/i.test(key)) {
      const parsed = parseArchiveJson(raw, key);
      if (parsed.error) { inventory.warnings.push(parsed.error); continue; }
      const value = parsed.value;
      if (isObject(value) && isObject(value.enc) && typeof value.data === "string" && [2, 3].includes(value.v)) {
        inventory.encryptedBackups.push({ key, version: value.v,
          algorithm: value.enc.alg === "AES-256-GCM" ? value.enc.alg : "non riconosciuto", decryptableHere: false });
      } else if (isObject(value) && Array.isArray(value.shifts)) {
        const snapshot = summarizeSnapshot(JSON.stringify({ params: value.params, profile: value.profile, shifts: value.shifts }), key);
        const extras = isObject(value.extra) ? summarizeExtras(JSON.stringify(value.extra), key + ".extra") : null;
        inventory.snapshots[key] = { ...snapshot, backup: true, extras };
      } else inventory.warnings.push(`${key}: formato backup non riconosciuto.`);
      continue;
    }

    inventory.unknownKeys.push(key.slice(0, 80));
  }

  if (inventory.perUser.online || inventory.perUser.extras) {
    inventory.warnings.push("Le chiavi per-utente sono conteggiate senza esporre i suffissi identificativi; non viene scelta automaticamente una copia da ripristinare.");
  }
  if (inventory.encryptedBackups.length) inventory.warnings.push("I backup cifrati v2/v3 sono riconosciuti solo come contenitori: senza password/codice non vengono decifrati né ispezionati.");
  if (inventory.unknownKeys.length) inventory.warnings.push("Sono presenti chiavi non mappate: richiedono analisi separata.");
  inventory.recognizedKeys.sort(); inventory.unknownKeys.sort();
  return Object.freeze(inventory);
}



/**
 * Analizza il backup JSON non cifrato generato dal pulsante legacy
 * "Senza password". Restituisce solo conteggi e stato, non i dati personali.
 */
export function inspectLegacyExport(rawJson) {
  if (typeof rawJson !== "string" || !rawJson.trim()) invalid("Export legacy vuoto o non testuale.");
  let source;
  try { source = JSON.parse(rawJson); }
  catch { invalid("Export legacy non è JSON valido."); }
  if (!isObject(source)) invalid("Export legacy deve contenere un oggetto JSON.");
  if (source.app !== "Turni Gpg/sicurezza online") invalid("Formato export non riconosciuto: verificare che provenga dal backup legacy senza password.");
  const allowed = new Set(["app", "params", "profile", "shifts", "extra"]);
  const unknown = Object.keys(source).filter(key => !allowed.has(key));
  const requiredSections = ["params", "profile", "shifts", "extra"];
  const missingSections = requiredSections.filter(key => !Object.hasOwn(source, key));
  const snapshot = inspectLegacySnapshot(JSON.stringify({
    params: source.params, profile: source.profile, shifts: source.shifts
  }));
  let extras = null;
  if (source.extra !== undefined) {
    if (!isObject(source.extra)) invalid("La sezione extra dell'export non è un oggetto.");
    extras = inspectLegacyExtras(JSON.stringify(source.extra));
  }
  const extraKeys = extras ? Object.keys(source.extra) : [];
  const expectedExtraKeys = ["quota", "real", "tpl", "skills"];
  const missingExtraKeys = extras ? expectedExtraKeys.filter(key => !extraKeys.includes(key)) : expectedExtraKeys;
  const excludedDomains = [
    { key: "leavePayslip", reason: "Lo snapshot ferie/permessi non è incluso nel backup legacy standard." },
    { key: "tg_change_history_v1", reason: "Lo storico è conservato in una chiave separata, non in questo export." },
    { key: "tg_training_local_v1", reason: "La formazione separata può non essere inclusa in questo export." }
  ];
  const coverage = {
    complete: missingSections.length === 0 && missingExtraKeys.length === 0 && unknown.length === 0 && excludedDomains.length === 0,
    missingSections, missingExtraKeys, unknownSections: unknown,
    excludedDomains
  };
  return Object.freeze({
    source: "legacy-unencrypted-export",
    mode: "read-only-preview",
    coverage,
    snapshot: {
      profileValid: snapshot.profile.valid,
      shiftsTotal: snapshot.shifts.total,
      shiftsReady: snapshot.shifts.ready.length,
      shiftsQuarantined: snapshot.shifts.quarantined.length,
      importable: snapshot.importable
    },
    extras: extras ? {
      templates: extras.data.templates.length,
      templatesQuarantined: extras.templatesQuarantined.length,
      skills: extras.data.skills.length,
      skillsQuarantined: extras.skillsQuarantined.length,
      monthlyValues: Object.keys(extras.data.real).length,
      credentialsDetected: extras.credentials.present,
      quarantinedItems: [
        ...extras.templatesQuarantined.map(item => ({ type: "template", index: item.index, reason: item.reason })),
        ...extras.skillsQuarantined.map(item => ({ type: "skill", index: item.index, reason: item.reason }))
      ]
    } : null,
    quarantinedShifts: snapshot.shifts.quarantined.map(item => ({ index: item.index, reason: item.reason })),
    warnings: [
      ...snapshot.warnings,
      ...(extras?.warnings ?? []),
      ...unknown.map(key => `Campo export non riconosciuto: ${key}.`)
    ],
    writesPerformed: false
  });
}

/**
 * Produce una lista dati minimizzata per una futura importazione esplicita.
 * Accetta solo turni di lavoro; ferie, permessi, malattia e riposi non vengono
 * trasferiti da questo percorso. Non restituisce il JSON originale né parametri
 * retributivi, profili, note libere o campi non mappati.
 */
export function prepareLegacyShiftImport(rawJson) {
  if (typeof rawJson !== "string" || !rawJson.trim()) invalid("Export legacy vuoto o non testuale.");
  let source;
  try { source = JSON.parse(rawJson); }
  catch { invalid("Export legacy non è JSON valido."); }
  if (!isObject(source) || source.app !== "Turni Gpg/sicurezza online") {
    invalid("Formato export legacy non riconosciuto.");
  }
  const allowedSections = new Set(["app", "params", "profile", "shifts", "extra"]);
  if (Object.keys(source).some(key => !allowedSections.has(key))) {
    invalid("L'export contiene sezioni non mappate: non può essere preparato per l'importazione.");
  }
  if (!Array.isArray(source.shifts)) invalid("La sezione shifts deve essere un array.");
  const inspected = inspectLegacySnapshot(JSON.stringify({ shifts: source.shifts }));
  const eligibleTypes = new Set(["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato"]);
  const records = [];
  const excluded = [];
  for (const item of inspected.shifts.ready) {
    if (!eligibleTypes.has(item.normalized.type)) {
      excluded.push({ index: item.index, reason: "Tipo non incluso nell'importazione dei turni di lavoro." });
      continue;
    }
    records.push(Object.freeze({ sourceIndex: item.index, data: Object.freeze({ ...item.normalized }) }));
  }
  return Object.freeze({
    mode: "explicit-import-plan",
    source: "legacy-unencrypted-export",
    eligibleCount: records.length,
    quarantined: Object.freeze(inspected.shifts.quarantined.map(item =>
      Object.freeze({ index: item.index, reason: item.reason }))),
    excluded: Object.freeze(excluded),
    records: Object.freeze(records),
    writesPerformed: false
  });
}

function stableShiftValue(data) {
  return JSON.stringify([
    data.date, data.type, data.post, data.start_time, data.end_time,
    data.is_night, data.is_sunday, data.is_piantonato,
    data.is_rest_not_enjoyed, data.rest_not_enjoyed_type ?? "", data.has_meal_voucher, data.hours
  ]);
}

/**
 * Confronta più snapshot esportati manualmente senza scegliere una fonte
 * vincente e senza produrre un piano di scrittura/importazione.
 * candidates: [{ source: "etichetta", rawJson: "{...}" }]
 */
export function inspectLegacyReconciliation(candidates, archiveEntries = null) {
  if (!Array.isArray(candidates) || candidates.length < 2 || candidates.length > 100) {
    invalid("La riconciliazione richiede da 2 a 100 snapshot.");
  }
  const labels = new Set();
  const snapshots = [];
  const warnings = [];
  let quarantinedTotal = 0;

  for (let index = 0; index < candidates.length; index++) {
    const candidate = candidates[index];
    if (!isObject(candidate) || typeof candidate.rawJson !== "string") {
      invalid(`Snapshot candidato ${index} non valido.`);
    }
    const label = typeof candidate.source === "string" && candidate.source.trim()
      ? candidate.source.trim().slice(0, 80) : `snapshot-${index + 1}`;
    if (labels.has(label)) invalid("Le etichette delle fonti devono essere univoche.");
    labels.add(label);

    let parsedCandidate;
    try { parsedCandidate = JSON.parse(candidate.rawJson); }
    catch { invalid("JSON non valido in uno snapshot della riconciliazione."); }
    let preview, extrasPreview = null;
    if (isObject(parsedCandidate) && parsedCandidate.app === "Turni Gpg/sicurezza online") {
      preview = inspectLegacySnapshot(JSON.stringify({
        params: parsedCandidate.params, profile: parsedCandidate.profile, shifts: parsedCandidate.shifts
      }));
      if (parsedCandidate.extra !== undefined) {
        if (!isObject(parsedCandidate.extra)) invalid("Sezione extra non valida in uno snapshot della riconciliazione.");
        extrasPreview = inspectLegacyExtras(JSON.stringify(parsedCandidate.extra));
      }
    } else {
      preview = inspectLegacySnapshot(candidate.rawJson);
    }
    quarantinedTotal += preview.shifts.quarantined.length;
    if (preview.warnings.length) warnings.push(...preview.warnings.map(message => `${label}: ${message}`));
    if (extrasPreview?.warnings.length) warnings.push(...extrasPreview.warnings.map(message => `${label}: ${message}`));
    snapshots.push({ source: label, preview, extrasPreview });
  }

  const archivePreview = archiveEntries === null ? null : inspectLegacyArchive(archiveEntries);
  const backupSkills = snapshots.flatMap((snapshot, snapshotIndex) =>
    (snapshot.extrasPreview?.data.skills ?? []).map((skill, index) => ({
      sourceNumber: snapshotIndex + 1, index, skill
    })));
  const archiveTraining = archivePreview?.training.ready ?? [];
  const normalizeSkillText = value => String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("it-IT");
  const skillSignature = skill => JSON.stringify([
    normalizeSkillText(skill.title), normalizeSkillText(skill.issuer),
    skill.date ?? "", skill.expiry ?? "", skill.hours ?? null
  ]);
  const groupBy = (items, signature) => {
    const groups = new Map();
    items.forEach((item, index) => {
      const key = signature(item);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(index);
    });
    return groups;
  };
  const unusedArchive = new Set(archiveTraining.map((_, index) => index));
  const unusedBackup = new Set(backupSkills.map((_, index) => index));
  const trainingMatches = [];
  const sameTitleDifferentData = [];
  const ambiguousGroups = [];
  if (archivePreview?.training.present) {
    const archiveExact = groupBy(archiveTraining, skillSignature);
    const backupExact = groupBy(backupSkills, item => skillSignature(item.skill));
    for (const [signature, archiveIndexes] of archiveExact) {
      const backupIndexes = backupExact.get(signature) ?? [];
      if (archiveIndexes.length > 1 || backupIndexes.length > 1) {
        ambiguousGroups.push({ kind: "identical-signature", archiveCount: archiveIndexes.length, backupCount: backupIndexes.length });
      }
      const count = Math.min(archiveIndexes.length, backupIndexes.length);
      for (let offset = 0; offset < count; offset++) {
        const archiveIndex = archiveIndexes[offset], backupIndex = backupIndexes[offset];
        unusedArchive.delete(archiveIndex);
        unusedBackup.delete(backupIndex);
        trainingMatches.push({
          trainingIndex: archiveIndex,
          sourceNumber: backupSkills[backupIndex].sourceNumber,
          skillIndex: backupSkills[backupIndex].index
        });
      }
    }
    const archiveByTitle = groupBy([...unusedArchive].map(index => archiveTraining[index]), skill => normalizeSkillText(skill.title));
    const remainingArchiveIndexes = [...unusedArchive];
    const remainingBackupIndexes = [...unusedBackup];
    const backupByTitle = groupBy(remainingBackupIndexes.map(index => backupSkills[index]), item => normalizeSkillText(item.skill.title));
    for (const [title, localArchiveIndexes] of archiveByTitle) {
      const localBackupIndexes = backupByTitle.get(title) ?? [];
      if (!title || !localBackupIndexes.length) continue;
      if (localArchiveIndexes.length > 1 || localBackupIndexes.length > 1) {
        ambiguousGroups.push({ kind: "same-title", archiveCount: localArchiveIndexes.length, backupCount: localBackupIndexes.length });
      }
      const count = Math.min(localArchiveIndexes.length, localBackupIndexes.length);
      for (let offset = 0; offset < count; offset++) {
        const archiveIndex = remainingArchiveIndexes[localArchiveIndexes[offset]];
        const backupIndex = remainingBackupIndexes[localBackupIndexes[offset]];
        unusedArchive.delete(archiveIndex);
        unusedBackup.delete(backupIndex);
        sameTitleDifferentData.push({
          trainingIndex: archiveIndex,
          sourceNumber: backupSkills[backupIndex].sourceNumber,
          skillIndex: backupSkills[backupIndex].index
        });
      }
    }
  }
  const trainingReconciliation = archivePreview ? {
    archivePresent: archivePreview.training.present,
    archiveValid: archivePreview.training.valid,
    archiveReady: archiveTraining.length,
    archiveQuarantined: archivePreview.training.quarantined.length,
    backupSkills: backupSkills.length,
    reconciliationAvailable: archivePreview.training.present,
    identicalPairs: trainingMatches.length,
    sameTitleDifferentDataPairs: sameTitleDifferentData.length,
    ambiguousGroups: ambiguousGroups.length,
    unmatchedArchiveRecords: unusedArchive.size,
    unmatchedBackupRecords: unusedBackup.size,
    identicalPairRefs: trainingMatches.slice(0, 20),
    differingPairRefs: sameTitleDifferentData.slice(0, 20),
    comparisonTruncated: trainingMatches.length + sameTitleDifferentData.length > 40,
    needsReview: !archivePreview.training.present || !archivePreview.training.valid ||
      archivePreview.training.quarantined.length > 0 ||
      sameTitleDifferentData.length > 0 || ambiguousGroups.length > 0 ||
      unusedArchive.size > 0 || unusedBackup.size > 0
  } : null;

  const profileConflicts = [];
  for (const section of ["params", "profile"]) {
    const keys = new Set(snapshots.flatMap(item => Object.keys(item.preview.profile[section] ?? {})));
    for (const key of [...keys].sort()) {
      const values = snapshots.map(item => ({
        source: item.source,
        value: item.preview.profile[section]?.[key]
      }));
      const distinct = new Set(values.map(item => JSON.stringify(item.value)));
      if (distinct.size > 1) profileConflicts.push({ section, field: key, values });
    }
  }

  const extraConflicts = [];
  const extraSources = snapshots;
  if (extraSources.some(item => item.extrasPreview)) {
    const paths = new Set();
    const collect = (value, prefix = "") => {
      if (isObject(value)) {
        for (const [key, child] of Object.entries(value)) collect(child, prefix ? `${prefix}.${key}` : key);
      } else paths.add(prefix);
    };
    for (const item of extraSources) if (item.extrasPreview) collect(item.extrasPreview.data);
    for (const path of [...paths].sort()) {
      const read = (value, pathParts) => pathParts.reduce((current, key) => current?.[key], value);
      const parts = path.split(".");
      const values = extraSources.map(item => ({
        source: item.source,
        value: item.extrasPreview ? read(item.extrasPreview.data, parts) : undefined
      }));
      if (new Set(values.map(item => JSON.stringify(item.value))).size > 1) {
        extraConflicts.push({ field: path, values });
      }
    }
  }

  const records = [];
  for (const snapshot of snapshots) {
    for (const shift of snapshot.preview.shifts.ready) {
      records.push({
        source: snapshot.source, index: shift.index,
        legacyId: shift.legacyId, data: shift.normalized,
        signature: stableShiftValue(shift.normalized)
      });
    }
  }

  const byId = new Map();
  for (const record of records) {
    if (record.legacyId === null) continue;
    const group = byId.get(record.legacyId) ?? [];
    group.push(record);
    byId.set(record.legacyId, group);
  }

  const identicalRecords = [];
  const idConflicts = [];
  for (const [legacyId, group] of byId) {
    const sources = new Set(group.map(item => item.source));
    if (sources.size < 2) continue;
    const signatures = new Set(group.map(item => item.signature));
    const refs = group.map(({ source, index }) => ({ source, index }));
    if (signatures.size === 1) identicalRecords.push({ legacyId, copies: refs });
    else idConflicts.push({
      legacyId,
      variants: group.map(({ source, index, data }) => ({ source, index, data }))
    });
  }

  const possibleDuplicates = [];
  const bySignature = new Map();
  for (const record of records) {
    const group = bySignature.get(record.signature) ?? [];
    group.push(record);
    bySignature.set(record.signature, group);
  }
  for (const group of bySignature.values()) {
    if (group.length < 2) continue;
    const distinctIds = new Set(group.map(item => item.legacyId).filter(id => id !== null));
    const sourceCounts = new Map();
    for (const item of group) sourceCounts.set(item.source, (sourceCounts.get(item.source) ?? 0) + 1);
    const duplicateWithinSource = [...sourceCounts.values()].some(count => count > 1);
    const hasMissingId = group.some(item => item.legacyId === null);
    const duplicateAcrossSources = sourceCounts.size > 1 &&
      (distinctIds.size > 1 || hasMissingId);
    if (!duplicateWithinSource && !duplicateAcrossSources) continue;
    possibleDuplicates.push({
      reason: duplicateWithinSource
        ? "Dati turno ripetuti nella stessa fonte."
        : distinctIds.size > 1
          ? "Dati turno uguali ma identificativi legacy diversi tra fonti."
          : "Dati turno uguali tra fonti senza identificativi confrontabili.",
      copies: group.map(({ source, index, legacyId }) => ({ source, index, legacyId }))
    });
  }

  const sourceSummary = snapshots.map(({ source, preview, extrasPreview }) => ({
    source,
    shiftsTotal: preview.shifts.total,
    shiftsReady: preview.shifts.ready.length,
    shiftsQuarantined: preview.shifts.quarantined.length,
    profileValid: preview.profile.valid,
    profileErrors: preview.profile.errors.length,
    extrasPresent: Boolean(extrasPreview),
    extraSkills: extrasPreview?.data.skills.length ?? null,
    extraSkillsQuarantined: extrasPreview?.skillsQuarantined.length ?? null,
    extraTemplates: extrasPreview?.data.templates.length ?? null,
    extraTemplatesQuarantined: extrasPreview?.templatesQuarantined.length ?? null,
    extraMonthlyValues: extrasPreview ? Object.keys(extrasPreview.data.real).length : null,
    warnings: preview.warnings.length + (extrasPreview?.warnings.length ?? 0),
    importable: preview.importable && (!extrasPreview || (extrasPreview.warnings.length === 0 && extrasPreview.templatesQuarantined.length === 0 && extrasPreview.skillsQuarantined.length === 0))
  }));
  const quarantinedShifts = snapshots.flatMap(item => item.preview.shifts.quarantined.map(shift => ({
    source: item.source, index: shift.index, reason: shift.reason
  })));
  const quarantinedTemplates = snapshots.flatMap(snapshot => (snapshot.extrasPreview?.templatesQuarantined ?? []).map(entry => ({
    source: snapshot.source, index: entry.index, reason: entry.reason
  })));
  const quarantinedSkills = snapshots.flatMap(snapshot => (snapshot.extrasPreview?.skillsQuarantined ?? []).map(entry => ({
    source: snapshot.source, index: entry.index, reason: entry.reason
  })));
  const migrationReviewRequired = profileConflicts.length > 0 || extraConflicts.length > 0 ||
    idConflicts.length > 0 || possibleDuplicates.length > 0 || quarantinedShifts.length > 0 ||
    quarantinedTemplates.length > 0 || quarantinedSkills.length > 0 || warnings.length > 0 ||
    sourceSummary.some(item => !item.profileValid) ||
    Boolean(trainingReconciliation?.needsReview);

  return Object.freeze({
    mode: "read-only-reconciliation",
    writesPerformed: false,
    automaticMergePerformed: false,
    sourceCount: snapshots.length,
    sources: sourceSummary.map((item, index) => ({
      sourceNumber: index + 1,
      shiftsTotal: item.shiftsTotal,
      shiftsReady: item.shiftsReady,
      shiftsQuarantined: item.shiftsQuarantined,
      profileValid: item.profileValid,
      profileErrors: item.profileErrors,
      extrasPresent: item.extrasPresent,
      extraSkills: item.extraSkills,
      extraSkillsQuarantined: item.extraSkillsQuarantined,
      extraTemplates: item.extraTemplates,
      extraTemplatesQuarantined: item.extraTemplatesQuarantined,
      extraMonthlyValues: item.extraMonthlyValues,
      warningCount: item.warnings,
      importable: item.importable
    })),
    trainingReconciliation,
    conflicts: {
      profileDifferences: profileConflicts.length,
      extraDifferences: extraConflicts.length,
      shiftIdConflicts: idConflicts.length,
      possibleDuplicateGroups: possibleDuplicates.length,
      identicalShiftGroups: identicalRecords.length
    },
    quarantine: {
      shifts: quarantinedTotal,
      templates: quarantinedTemplates.length,
      skills: quarantinedSkills.length
    },
    quarantinedShifts,
    migrationReadiness: {
      status: migrationReviewRequired ? "review-required" : "no-conflicts-detected",
      reviewRequired: migrationReviewRequired,
      automaticImportAllowed: false
    },
    totals: {
      shiftsReady: records.length,
      identicalGroups: identicalRecords.length,
      idConflictGroups: idConflicts.length,
      possibleDuplicateGroups: possibleDuplicates.length,
      profileConflictCount: profileConflicts.length,
      extraConflictCount: extraConflicts.length,
      sourcesWithWarnings: sourceSummary.filter(item => item.warnings > 0).length
    },
    warningCount: warnings.length
  });
}


/**
 * Analizza la cronologia dei turni già estratti da uno snapshot legacy.
 * Rileva sovrapposizioni reali anche tra turni che attraversano la mezzanotte
 * e distingue i cambi turno consecutivi (gap zero) dai periodi di riposo.
 * Non legge storage e non esegue scritture.
 */
export function inspectLegacyShiftChronology(shifts) {
  if (!Array.isArray(shifts)) invalid("La cronologia legacy deve essere un array di turni.");
  const warnings = [];
  const intervals = [];

  shifts.forEach((item, index) => {
    if (!isObject(item) || item.type !== "turno") return;
    if (!isRealDate(item.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.start_time ?? "") ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.end_time ?? "")) {
      warnings.push({ index, reason: "Turno escluso dalla cronologia: data o orario non valido." });
      return;
    }
    const start = new Date(`${item.date}T${item.start_time}:00Z`);
    let end = new Date(`${item.date}T${item.end_time}:00Z`);
    if (end <= start) end = new Date(end.getTime() + 24 * 60 * 60 * 1000);
    intervals.push({ index, legacyId: item.id ?? null, date: item.date,
      startTime: item.start_time, endTime: item.end_time, start, end });
  });

  intervals.sort((a, b) => a.start - b.start || a.end - b.end);
  const overlaps = [];
  for (let left = 0; left < intervals.length; left++) {
    for (let right = left + 1; right < intervals.length; right++) {
      const a = intervals[left], b = intervals[right];
      if (b.start >= a.end) break;
      overlaps.push({
        first: { index: a.index, legacyId: a.legacyId, date: a.date, startTime: a.startTime, endTime: a.endTime },
        second: { index: b.index, legacyId: b.legacyId, date: b.date, startTime: b.startTime, endTime: b.endTime },
        overlapMinutes: Math.round((Math.min(a.end, b.end) - b.start) / 60000)
      });
    }
  }

  const transitions = [];
  for (let index = 1; index < intervals.length; index++) {
    const previous = intervals[index - 1], next = intervals[index];
    const gapMinutes = Math.round((next.start - previous.end) / 60000);
    transitions.push({
      from: { index: previous.index, date: previous.date, startTime: previous.startTime, endTime: previous.endTime },
      to: { index: next.index, date: next.date, startTime: next.startTime, endTime: next.endTime },
      gapMinutes,
      kind: gapMinutes < 0 ? "overlap" : gapMinutes === 0 ? "adjacent" : "rest"
    });
  }

  return Object.freeze({
    mode: "read-only-chronology",
    shiftsAnalyzed: intervals.length,
    overlaps,
    adjacentSegments: transitions.filter(item => item.kind === "adjacent"),
    transitions,
    warnings,
    writesPerformed: false
  });
}
