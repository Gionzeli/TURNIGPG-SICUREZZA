/**
 * Neutral shift-time segmentation for the payroll comparison engine.
 * It classifies clock time only; it does NOT decide contractual premium rates,
 * overtime thresholds, or legal entitlement. Those require dated verified rules.
 */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const MINUTES_PER_DAY = 1440;

function validDate(value) {
  if (!DATE_RE.test(String(value || ""))) return false;
  const d = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
function parseTime(value) {
  if (!TIME_RE.test(String(value || ""))) return null;
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
function isoAddDays(date, days) {
  const d = new Date(date + "T12:00:00.000Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function isSunday(date) {
  return new Date(date + "T12:00:00.000Z").getUTCDay() === 0;
}

/**
 * Split a shift at midnight and at configured night-window boundaries.
 * Overnight shifts retain serviceDate (the original start date) while each
 * segment gets its own calendarDate for Sunday/holiday classification.
 */
export function segmentShiftTime(shift, {
  nightStart = "22:00",
  nightEnd = "06:00",
  holidays = []
} = {}) {
  if (!shift || !validDate(shift.date)) throw new TypeError("shift.date must be a real ISO date");
  const start = parseTime(shift.start_time);
  const end = parseTime(shift.end_time);
  const ns = parseTime(nightStart), ne = parseTime(nightEnd);
  if (start === null || end === null || ns === null || ne === null || ns === ne) {
    throw new TypeError("shift times and night window must be valid HH:MM values");
  }
  let duration = end - start;
  if (duration <= 0) duration += MINUTES_PER_DAY;
  if (duration > MINUTES_PER_DAY) throw new RangeError("shift duration cannot exceed 24 hours");
  const holidaySet = new Set(holidays.filter(validDate));
  const result = [];
  let cursor = start;
  const absoluteEnd = start + duration;
  while (cursor < absoluteEnd) {
    const dayOffset = Math.floor(cursor / MINUTES_PER_DAY);
    const calendarDate = isoAddDays(shift.date, dayOffset);
    const minute = cursor % MINUTES_PER_DAY;
    const night = ns > ne ? (minute >= ns || minute < ne) : (minute >= ns && minute < ne);
    let nextBoundary = Math.min(absoluteEnd, (dayOffset + 1) * MINUTES_PER_DAY);
    const boundaries = [ns, ne].map(v => v + dayOffset * MINUTES_PER_DAY)
      .filter(v => v > cursor && v < nextBoundary);
    if (boundaries.length) nextBoundary = Math.min(nextBoundary, ...boundaries);
    const segmentMinutes = nextBoundary - cursor;
    result.push({
      serviceDate: shift.date,
      calendarDate,
      startMinute: minute,
      endMinute: nextBoundary - dayOffset * MINUTES_PER_DAY,
      minutes: segmentMinutes,
      night,
      sunday: isSunday(calendarDate),
      holiday: holidaySet.has(calendarDate)
    });
    cursor = nextBoundary;
  }
  return result;
}

/** Summarize clock-time categories; overlapping categories are intentional. */
export function summarizeShiftTime(shift, options = {}) {
  const segments = segmentShiftTime(shift, options);
  return {
    serviceDate: shift.date,
    totalMinutes: segments.reduce((n, s) => n + s.minutes, 0),
    nightMinutes: segments.filter(s => s.night).reduce((n, s) => n + s.minutes, 0),
    sundayMinutes: segments.filter(s => s.sunday).reduce((n, s) => n + s.minutes, 0),
    holidayMinutes: segments.filter(s => s.holiday).reduce((n, s) => n + s.minutes, 0),
    segments
  };
}

/**
 * Convert explicitly supplied overtime minutes and verified premium rates into
 * money. Never derives overtime from a single shift or guesses a rate.
 */
export function calculateVerifiedPremiums({
  hourlyRateCents,
  categories = {},
  rules = []
} = {}) {
  if (!Number.isSafeInteger(hourlyRateCents) || hourlyRateCents < 0) {
    throw new TypeError("hourlyRateCents must be a non-negative integer");
  }
  const lines = [];
  let totalCents = 0;
  for (const [code, minutesValue] of Object.entries(categories)) {
    const minutes = Number(minutesValue);
    if (!Number.isSafeInteger(minutes) || minutes < 0) throw new TypeError("category minutes must be non-negative integers");
    if (!minutes) continue;
    const rule = rules.find(item => item && item.code === code && item.status === "source_verified" &&
      Number.isFinite(item.amount) && item.amount >= 0 && item.unit === "PERCENT");
    if (!rule) {
      lines.push({ code, minutes, status: "pending_verification", amountCents: null });
      continue;
    }
    const cents = Math.round(hourlyRateCents * (minutes / 60) * (rule.amount / 100));
    totalCents += cents;
    lines.push({ code, minutes, status: "calculated", ratePercent: rule.amount, amountCents: cents, ruleId: rule.id });
  }
  return { lines, totalCents, hasPending: lines.some(line => line.status === "pending_verification") };
}
