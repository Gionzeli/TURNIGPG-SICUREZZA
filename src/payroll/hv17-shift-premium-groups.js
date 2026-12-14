import { getItalianPublicHolidayInfo } from "./italian-holidays.js";
import { splitHv17ShiftByCivilDateAndNight, summarizeHv17PremiumCandidates } from "./hv17-engine.js";

/**
 * Builds premium input groups from the already-adapted, date/time/post shift rows.
 * Night window and service/recovery classifications are explicit caller inputs.
 * Overtime is deliberately not inferred from a monthly balance.
 */
export function buildHv17PremiumGroupsFromShifts({
  shifts,
  weeklyRestDates = [],
  patronSaintDate = null,
  nightWindowStart,
  nightWindowEnd,
  nightAttendanceType = null,
  riskAttendanceType = null,
  riskServiceDates = [],
  consecutiveWorkDaysBeforeRecoveryByDate = {},
  weeklyRestRecoveryConfirmedByDate = {},
  referenceDate
}) {
  if (!Array.isArray(shifts) || !Array.isArray(weeklyRestDates) ||
      !Array.isArray(riskServiceDates)) {
    throw new TypeError("Turni, riposi e classificazioni devono essere array");
  }
  if (!nightWindowStart || !nightWindowEnd) {
    throw new TypeError("Fascia notturna contrattuale non fornita: indicare inizio e fine");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(referenceDate ?? ""))) {
    throw new TypeError("Decorrenza contrattuale HV17 obbligatoria");
  }

  const restDates = new Set(weeklyRestDates);
  const riskDates = new Set(riskServiceDates);
  const bands = new Map();
  const dayFlags = new Map();
  const nightAttendanceCountByDate = new Map();
  const warnings = [];
  const shiftDetails = [];

  const addDate = (date, patronDate) => {
    if (!dayFlags.has(date)) {
      const holiday = getItalianPublicHolidayInfo(date, { patronSaintDate: patronDate });
      dayFlags.set(date, {
        isSunday: holiday.isSunday,
        isPublicHoliday: holiday.isPublicHoliday,
        isWeeklyRest: restDates.has(date),
        holidayName: holiday.holidayName
      });
    }
    return dayFlags.get(date);
  };

  for (const [index, shift] of shifts.entries()) {
    if (!shift?.date || !shift?.startTime || !shift?.endTime) {
      warnings.push({ index, reason: "Turno incompleto: non segmentato." });
      continue;
    }
    const startDate = String(shift.date);
    const startTime = String(shift.startTime);
    const endTime = String(shift.endTime);
    const endDate = endTime <= startTime
      ? new Date(Date.parse(startDate + "T00:00:00Z") + 86400000).toISOString().slice(0, 10)
      : startDate;

    const dayClassificationByDate = {};
    for (const date of [startDate, endDate]) {
      const flags = addDate(date, patronSaintDate);
      dayClassificationByDate[date] = {
        isSunday: flags.isSunday,
        isPublicHoliday: flags.isPublicHoliday,
        isWeeklyRest: flags.isWeeklyRest
      };
    }
    const split = splitHv17ShiftByCivilDateAndNight({
      startDate,
      startTime,
      endDate,
      endTime,
      nightWindowStart,
      nightWindowEnd,
      dayClassificationByDate
    });
    const firstNightSegment = split.segments.find(segment => segment.isNight);
    if (firstNightSegment) {
      nightAttendanceCountByDate.set(firstNightSegment.date,
        (nightAttendanceCountByDate.get(firstNightSegment.date) ?? 0) + 1);
    }
    shiftDetails.push({
      date: startDate,
      post: shift.post,
      totalMinutes: split.totalMinutes,
      segments: split.segments
    });

    for (const segment of split.segments) {
      const key = segment.date + "|" + String(segment.isNight);
      const current = bands.get(key) ?? {
        date: segment.date,
        isNight: segment.isNight,
        durationMinutes: 0,
        isSunday: segment.classification.isSunday,
        isPublicHoliday: segment.classification.isPublicHoliday,
        isWeeklyRest: segment.classification.isWeeklyRest
      };
      current.durationMinutes += segment.durationMinutes;
      bands.set(key, current);
    }
  }

  const orderedBands = [...bands.values()].sort((a,b) =>
    a.date.localeCompare(b.date) || Number(a.isNight) - Number(b.isNight)
  );
  const restCandidateDates = new Set();
  const groups = orderedBands.map(band => {
    const isWeeklyRest = band.isWeeklyRest && !restCandidateDates.has(band.date);
    if (isWeeklyRest) restCandidateDates.add(band.date);
    const summary = summarizeHv17PremiumCandidates([{
      durationMinutes: band.durationMinutes,
      isNight: band.isNight,
      classification: {
        isSunday: band.isSunday,
        isPublicHoliday: band.isPublicHoliday,
        isWeeklyRest: band.isWeeklyRest
      }
    }]);
    const hours = band.durationMinutes / 60;
    const quantities = {};
    if (band.isSunday && !band.isPublicHoliday) {
      quantities.sunday_hourly_allowance = hours;
    }
    if (band.isSunday) quantities.sunday_work = hours;
    if (band.isPublicHoliday) quantities.public_holiday_work = hours;
    if (riskDates.has(band.date) && !band.isNight) quantities.risk_attendance_allowance = 1;
    if (band.isNight && nightAttendanceCountByDate.has(band.date)) {
      quantities.night_attendance_allowance = nightAttendanceCountByDate.get(band.date);
    }
    if (isWeeklyRest) quantities.weekly_rest_compensation = 1;

    return {
      date: band.date,
      isSunday: band.isSunday,
      isPublicHoliday: band.isPublicHoliday,
      isWeeklyRest,
      isNight: band.isNight,
      nightAttendanceType,
      isRiskService: riskDates.has(band.date),
      riskAttendanceType,
      isOvertime: false,
      weeklyRestRecoveryConfirmed: weeklyRestRecoveryConfirmedByDate[band.date] === true,
      consecutiveWorkDaysBeforeRecovery:
        consecutiveWorkDaysBeforeRecoveryByDate[band.date] ?? null,
      referenceDate,
      quantities,
      summary: summary
    };
  });

  if (shifts.length && !orderedBands.length) {
    warnings.push({ reason: "Nessun segmento di turno utilizzabile." });
  }
  return {
    groups,
    shiftDetails,
    warnings,
    overtimeAutoClassified: false,
    note: "Domeniche e festività nazionali sono classificate dal calendario italiano; i riposi derivano dalle date esplicitamente fornite. La fascia notturna e le tipologie di servizio sono input espliciti. Lo straordinario non viene dedotto dal totale mensile."
  };
}


