/**
 * Conservative allocation of HV17 GPG premium minutes.
 * Premium classifications require explicit, non-overlapping minute intervals.
 * Sunday allowance is tracked as a separate hourly item; whether it cumulates
 * with another premium remains pending unless a dated rule is supplied.
 */
const PREMIUM_CODES = new Set([
  "overtime_weekday",
  "overtime_weekly_rest",
  "overtime_holiday",
  "holiday_work"
]);

export function allocateHv17GpgPremiumMinutes({
  segments = [],
  allocations = [],
  sundayRateCentsPerHour = null
} = {}) {
  if (!Array.isArray(segments) || !Array.isArray(allocations)) {
    throw new TypeError("segments and allocations must be arrays");
  }
  if (sundayRateCentsPerHour !== null &&
      (!Number.isSafeInteger(sundayRateCentsPerHour) || sundayRateCentsPerHour < 0)) {
    throw new TypeError("sundayRateCentsPerHour must be null or a non-negative integer");
  }
  const byId = new Map();
  for (const segment of segments) {
    if (!segment || typeof segment.id !== "string" || !segment.id ||
        !Number.isSafeInteger(segment.startMinute) || !Number.isSafeInteger(segment.endMinute) ||
        segment.startMinute < 0 || segment.endMinute > 1440 ||
        segment.endMinute <= segment.startMinute) {
      throw new TypeError("each segment needs id and valid startMinute/endMinute bounds");
    }
    if (byId.has(segment.id)) throw new TypeError("segment ids must be unique");
    byId.set(segment.id, { ...segment, intervals: [] });
  }

  for (const item of allocations) {
    if (!item || !byId.has(item.segmentId) || !PREMIUM_CODES.has(item.category) ||
        !Number.isSafeInteger(item.startMinute) || !Number.isSafeInteger(item.endMinute) ||
        item.endMinute <= item.startMinute) {
      throw new TypeError("allocation needs a known segment, premium category and valid interval");
    }
    const segment = byId.get(item.segmentId);
    if (item.startMinute < segment.startMinute || item.endMinute > segment.endMinute) {
      throw new RangeError("premium allocation must stay inside its source segment");
    }
    if (segment.intervals.some(x => item.startMinute < x.endMinute && item.endMinute > x.startMinute)) {
      throw new RangeError("the same minutes cannot be assigned to multiple premium categories");
    }
    segment.intervals.push(item);
  }

  const totals = Object.fromEntries([...PREMIUM_CODES].map(code => [code, 0]));
  const lines = [];
  for (const segment of byId.values()) {
    for (const item of segment.intervals) {
      const minutes = item.endMinute - item.startMinute;
      totals[item.category] += minutes;
      lines.push({ segmentId: segment.id, category: item.category, minutes,
        startMinute: item.startMinute, endMinute: item.endMinute, status: "allocated_explicitly" });
    }
  }

  const sundayMinutes = [...byId.values()].filter(x => x.sunday === true)
    .reduce((sum, x) => sum + x.endMinute - x.startMinute, 0);
  const sundayAllowanceCents = sundayRateCentsPerHour === null
    ? null
    : Math.round(sundayRateCentsPerHour * sundayMinutes / 60);
  const sundayOverlapsPremium = [...byId.values()].some(x => x.sunday === true && x.intervals.length > 0);

  return {
    status: allocations.length === 0 ? "awaiting_explicit_allocation" : "calculated_with_explicit_intervals",
    premiumMinutes: totals,
    allocatedPremiumMinutes: Object.values(totals).reduce((a, b) => a + b, 0),
    lines,
    sunday: {
      minutes: sundayMinutes,
      rateCentsPerHour: sundayRateCentsPerHour,
      amountCents: sundayAllowanceCents,
      status: sundayRateCentsPerHour === null ? "pending_verified_rate" : "separate_allowance",
      cumulationStatus: sundayOverlapsPremium ? "pending_contractual_cumulation_review" : "no_premium_overlap"
    },
    safeguards: [
      "Ogni minuto di maggiorazione deve essere attribuito a un solo codice percentuale.",
      "Le categorie percentuali richiedono intervalli espliciti e non sovrapposti.",
      "L'indennità domenicale è calcolata separatamente sulle ore di domenica.",
      "Il cumulo dell'indennità domenicale con altre maggiorazioni resta da verificare se gli intervalli coincidono."
    ]
  };
}
