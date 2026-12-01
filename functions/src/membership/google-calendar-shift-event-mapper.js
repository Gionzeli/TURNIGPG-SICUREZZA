import { googleCalendarEventIdForShift } from "./google-calendar-api-client.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function addOneDay(dateValue) {
  const [year, month, day] = dateValue.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + 1));
  return [date.getUTCFullYear(), String(date.getUTCMonth() + 1).padStart(2, "0"), String(date.getUTCDate()).padStart(2, "0")].join("-");
}

/** Converts the existing PWA shift shape to a Calendar event without changing local shift data. */
export function buildGoogleCalendarEventFromShift(shift) {
  if (!shift || typeof shift !== "object" || Array.isArray(shift) ||
      typeof shift.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(shift.id) ||
      typeof shift.date !== "string" || !DATE_RE.test(shift.date) ||
      typeof shift.start_time !== "string" || !TIME_RE.test(shift.start_time) ||
      typeof shift.end_time !== "string" || !TIME_RE.test(shift.end_time)) {
    const error = new Error("Turno non valido per la sincronizzazione Google Calendar.");
    error.code = "invalid-argument";
    throw error;
  }
  const post = typeof shift.post === "string" ? shift.post.trim() : "";
  const address = typeof shift.address === "string" ? shift.address.trim() : "";
  if (!post || post.length > 1024 || address.length > 2048) {
    const error = new Error("Postazione o indirizzo del turno non valido.");
    error.code = "invalid-argument";
    throw error;
  }
  const startMinutes = Number(shift.start_time.slice(0, 2)) * 60 + Number(shift.start_time.slice(3, 5));
  const endMinutes = Number(shift.end_time.slice(0, 2)) * 60 + Number(shift.end_time.slice(3, 5));
  const endDate = endMinutes <= startMinutes ? addOneDay(shift.date) : shift.date;
  const description = "Servizio: " + post + (address ? "\nIndirizzo: " + address : "") +
    "\nData: " + shift.date + "\nOrario: " + shift.start_time + "–" + shift.end_time;
  return Object.freeze({
    id: googleCalendarEventIdForShift(shift.id),
    summary: "Turno - " + post,
    location: address ? post + ", " + address : post,
    description,
    start: { dateTime: shift.date + "T" + shift.start_time + ":00", timeZone: "Europe/Rome" },
    end: { dateTime: endDate + "T" + shift.end_time + ":00", timeZone: "Europe/Rome" },
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 60 }, { method: "popup", minutes: 15 }] }
  });
}