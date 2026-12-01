import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarApiClient, googleCalendarEventIdForShift } from "../src/membership/google-calendar-api-client.js";

const event = {
  summary: "Servizio di vigilanza",
  location: "Via Roma 10, Bari",
  start: { dateTime: "2026-12-10T08:00:00+01:00", timeZone: "Europe/Rome" },
  end: { dateTime: "2026-12-10T16:00:00+01:00", timeZone: "Europe/Rome" }
};
const token = "synthetic-access-token-123456";
function response(status, data = {}) {
  return { status, ok: status >= 200 && status < 300, text: async () => status === 204 ? "" : JSON.stringify(data) };
}

test("stable shift event IDs are deterministic and Google-compatible", () => {
  const first = googleCalendarEventIdForShift("shift_2026_12_10");
  assert.equal(first, googleCalendarEventIdForShift("shift_2026_12_10"));
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, googleCalendarEventIdForShift("shift_2026_12_11"));
  assert.throws(() => googleCalendarEventIdForShift("../shift"));
});

test("upsert inserts with stable ID when event is missing and patches on later sync", async () => {
  const calls = [];
  let exists = false;
  const client = createGoogleCalendarApiClient({
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (options.method === "GET") return exists ? response(200, { id: event.id }) : response(404);
      if (options.method === "POST") { exists = true; const payload = JSON.parse(options.body); return response(200, payload); }
      if (options.method === "PATCH") return response(200, JSON.parse(options.body));
      throw new Error("Unexpected request");
    }
  });
  const stableEvent = { ...event, id: googleCalendarEventIdForShift("shift_123") };
  const inserted = await client.upsertEvent({ event: stableEvent, accessToken: token });
  assert.equal(inserted.id, stableEvent.id);
  const patched = await client.upsertEvent({ event: stableEvent, accessToken: token });
  assert.equal(patched.id, stableEvent.id);
  assert.deepEqual(calls.map(call => call.options.method), ["GET", "POST", "GET", "PATCH"]);
  assert.ok(calls.every(call => call.url.startsWith("https://www.googleapis.com/calendar/v3/")));
  assert.ok(calls.every(call => call.options.headers.Authorization === "Bearer " + token));
});

test("delete is idempotent when Google reports the event missing", async () => {
  const client = createGoogleCalendarApiClient({ fetchImpl: async () => response(404) });
  const result = await client.deleteEvent({ eventId: googleCalendarEventIdForShift("shift_456"), accessToken: token });
  assert.equal(result, null);
});

test("rejects malformed event times, unsafe IDs and maps auth/rate-limit errors", async () => {
  const client = createGoogleCalendarApiClient({ fetchImpl: async () => response(401) });
  const id = googleCalendarEventIdForShift("shift_789");
  await assert.rejects(() => client.insertEvent({ event: { ...event, id, end: event.start }, accessToken: token }), error => error.code === "invalid-argument");
  await assert.rejects(() => client.getEvent({ eventId: "../other", accessToken: token }), error => error.code === "invalid-argument");
  await assert.rejects(() => client.getEvent({ eventId: id, accessToken: token }), error => error.code === "unauthenticated");
  const rateLimited = createGoogleCalendarApiClient({ fetchImpl: async () => response(429) });
  await assert.rejects(() => rateLimited.getEvent({ eventId: id, accessToken: token }), error => error.code === "unavailable");
});