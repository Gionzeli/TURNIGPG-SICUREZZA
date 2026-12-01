import { createHash } from "node:crypto";

const API_ROOT = "https://www.googleapis.com/calendar/v3";
const DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})?$/;
const EVENT_ID_RE = /^[a-v0-9]{5,1024}$/;
const DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

function fail(code, message) { const error = new Error(message); error.code = code; throw error; }

function validateEvent(event) {
  if (!event || typeof event !== "object" || Array.isArray(event) ||
      Object.keys(event).some(key => !["summary", "description", "location", "start", "end", "id", "reminders"].includes(key)) ||
      typeof event.summary !== "string" || !event.summary.trim() || event.summary.length > 1024 ||
      (event.description !== undefined && (typeof event.description !== "string" || event.description.length > 8192)) ||
      (event.location !== undefined && (typeof event.location !== "string" || event.location.length > 2048)) ||
      !event.start || !event.end ||
      typeof event.start.dateTime !== "string" || !DATE_TIME_RE.test(event.start.dateTime) ||
      typeof event.end.dateTime !== "string" || !DATE_TIME_RE.test(event.end.dateTime) ||
      event.start.timeZone !== "Europe/Rome" || event.end.timeZone !== "Europe/Rome" ||
      (event.reminders !== undefined && (!event.reminders || event.reminders.useDefault !== false ||
        !Array.isArray(event.reminders.overrides) || event.reminders.overrides.length > 5 ||
        event.reminders.overrides.some(item => !item || item.method !== "popup" || !Number.isInteger(item.minutes) || item.minutes < 0 || item.minutes > 40320)))) {
    fail("invalid-argument", "Google Calendar event payload is invalid.");
  }
  const start = Date.parse(event.start.dateTime);
  const end = Date.parse(event.end.dateTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) fail("invalid-argument", "Google Calendar event interval is invalid.");
  if (event.id !== undefined && (typeof event.id !== "string" || !EVENT_ID_RE.test(event.id))) fail("invalid-argument", "Google Calendar event identifier is invalid.");
  return event;
}

async function parseResponse(response) {
  if (!response || typeof response.status !== "number") fail("unavailable", "Google Calendar API response is invalid.");
  if (response.status === 204) return null;
  if (typeof response.text !== "function") fail("unavailable", "Google Calendar API response is invalid.");
  const text = await response.text();
  if (typeof text !== "string" || text.length > MAX_RESPONSE_CHARS) fail("unavailable", "Google Calendar API response is too large.");
  if (!text) return null;
  let data;
  try { data = JSON.parse(text); } catch { fail("unavailable", "Google Calendar API response could not be parsed."); }
  if (!data || typeof data !== "object" || Array.isArray(data)) fail("unavailable", "Google Calendar API response shape is invalid.");
  return data;
}

/** Server-only client. Fixed API origin and deterministic event IDs support safe retries. */
export function createGoogleCalendarApiClient({ fetchImpl }) {
  if (typeof fetchImpl !== "function") throw new TypeError("Server HTTP transport is required.");
  async function request({ method, calendarId, eventId, accessToken, event, allowNotFound = false }) {
    if (typeof accessToken !== "string" || accessToken.length < 16 || accessToken.length > 16384 ||
        typeof calendarId !== "string" || !calendarId || calendarId.length > 512 || /[\u0000-\u001f\u007f]/.test(calendarId)) {
      fail("invalid-argument", "Google Calendar API request context is invalid.");
    }
    const path = eventId === undefined
      ? "/calendars/" + encodeURIComponent(calendarId) + "/events"
      : "/calendars/" + encodeURIComponent(calendarId) + "/events/" + encodeURIComponent(eventId);
    let response;
    try {
      response = await fetchImpl(API_ROOT + path, {
        method,
        headers: { Authorization: "Bearer " + accessToken, Accept: "application/json", ...(event ? { "Content-Type": "application/json" } : {}) },
        ...(event ? { body: JSON.stringify(event) } : {}),
        redirect: "error"
      });
    } catch { fail("unavailable", "Google Calendar API request failed."); }
    if (allowNotFound && response && response.status === 404) return null;
    if (response && response.status === 401) fail("unauthenticated", "Google Calendar authorization must be renewed.");
    if (response && response.status === 403) fail("permission-denied", "Google Calendar permission was denied.");
    if (response && response.status === 404 && method === "DELETE") return null;
    if (response && response.status === 409) fail("already-exists", "Google Calendar event already exists.");
    if (response && (response.status === 429 || response.status >= 500)) fail("unavailable", "Google Calendar API is temporarily unavailable.");
    if (!response || !response.ok) fail("failed-precondition", "Google Calendar API rejected the request.");
    return parseResponse(response);
  }
  return Object.freeze({
    async getEvent({ calendarId = "primary", eventId, accessToken }) {
      if (typeof eventId !== "string" || !EVENT_ID_RE.test(eventId)) fail("invalid-argument", "Google Calendar event identifier is invalid.");
      return request({ method: "GET", calendarId, eventId, accessToken, allowNotFound: true });
    },
    async insertEvent({ calendarId = "primary", event, accessToken }) {
      validateEvent(event);
      if (typeof event.id !== "string" || !EVENT_ID_RE.test(event.id)) fail("invalid-argument", "A deterministic Google Calendar event ID is required.");
      return request({ method: "POST", calendarId, accessToken, event });
    },
    async patchEvent({ calendarId = "primary", eventId, event, accessToken }) {
      if (typeof eventId !== "string" || !EVENT_ID_RE.test(eventId)) fail("invalid-argument", "Google Calendar event identifier is invalid.");
      validateEvent(event);
      if (event.id !== undefined && event.id !== eventId) fail("invalid-argument", "Google Calendar event ID mismatch.");
      return request({ method: "PATCH", calendarId, eventId, accessToken, event });
    },
    async deleteEvent({ calendarId = "primary", eventId, accessToken }) {
      if (typeof eventId !== "string" || !EVENT_ID_RE.test(eventId)) fail("invalid-argument", "Google Calendar event identifier is invalid.");
      return request({ method: "DELETE", calendarId, eventId, accessToken });
    },
    async upsertEvent({ calendarId = "primary", event, accessToken }) {
      validateEvent(event);
      if (typeof event.id !== "string" || !EVENT_ID_RE.test(event.id)) fail("invalid-argument", "A deterministic Google Calendar event ID is required.");
      const existing = await this.getEvent({ calendarId, eventId: event.id, accessToken });
      if (existing) return this.patchEvent({ calendarId, eventId: event.id, event, accessToken });
      try { return await this.insertEvent({ calendarId, event, accessToken }); }
      catch (error) {
        if (error && error.code === "already-exists") return this.patchEvent({ calendarId, eventId: event.id, event, accessToken });
        throw error;
      }
    }
  });
}

export function googleCalendarEventIdForShift(shiftId) {
  if (typeof shiftId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(shiftId)) fail("invalid-argument", "A stable local shift identifier is required.");
  return createHash("sha256").update("turnigpg-shift:" + shiftId).digest("hex");
}