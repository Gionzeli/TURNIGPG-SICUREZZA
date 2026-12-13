import test from "node:test";
import assert from "node:assert/strict";
import { getItalianPublicHolidayInfo } from "../../src/payroll/italian-holidays.js";

test("recognizes Italian fixed national holidays", () => {
  const christmas = getItalianPublicHolidayInfo("2026-12-25");
  assert.equal(christmas.isPublicHoliday, true);
  assert.equal(christmas.holidayName, "Natale");
});

test("recognizes Easter Monday", () => {
  const easterMonday = getItalianPublicHolidayInfo("2027-03-29");
  assert.equal(easterMonday.isPublicHoliday, true);
  assert.equal(easterMonday.holidayName, "Lunedì dell'Angelo");
});

test("keeps Sunday flag separate from public holiday classification", () => {
  const holidaySunday = getItalianPublicHolidayInfo("2027-08-15");
  assert.equal(holidaySunday.isPublicHoliday, true);
  assert.equal(holidaySunday.isSunday, true);
});

test("recognizes the local patron saint only when the date is explicitly configured", () => {
  const date = getItalianPublicHolidayInfo("2026-12-06");
  const configured = getItalianPublicHolidayInfo("2026-12-06", { patronSaintDate: "2026-12-06" });
  assert.equal(date.isPublicHoliday, false);
  assert.equal(configured.isPublicHoliday, true);
  assert.equal(configured.holidayName, "Santo Patrono");
});

test("keeps 4 November as a separate HV17 contractual leave marker, not a national holiday", () => {
  const result = getItalianPublicHolidayInfo("2026-11-04");
  assert.equal(result.isPublicHoliday, false);
  assert.equal(result.isFourthNovemberContractLeave, true);
});

test("rejects impossible dates", () => {
  assert.throws(() => getItalianPublicHolidayInfo("2026-02-30"), /Data non valida/);
});
