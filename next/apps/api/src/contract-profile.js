const ISO_DATE = /^\\d{4}-\\d{2}-\\d{2}$/;
const DECIMAL_FACTOR = /^(?:0|[1-9]\\d*)(?:\\.\\d{1,6})?$/;

function validDate(value) {
  if (!ISO_DATE.test(value ?? "")) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function requireText(value, label) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${label} obbligatorio`);
  }
}

function validateProfile(profile) {
  requireText(profile?.contractId, "Identificativo CCNL");
  requireText(profile?.name, "Nome CCNL");
  requireText(profile?.version, "Versione CCNL");
  if (!validDate(profile.effectiveFrom)) throw new Error("Data iniziale di validità non valida");
  if (profile.effectiveTo !== null && profile.effectiveTo !== undefined) {
    if (!validDate(profile.effectiveTo) || profile.effectiveTo < profile.effectiveFrom) {
      throw new Error("Intervallo di validità CCNL non valido");
    }
  }
  requireText(profile?.source?.title, "Fonte contrattuale");
  requireText(profile?.source?.reference, "Riferimento alla fonte contrattuale");
  if (!Array.isArray(profile.levels) || profile.levels.length === 0) {
    throw new Error("Livelli contrattuali non specificati");
  }
  const levelCodes = new Set();
  for (const level of profile.levels) {
    requireText(level?.code, "Codice livello");
    if (levelCodes.has(level.code)) throw new Error("Codice livello duplicato");
    levelCodes.add(level.code);
  }
  if (!Array.isArray(profile.premiums)) throw new Error("Regole maggiorazioni non valide");
  const premiumCodes = new Set();
  for (const premium of profile.premiums) {
    requireText(premium?.code, "Codice maggiorazione");
    if (premiumCodes.has(premium.code)) throw new Error("Codice maggiorazione duplicato");
    premiumCodes.add(premium.code);
    if (!DECIMAL_FACTOR.test(String(premium.factor ?? ""))) {
      throw new Error("Coefficiente maggiorazione mancante o non valido");
    }
    requireText(premium?.sourceReference, "Riferimento fonte della maggiorazione");
  }
  return profile;
}

export function validateContractProfiles(profiles) {
  if (!Array.isArray(profiles)) throw new Error("Archivio profili contrattuali non valido");
  const validated = profiles.map(validateProfile);
  for (let i = 0; i < validated.length; i += 1) {
    for (let j = i + 1; j < validated.length; j += 1) {
      const a = validated[i];
      const b = validated[j];
      if (a.contractId !== b.contractId) continue;
      const aEnd = a.effectiveTo ?? "9999-12-31";
      const bEnd = b.effectiveTo ?? "9999-12-31";
      if (a.effectiveFrom <= bEnd && b.effectiveFrom <= aEnd) {
        throw new Error("Versioni CCNL con periodi di validità sovrapposti");
      }
    }
  }
  return validated;
}

export function resolveContractProfile(profiles, { contractId, date }) {
  if (!validDate(date)) throw new Error("Data di riferimento non valida");
  const validated = validateContractProfiles(profiles);
  const matches = validated.filter(profile =>
    profile.contractId === contractId &&
    profile.effectiveFrom <= date &&
    (profile.effectiveTo === null || profile.effectiveTo === undefined || date <= profile.effectiveTo)
  );
  if (matches.length !== 1) {
    return { status: "unresolved", reason: matches.length === 0 ? "no_profile_for_period" : "multiple_profiles_for_period" };
  }
  return { status: "resolved", profile: matches[0] };
}
