import { getShiftDurationMinutes, parseClockMinutes } from "./hv17-engine.js";

const CATEGORIES = ["ordinary", "rest", "holiday", "night", "sunday"];
const DAY_KINDS = new Set(["ordinary", "rest", "holiday"]);

function validDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ""));
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function nightMinutes(startTime, endTime) {
  const start = parseClockMinutes(startTime);
  const duration = getShiftDurationMinutes(startTime, endTime);
  const end = start + duration;
  let total = 0;
  for (let day = -1; day <= 2; day += 1) {
    const nightStart = day * 1440 + 22 * 60;
    const nightEnd = day * 1440 + 30 * 60;
    total += Math.max(0, Math.min(end, nightEnd) - Math.max(start, nightStart));
  }
  return total;
}

function sundayMinutes(dateValue, startTime, endTime) {
  const midnight = Date.parse(dateValue + "T00:00:00Z") / 60000;
  const start = midnight + parseClockMinutes(startTime);
  const end = start + getShiftDurationMinutes(startTime, endTime);
  let total = 0;
  for (let day = 0; day <= 2; day += 1) {
    const dayStart = midnight + day * 1440;
    const weekday = new Date((dayStart) * 60000).getUTCDay();
    if (weekday === 0) total += Math.max(0, Math.min(end, dayStart + 1440) - Math.max(start, dayStart));
  }
  return total;
}

function roundedHours(minutes) {
  return Math.round((minutes / 60) * 100) / 100;
}

function nightOverlapMinutes(start, end) {
  let total = 0;
  for (let day = Math.floor(start / 1440) - 1; day <= Math.floor(end / 1440) + 1; day += 1) {
    total += Math.max(0, Math.min(end, day * 1440 + 30 * 60) - Math.max(start, day * 1440 + 22 * 60));
  }
  return total;
}

function sundayOverlapMinutes(start, end) {
  let total = 0;
  for (let day = Math.floor(start / 1440); day <= Math.floor(end / 1440); day += 1) {
    if (new Date(day * 86400000).getUTCDay() === 0) {
      total += Math.max(0, Math.min(end, (day + 1) * 1440) - Math.max(start, day * 1440));
    }
  }
  return total;
}

/**
 * Compare independently normalized shift and payroll data.
 * Categories such as night/Sunday overlap with ordinary/rest/holiday hours:
 * they are comparison dimensions, never additive totals.
 * Payroll labels must be mapped explicitly by the caller; unknown lines stay visible.
 */