/**
 * Uses only reader-adapter roles already marked as verified sample mappings.
 * No free-text label matching is performed here.
 */
export function mapKnownHv17PremiumCandidateRoles({ section, groups, payrollLines }) {
  if (!Array.isArray(groups) || !Array.isArray(payrollLines)) {
    throw new TypeError("Gruppi e righe cedolino richiesti per la mappatura");
  }
  const availableRoles = new Set(payrollLines.map(line => line?.payrollRole).filter(Boolean));
  const map = {};
  const candidateCodes = new Set(groups.flatMap(group => {
    const isWeeklyRest = group.isWeeklyRest === true;
    const codes = [];
    if (section === "private-security") {
      if (group.isSunday && !group.isPublicHoliday) codes.push("sunday_hourly_allowance");
      if (group.isNight && group.nightAttendanceType === "fixed-post-or-control-room") codes.push("night_attendance_allowance");
      if (group.isRiskService && group.riskAttendanceType === "fixed-post-or-control-room") codes.push("risk_attendance_allowance");
      if (isWeeklyRest && Number(group.consecutiveWorkDaysBeforeRecovery) >= 7) {
        codes.push("weekly_rest_compensation");
      }
    } else if (section === "security-services") {
      if (group.isSunday && !group.isPublicHoliday && !group.isNight) codes.push("sunday_work");
    }
    return codes;
  }));
  const roleByCode = {
    sunday_hourly_allowance: "sunday-work-allowance",
    night_attendance_allowance: "night-work-allowance-snpf",
    risk_attendance_allowance: "fixed-day-post-allowance",
    weekly_rest_compensation: "weekly-rest-not-recovered-40",
    sunday_work: "sunday-premium-15"
  };
  for (const code of candidateCodes) {
    const role = roleByCode[code];
    if (role && availableRoles.has(role)) map[code] = role;
  }
  return map;
}
