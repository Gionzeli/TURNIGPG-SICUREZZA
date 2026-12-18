/**
 * Classifies only unambiguous service descriptions explicitly present in a
 * shift record. Generic post names (hospital, gate, patrol, etc.) stay unknown.
 */
function textOf(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function classifyHv17GpgService(shift = {}) {
  const sources = [
    ["service_type", shift.service_type],
    ["serviceType", shift.serviceType],
    ["post_type", shift.post_type],
    ["postType", shift.postType],
    ["post", shift.post],
    ["description", shift.description],
    ["causale", shift.causale],
    ["postazione", shift.postazione],
    ["service", shift.service],
    ["servizio", shift.servizio],
    ["tipo_servizio", shift.tipo_servizio],
    ["activity", shift.activity]
  ].filter(([, value]) => typeof value === "string" && value.trim());

  const explicit = {
    is_piantonato: shift.is_piantonato === true,
    is_road_transport: shift.is_road_transport === true,
    is_bank_anti_robbery: shift.is_bank_anti_robbery === true
  };
  if (Object.values(explicit).some(Boolean)) {
    return { ...shift, ...explicit, serviceClassification: "explicit_shift_flag", serviceClassificationSource: "shift_flag" };
  }

  for (const [field, raw] of sources) {
    const value = textOf(raw);
    if (/\b(trasporto valori|scorta valori|zona stradale|piantonamento bancario antirapina|servizio antirapina bancario)\b/.test(value)) {
      return {
        ...shift, is_piantonato: false, is_road_transport: true,
        is_bank_anti_robbery: /piantonamento bancario antirapina|servizio antirapina bancario/.test(value),
        serviceClassification: "road_or_values_service", serviceClassificationSource: field
      };
    }
    if (/\b(piantonamento fisso|piantonamento fisso diurno|piantonamento fisso notturno|vigilanza fissa|vigilanza fissa diurna|vigilanza fissa notturna)\b/.test(value)) {
      return {
        ...shift, is_piantonato: true, is_road_transport: false,
        is_bank_anti_robbery: false,
        serviceClassification: "fixed_post", serviceClassificationSource: field
      };
    }
  }
  return {
    ...shift,
    is_piantonato: false,
    is_road_transport: false,
    is_bank_anti_robbery: false,
    serviceClassification: "unclassified",
    serviceClassificationSource: null
  };
}

export function classifyHv17GpgServices(shifts = []) {
  if (!Array.isArray(shifts)) throw new TypeError("shifts must be an array");
  return shifts.map(classifyHv17GpgService);
}
