import test from "node:test";
import assert from "node:assert/strict";
import { buildGoogleCalendarEventFromShift } from "../src/membership/google-calendar-shift-event-mapper.js";
import { createGoogleCalendarApiClient } from "../src/membership/google-calendar-api-client.js";

test("maps the PWA shift schema to a Calendar event with Rome timezone and 60/15-minute reminders", () => {
  const event = buildGoogleCalendarEventFromShift({
    id: "shift_001", date: "2026-12-10", start_time: "08:00", end_time: "16:00",
    post: "Ingresso principale", address: "Via Roma 10, Bari"
  });
  assert.equal(event.summary, "Turno - Ingresso principale");
  assert.equal(event.location, "Ingresso principale, Via Roma 10, Bari");
  assert.equal(event.start.dateTime, "2026-12-10T08:00:00");
  assert.equal(event.end.dateTime, "2026-12-10T16:00:00");
  assert.equal(event.start.timeZone, "Europe/Rome");
  assert.deepEqual(event.reminders.overrides, [{ method: "popup", minutes: 60 }, { method: "popup", minutes: 15 }]);
});

test("maps overnight shifts to the following calendar day", () => {
  const event = buildGoogleCalendarEventFromShift({
    id: "night_shift", date: "2026-12-10", start_time: "22:00", end_time: "06:00", post: "Portineria"
  });
  assert.equal(event.start.dateTime, "2026-12-10T22:00:00");
  assert.equal(event.end.dateTime, "2026-12-11T06:00:00");
  assert.equal(event.location, "Portineria");
});

test("rejects malformed or incomplete shifts without changing the source object", () => {
  const shift = { id: "shift_002", date: "2026-12-10", start_time: "08:00", end_time: "16:00", post: "Sede" };
  const before = structuredClone(shift);
  buildGoogleCalendarEventFromShift(shift);
  assert.deepEqual(shift, before);
  assert.throws(() => buildGoogleCalendarEventFromShift({ ...shift, post: "" }), error => error.code === "invalid-argument");
  assert.throws(() => buildGoogleCalendarEventFromShift({ ...shift, start_time: "25:00" }), error => error.code === "invalid-argument");
  assert.throws(() => buildGoogleCalendarEventFromShift({ ...shift, id: "../bad" }), error => error.code === "invalid-argument");
});

test("mapped shift event passes the API client validation boundary", async () => {
  const event = buildGoogleCalendarEventFromShift({
    id: "shift_003", date: "2026-12-10", start_time: "08:00", end_time: "16:00", post: "Sede"
  });
  const client = createGoogleCalendarApiClient({ fetchImpl: async (url, options) => ({
    status: 200, ok: true, text: async () => JSON.stringify(JSON.parse(options.body))
  }) });
  const result = await client.insertEvent({ event, accessToken: "synthetic-access-token-123456" });
  assert.equal(result.id, event.id);
});