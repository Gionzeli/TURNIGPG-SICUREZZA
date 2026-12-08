import test from "node:test";
import assert from "node:assert/strict";
import { italianCalendarFlags } from "../src/italian-calendar.js";

test("identifies Sunday independently from national holidays", () => {
  assert.deepEqual(italianCalendarFlags("2026-12-06"), {
    isSunday: true,
    isNationalHoliday: false,
    nationalHolidayName: null
  });
});

test("identifies fixed national holidays", () => {
  assert.equal(italianCalendarFlags("2026-12-08").nationalHolidayName, "Immacolata Concezione");
  assert.equal(italianCalendarFlags("2026-12-25").isNationalHoliday, true);
});

test("identifies Easter Sunday as a national holiday", () => {
  const flags = italianCalendarFlags("2026-04-05");
  assert.equal(flags.isSunday, true);
  assert.equal(flags.isNationalHoliday, true);
  assert.equal(flags.nationalHolidayName, "Pasqua");
});

test("identifies Easter Monday using the calendar year", () => {
  assert.equal(italianCalendarFlags("2026-04-06").nationalHolidayName, "Lunedì dell'Angelo");
});

test("rejects impossible dates", () => {
  assert.throws(() => italianCalendarFlags("2026-02-30"), /Data calendario/);
});
