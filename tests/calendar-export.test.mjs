import test from "node:test";
import assert from "node:assert/strict";
import {
  buildShiftCalendarBatch,
  buildShiftCalendarEvent
} from "../src/ui/shift-calendar-export.js";

const shift = (id, overrides = {}) => ({
  id,
  date: "2026-12-03",
  type: "turno",
  post: "Postazione di prova",
  address: "Via Roma 10, Bari",
  start_time: "10:00",
  end_time: "18:00",
  ...overrides
});

test("batch contains one calendar and all selected shifts with stable UIDs", () => {
  const ics = buildShiftCalendarBatch([
    { shift: shift("shift-A"), sequence: 0 },
    { shift: shift("shift-B", { date: "2026-12-04" }), sequence: 2 }
  ], { now: new Date("2026-12-01T10:00:00Z") });

  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.equal((ics.match(/END:VEVENT/g) || []).length, 2);
  assert.match(ics, /UID:turnigpg-shift-A@turnigpg/);
  assert.match(ics, /UID:turnigpg-shift-B@turnigpg/);
  assert.match(ics, /SEQUENCE:0/);
  assert.match(ics, /SEQUENCE:2/);
  assert.equal((ics.match(/TRIGGER:-PT60M/g) || []).length, 2);
  assert.equal((ics.match(/TRIGGER:-PT15M/g) || []).length, 2);
});

test("edited shift can carry a higher sequence while keeping the same UID", () => {
  const ics = buildShiftCalendarBatch([
    { shift: shift("same-shift", { post: "Postazione aggiornata" }), sequence: 3 }
  ]);
  assert.match(ics, /UID:turnigpg-same-shift@turnigpg/);
  assert.match(ics, /SEQUENCE:3/);
  assert.match(ics, /SUMMARY:Turno - Postazione aggiornata/);
});

test("night shift ends on the following local date", () => {
  const ics = buildShiftCalendarEvent(shift("night-shift", {
    date: "2026-12-03",
    start_time: "22:00",
    end_time: "06:00"
  }), { uid: "turnigpg-night-shift", now: new Date("2026-12-01T10:00:00Z") });
  assert.match(ics, /DTEND;TZID=Europe\/Rome:20261204T060000/);
});

test("calendar event exports when optional service address is missing", () => {
  const ics = buildShiftCalendarEvent(shift("missing-address", { address: "" }), {
    uid: "turnigpg-missing-address",
    now: new Date("2026-12-01T10:00:00Z")
  });
  assert.match(ics, /LOCATION:Postazione di prova/);
  assert.doesNotMatch(ics, /Indirizzo:/);
  assert.match(ics, /TRIGGER:-PT60M/);
  assert.match(ics, /TRIGGER:-PT15M/);
});


test("active calendar export includes today and future shifts, but excludes past dates", async () => {
  const { selectActiveShiftsForCalendarExport } = await import("../src/ui/shift-calendar-export.js");
  const shifts = [
    shift("yesterday", { date: "2026-11-30" }),
    shift("today", { date: "2026-12-01" }),
    shift("previously-entered", { date: "2026-12-05" }),
    shift("later", { date: "2027-01-02" }),
    shift("invalid", { date: "" })
  ];
  const selected = selectActiveShiftsForCalendarExport(shifts, { today: "2026-12-01" });
  assert.deepEqual(selected.map(item => item.id), ["today", "previously-entered", "later"]);
});

test("active calendar export accepts shifts saved on earlier days when their service date is still active", async () => {
  const { selectActiveShiftsForCalendarExport } = await import("../src/ui/shift-calendar-export.js");
  const oldEntry = shift("saved-days-ago", { date: "2026-12-08" });
  assert.deepEqual(
    selectActiveShiftsForCalendarExport([oldEntry], { today: "2026-12-01" }),
    [oldEntry]
  );
});


test("calendar event rejects impossible dates instead of normalizing them", () => {
  assert.throws(
    () => buildShiftCalendarEvent(shift("invalid-date", { date: "2026-02-30" })),
    /Data del turno non valida/
  );
});

test("active calendar selection excludes impossible dates", async () => {
  const { selectActiveShiftsForCalendarExport } = await import("../src/ui/shift-calendar-export.js");
  const shifts = [
    shift("valid", { date: "2026-12-08" }),
    shift("invalid-month", { date: "2026-13-08" }),
    shift("invalid-day", { date: "2026-04-31" })
  ];
  assert.deepEqual(
    selectActiveShiftsForCalendarExport(shifts, { today: "2026-12-01" }).map(item => item.id),
    ["valid"]
  );
});


test("description uses RFC 5545 escaped newline separators", () => {
  const ics = buildShiftCalendarEvent(shift("description-lines"), {
    uid: "turnigpg-description-lines",
    now: new Date("2026-12-01T10:00:00Z")
  });
  const unfolded = ics.replace(/\r\n[ \t]/g, "");
  assert.ok(unfolded.includes(String.raw`DESCRIPTION:Servizio: Postazione di prova\nIndirizzo: Via Roma 10\, Bari\nData: 2026-12-03\nOrario: 10:00–18:00`));
  assert.ok(!unfolded.includes(String.raw`\\n`));
});


test("folded calendar lines never exceed the RFC 5545 75-octet limit", () => {
  const longPost = "Postazione di sicurezza àèìòù – controllo accessi ".repeat(3);
  const ics = buildShiftCalendarEvent(shift("long-unicode", { post: longPost }), {
    uid: "turnigpg-long-unicode",
    now: new Date("2026-12-01T10:00:00Z")
  });
  const physicalLines = ics.split("\r\n").filter(Boolean);
  assert.ok(physicalLines.every(line => new TextEncoder().encode(line).length <= 75));
  assert.ok(ics.replace(/\r\n[ \t]/g, "").includes("SUMMARY:Turno - " + longPost.trim()));
});


test("exports UTC timestamps with correct winter and summer Rome offsets", () => {
  const winter = buildShiftCalendarEvent(shift("winter-utc", {
    date: "2026-12-03", start_time: "10:00", end_time: "18:00"
  }), { uid: "winter-utc", now: new Date("2026-12-01T10:00:00Z") });
  assert.match(winter, /DTSTART:20261203T090000Z/);
  assert.match(winter, /DTEND:20261203T170000Z/);
  const summer = buildShiftCalendarEvent(shift("summer-utc", {
    date: "2026-07-03", start_time: "10:00", end_time: "18:00"
  }), { uid: "summer-utc", now: new Date("2026-07-01T10:00:00Z") });
  assert.match(summer, /DTSTART:20260703T080000Z/);
  assert.match(summer, /DTEND:20260703T160000Z/);
});

test("Google Calendar direct-add URL preserves Rome local times and overnight shifts", async () => {
  const { buildGoogleCalendarEventUrl } = await import("../src/ui/shift-calendar-export.js");
  const url = new URL(buildGoogleCalendarEventUrl(shift("google-night", {
    date: "2026-12-03", start_time: "22:00", end_time: "06:00"
  })));
  assert.equal(url.hostname, "calendar.google.com");
  assert.equal(url.searchParams.get("dates"), "20261203T220000/20261204T060000");
  assert.equal(url.searchParams.get("ctz"), "Europe/Rome");
  assert.equal(url.searchParams.get("text"), "Turno - Postazione di prova");
});