export function compareHv17ShiftsToPayroll({ shifts, payrollItems, toleranceHours = 0.02, categoriesNotSeparatelyReported = [] }) {
  if (!Array.isArray(shifts) || !Array.isArray(payrollItems)) {
    throw new TypeError("Turni e voci cedolino devono essere array");
  }
  const tolerance = Number(toleranceHours);
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new TypeError("Tolleranza non valida");
  if (!Array.isArray(categoriesNotSeparatelyReported) || categoriesNotSeparatelyReported.some(category => !CATEGORIES.includes(category))) {
    throw new TypeError("Categorie non rendicontate separatamente non valide");
  }
  const notSeparate = new Set(categoriesNotSeparatelyReported);

  const expectedMinutes = Object.fromEntries(CATEGORIES.map(category => [category, 0]));
  const payrollHours = Object.fromEntries(CATEGORIES.map(category => [category, 0]));
  const unknownPayrollItems = [];
  const incompletePayrollItems = [];
  const categoryHasIncompleteHours = new Set();
  const shiftDetails = [];
  const shiftIntervals = [];

  for (const shift of shifts) {
    if (!validDate(shift?.date)) throw new TypeError("Data turno non valida: " + shift?.date);
    const kind = String(shift?.kind ?? "");
    if (!DAY_KINDS.has(kind)) throw new TypeError("Tipo turno non valido: " + kind);
    const minutes = getShiftDurationMinutes(shift.startTime, shift.endTime);
    const intervalStart = Date.parse(shift.date + "T00:00:00Z") / 60000 + parseClockMinutes(shift.startTime);
    shiftIntervals.push({ index: shiftIntervals.length, date: shift.date, post: String(shift.post ?? ""), start: intervalStart, end: intervalStart + minutes });
    if (kind === "ordinary" || kind === "rest" || kind === "holiday") {
      expectedMinutes[kind] += minutes;
    }
    const night = nightMinutes(shift.startTime, shift.endTime);
    expectedMinutes.night += night;
    expectedMinutes.sunday += sundayMinutes(shift.date, shift.startTime, shift.endTime);
    shiftDetails.push({
      date: shift.date,
      post: String(shift.post ?? ""),
      startTime: shift.startTime,
      endTime: shift.endTime,
      durationMinutes: minutes,
      nightMinutes: night,
      kind
    });
  }

  const overlappingShiftPairs = [];
  const overlapAffectedCategories = new Set();
  for (let i = 0; i < shiftIntervals.length; i += 1) {
    for (let j = i + 1; j < shiftIntervals.length; j += 1) {
      const left = shiftIntervals[i];
      const right = shiftIntervals[j];
      const overlapMinutes = Math.max(0, Math.min(left.end, right.end) - Math.max(left.start, right.start));
      if (overlapMinutes > 0) {
        overlapAffectedCategories.add(shifts[left.index].kind);
        overlapAffectedCategories.add(shifts[right.index].kind);
        if (nightOverlapMinutes(Math.max(left.start, right.start), Math.min(left.end, right.end)) > 0) {
          overlapAffectedCategories.add("night");
        }
        if (sundayOverlapMinutes(Math.max(left.start, right.start), Math.min(left.end, right.end)) > 0) {
          overlapAffectedCategories.add("sunday");
        }
        overlappingShiftPairs.push({
          firstShiftIndex: left.index, secondShiftIndex: right.index,
          firstDate: left.date, secondDate: right.date,
          firstPost: left.post, secondPost: right.post,
          overlapMinutes,
          reason: "Due turni si sovrappongono nel tempo: verificare duplicazione OCR o turni simultanei prima di usare i totali."
        });
      }
    }
  }

  for (const item of payrollItems) {
    const category = String(item?.category ?? "unknown");
    const rawHours = item?.hours;
    if (rawHours === null || rawHours === undefined || rawHours === "") {
      const row = {
        label: String(item?.label ?? ""),
        code: String(item?.code ?? ""),
        category: CATEGORIES.includes(category) ? category : null,
        hours: null,
        reason: "Quantità oraria assente: non viene considerata pari a zero."
      };
      incompletePayrollItems.push(row);
      if (CATEGORIES.includes(category)) categoryHasIncompleteHours.add(category);
      else unknownPayrollItems.push(row);
      continue;
    }
    const hours = Number(rawHours);
    if (!Number.isFinite(hours) || hours < 0) throw new TypeError("Ore cedolino non valide");
    if (!CATEGORIES.includes(category)) {
      unknownPayrollItems.push({
        label: String(item?.label ?? ""),
        code: String(item?.code ?? ""),
        hours,
        reason: "Voce non associata a una categoria verificata"
      });
      continue;
    }
    payrollHours[category] += hours;
  }

  const comparisons = CATEGORIES.map(category => {
    const expected = roundedHours(expectedMinutes[category]);
    const reported = Math.round(payrollHours[category] * 100) / 100;
    const difference = Math.round((reported - expected) * 100) / 100;
    const comparable = !categoryHasIncompleteHours.has(category);
    let status = comparable ? "ok" : "incomplete-payroll-data";
    if (overlapAffectedCategories.has(category)) {
      status = "overlapping-shifts-review";
    } else if (notSeparate.has(category) && reported === 0) {
      status = "not-separately-reported";
    } else if (comparable && Math.abs(difference) > tolerance) {
      status = reported === 0 && expected > 0 ? "missing-payroll-voice" : "hours-mismatch";
    }
    return {
      category,
      expectedHours: expected,
      payrollHours: reported,
      differenceHours: comparable && !notSeparate.has(category) && !overlapAffectedCategories.has(category) ? difference : null,
      status,
      comparable: comparable && !notSeparate.has(category) && !overlapAffectedCategories.has(category)
    };
  });

  const discrepancies = comparisons.filter(item => item.status !== "ok" && item.status !== "not-separately-reported");

  return {
    comparisons,
    discrepancies,
    unknownPayrollItems,
    incompletePayrollItems,
    shiftsAnalyzed: shiftDetails.length,
    shiftDetails,
    overlappingShiftPairs,
    hasOverlappingShifts: overlappingShiftPairs.length > 0,
    totalsAreNonAdditive: true,
    monetaryComparisonPerformed: false,
    categoriesNotSeparatelyReported: [...notSeparate],
    overlapAffectedCategories: [...overlapAffectedCategories],
    note: "Confronto quantitativo preliminare: le quantità mancanti non sono considerate zero; le sovrapposizioni tra turni bloccano il confronto delle sole categorie coinvolte finché non vengono verificate; notte e domenica si sovrappongono alle ore ordinarie/riposo/festive e non vanno sommate. Le categorie pagate esplicitamente a giorni possono essere escluse dal confronto orario quando non esiste una distinta voce oraria. La voce paga va associata manualmente o con una mappatura verificata; assenze, importi e maggiorazioni richiedono moduli separati e il calcolo retributivo completo."
  };
}
