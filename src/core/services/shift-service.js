import { validationError, requirePlainObject, validateDate, validateExpectedRevision } from "./service-validation.js";

const SHIFT_TYPES = new Set(["turno", "turno_riposo", "riposo", "riposo_compensativo", "ferie", "permesso", "malattia"]);
const SHIFT_KEYS = ["date", "type", "post", "legacy_source_id", "start_time", "end_time", "is_night", "is_sunday", "is_piantonato", "is_rest_not_enjoyed", "rest_not_enjoyed_type", "has_meal_voucher", "hours"];
const FLAGS = ["is_night", "is_sunday", "is_piantonato", "is_rest_not_enjoyed", "has_meal_voucher"];

function normalizeShift(input) {
  const source = requirePlainObject(input, "Turno");
  for (const key of Object.keys(source)) if (!SHIFT_KEYS.includes(key)) validationError(`Campo turno non riconosciuto: ${key}.`);
  if (!SHIFT_TYPES.has(source.type)) validationError("Tipo di turno non valido.");
  validateDate(source.date, "Data turno");
  const legacySourceId = source.legacy_source_id ?? "";
  if (typeof legacySourceId !== "string" || legacySourceId.length > 200) validationError("Riferimento turno legacy non valido.");
  const post = source.post ?? "";
  if (typeof post !== "string" || post.length > 80) validationError("La sede/nota del turno deve contenere al massimo 80 caratteri.");
  const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const startTime = source.start_time ?? "";
  const endTime = source.end_time ?? "";
  if ((startTime !== "" && (typeof startTime !== "string" || !timePattern.test(startTime))) ||
      (endTime !== "" && (typeof endTime !== "string" || !timePattern.test(endTime)))) validationError("Orario turno non valido.");
  if ((startTime === "") !== (endTime === "")) {
    validationError("Per indicare un intervallo servono sia l'orario iniziale sia quello finale.");
  }
  if (startTime !== "" && startTime === endTime) {
    validationError("L'orario iniziale e quello finale non possono coincidere.");
  }
  const restNotEnjoyedType = source.rest_not_enjoyed_type ?? "";\n  if (!["", "settimanale", "compensativo"].includes(restNotEnjoyedType)) validationError("Tipo di riposo non goduto non valido.");\n  if (source.is_rest_not_enjoyed === true && !restNotEnjoyedType) validationError("Indica se il riposo non goduto era settimanale o compensativo.");\n  const hours = source.hours ?? 0;
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours < 0 || hours > 48) validationError("Le ore del turno devono essere comprese tra 0 e 48.");
  const flags = {};
  for (const key of FLAGS) {
    const value = source[key] ?? false;
    if (typeof value !== "boolean") validationError(`Il campo ${key} deve essere booleano.`);
    flags[key] = value;
  }
  return { date: source.date, type: source.type, post, legacy_source_id: legacySourceId, start_time: startTime, end_time: endTime, ...flags, rest_not_enjoyed_type: restNotEnjoyedType, hours };
}

export class ShiftService {
  constructor({ repository }) {
    if (!repository) throw new TypeError("ShiftService richiede un repository.");
    this.repository = repository;
  }

  async create(data, options = {}) { return this.repository.create(normalizeShift(data), options); }
  async getById(id) { return this.repository.getById(id); }
  async getAll() { return this.repository.getAll(); }

  async update(id, changes, options = {}) {
    const expectedRevision = validateExpectedRevision(options);
    const patch = requirePlainObject(changes, "Modifiche turno");
    return this.repository.updateWithCurrent(id, current =>
      normalizeShift({ ...current.data, ...patch }), { expectedRevision });
  }

  async delete(id, options = {}) {
    return this.repository.delete(id, { expectedRevision: validateExpectedRevision(options) });
  }
}
