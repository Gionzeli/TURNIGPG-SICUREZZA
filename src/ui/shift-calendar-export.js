const TIME_ZONE = "Europe/Rome";

function escapeICalendar(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function addOneDay(dateValue) {
  const [year, month, day] = dateValue.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + 1));
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0")
  ].join("-");
}

function isValidCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function localDateTime(dateValue, timeValue) {
  return dateValue.replace(/-/g, "") + "T" + timeValue.replace(":", "") + "00";
}

function foldLine(line) {
  const parts = [];
  let current = "";
  let byteLength = 0;
  const encoder = new TextEncoder();
  for (const character of line) {
    const characterBytes = encoder.encode(character).length;
    if (byteLength + characterBytes > 75) {
      parts.push(current);
      current = " " + character;
      byteLength = 1 + characterBytes;
    } else {
      current += character;
      byteLength += characterBytes;
    }
  }
  parts.push(current);
  return parts.join("\r\n");
}

export function buildShiftCalendarEvent(shift, { now = new Date(), uid = globalThis.crypto?.randomUUID?.(), sequence = 0 } = {}) {
  if (!shift || typeof shift !== "object") throw new TypeError("Turno non valido.");
  if (!isValidCalendarDate(shift.date)) throw new TypeError("Data del turno non valida.");
  const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!timePattern.test(shift.start_time ?? "") || !timePattern.test(shift.end_time ?? "")) {
    throw new TypeError("Per creare l’evento servono ora di inizio e fine.");
  }
  const post = typeof shift.post === "string" ? shift.post.trim() : "";
  const address = typeof shift.address === "string" ? shift.address.trim() : "";
  if (!post) throw new TypeError("Inserisci la postazione del servizio prima di creare l’evento.");
  const [startHour, startMinute] = shift.start_time.split(":").map(Number);
  const [endHour, endMinute] = shift.end_time.split(":").map(Number);
  const startTotal = startHour * 60 + startMinute;
  const endTotal = endHour * 60 + endMinute;
  const endDate = endTotal <= startTotal ? addOneDay(shift.date) : shift.date;
  const shiftUid = typeof shift.id === "string" ? shift.id.replace(/[^A-Za-z0-9_-]/g, "") : "";
  const safeUid = typeof uid === "string" && uid ? uid : (shiftUid ? "turnigpg-" + shiftUid : "turnigpg-" + now.getTime() + "-" + Math.random().toString(36).slice(2));
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const location = escapeICalendar(address ? post + ", " + address : post);
  const description = escapeICalendar(
    "Servizio: " + post + (address ? "\nIndirizzo: " + address : "") +
    "\nData: " + shift.date + "\nOrario: " + shift.start_time + "–" + shift.end_time
  );
  const summary = escapeICalendar("Turno - " + post);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Turni GPG//Promemoria turni//IT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VTIMEZONE",
    "TZID:" + TIME_ZONE,
    "X-LIC-LOCATION:" + TIME_ZONE,
    "BEGIN:DAYLIGHT",
    "TZOFFSETFROM:+0100",
    "TZOFFSETTO:+0200",
    "TZNAME:CEST",
    "DTSTART:19700329T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
    "END:DAYLIGHT",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0200",
    "TZOFFSETTO:+0100",
    "TZNAME:CET",
    "DTSTART:19701025T030000",
    "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    "UID:" + safeUid + "@turnigpg",
    "DTSTAMP:" + stamp,
    "SEQUENCE:" + Math.max(0, Number(sequence) || 0),
    "DTSTART;TZID=" + TIME_ZONE + ":" + localDateTime(shift.date, shift.start_time),
    "DTEND;TZID=" + TIME_ZONE + ":" + localDateTime(endDate, shift.end_time),
    "SUMMARY:" + summary,
    "LOCATION:" + location,
    "DESCRIPTION:" + description,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-PT60M",
    "DESCRIPTION:Tra 60 minuti inizia il turno presso " + escapeICalendar(post),
    "END:VALARM",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-PT15M",
    "DESCRIPTION:Tra 15 minuti inizia il turno presso " + escapeICalendar(post),
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

async function deliverCalendarFile(calendar, filename) {
  const blob = new Blob([calendar], { type: "text/calendar;charset=utf-8" });
  if (typeof File !== "undefined" && typeof navigator !== "undefined" &&
      typeof navigator.share === "function" && typeof navigator.canShare === "function") {
    const file = new File([blob], filename, { type: "text/calendar" });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: "Turni GPG - Calendario",
          text: "Scegli il calendario disponibile sul dispositivo per aggiungere i turni."
        });
        return { method: "share" };
      } catch (error) {
        if (error?.name === "AbortError") return { cancelled: true };
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { method: "download" };
}

export function downloadShiftCalendarEvent(shift) {
  const calendar = buildShiftCalendarEvent(shift);
  return deliverCalendarFile(calendar, "turno-" + shift.date + "-" + (shift.start_time || "").replace(":", "") + ".ics");
}


function extractCalendarComponent(calendar, component) {
  const match = calendar.match(new RegExp("BEGIN:" + component + "\\r?\\n[\\s\\S]*?END:" + component));
  return match ? match[0] : "";
}

export function selectActiveShiftsForCalendarExport(shifts, { today = new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE }).format(new Date()) } = {}) {
  if (!Array.isArray(shifts)) return [];
  return shifts.filter(shift =>
    shift &&
    isValidCalendarDate(shift.date) &&
    shift.date >= today
  );
}

export function buildShiftCalendarBatch(entries, { now = new Date() } = {}) {
  if (!Array.isArray(entries) || !entries.length) throw new TypeError("Non ci sono turni da trasferire.");
  const calendars = entries.map(entry => {
    const shift = entry?.shift || entry;
    const sequence = entry?.shift ? entry.sequence : 0;
    const stableUid = typeof shift.id === "string" ? "turnigpg-" + shift.id.replace(/[^A-Za-z0-9_-]/g, "") : undefined;
    return buildShiftCalendarEvent(shift, { now, sequence, uid: stableUid });
  });
  const timezone = extractCalendarComponent(calendars[0], "VTIMEZONE");
  const events = calendars.map(calendar => extractCalendarComponent(calendar, "VEVENT"));
  if (!timezone || events.some(event => !event)) throw new Error("Non è stato possibile preparare tutti gli eventi.");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Turni GPG//Promemoria turni//IT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    timezone,
    ...events,
    "END:VCALENDAR",
    ""
  ].join("\r\n");
}

export function downloadShiftCalendarBatch(entries) {
  const calendar = buildShiftCalendarBatch(entries);
  return deliverCalendarFile(calendar, "turni-gpg-" + new Date().toISOString().slice(0, 10) + ".ics");
}
