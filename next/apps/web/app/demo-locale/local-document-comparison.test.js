import test from "node:test";
import assert from "node:assert/strict";
import { compareConfirmedShiftHours } from "./local-document-comparison.js";

const payroll = [
  { type: "payroll", employeeKey: "TEST USER", periodKey: "2026-11", fieldKey: "paid_ordinary_hours", value: "94,25000", confirmed: true },
  { type: "payroll", employeeKey: "TEST USER", periodKey: "2026-11", fieldKey: "paid_overtime_hours", value: "40,50000", confirmed: true }
];

test("compares confirmed split and overnight shifts with explicit payroll hours", () => {
  const shifts = [
    { type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-17", confirmed: true, shifts: [{ start: "06:00", end: "10:00" }, { start: "18:00", end: "22:00" }] },
    { type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-18", confirmed: true, shifts: [{ start: "22:00", end: "06:00" }] }
  ];
  const result = compareConfirmedShiftHours(shifts, payroll);
  assert.equal(result.status, "difference");
  assert.equal(result.scheduledHours, 16);
  assert.equal(result.paidHours, 134.75);
  assert.equal(result.differenceHours, -118.75);
});

test("does not compare when ordinary or overtime hours are missing", () => {
  const shifts = [{ type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-17", confirmed: true, shifts: [{ start: "08:00", end: "16:00" }] }];
  const result = compareConfirmedShiftHours(shifts, payroll.slice(0, 1));
  assert.equal(result.status, "incomplete");
});

test("does not compare unconfirmed records", () => {
  const shifts = [{ type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-17", confirmed: false, shifts: [{ start: "08:00", end: "16:00" }] }];
  assert.equal(compareConfirmedShiftHours(shifts, payroll).status, "incomplete");
});

test("handles decimal comma payroll hours and exact tolerance", () => {
  const shifts = [{ type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-17", confirmed: true, shifts: [{ start: "08:00", end: "16:00" }] }];
  const paid = [
    { type: "payroll", employeeKey: "TEST USER", periodKey: "2026-11", fieldKey: "paid_ordinary_hours", value: "8,00000", confirmed: true },
    { type: "payroll", employeeKey: "TEST USER", periodKey: "2026-11", fieldKey: "paid_overtime_hours", value: "0,00000", confirmed: true }
  ];
  assert.equal(compareConfirmedShiftHours(shifts, paid).status, "aligned");
});

test("refuses partial confirmation of shift rows and payroll hours", () => {
  const shifts = [
    { type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-17", confirmed: true, shifts: [{ start: "08:00", end: "12:00" }] },
    { type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-18", confirmed: false, shifts: [{ start: "08:00", end: "12:00" }] }
  ];
  assert.equal(compareConfirmedShiftHours(shifts, payroll).status, "incomplete");
  const completeShifts = shifts.map(row => ({ ...row, confirmed: true }));
  const unconfirmedPayroll = payroll.map(row => ({ ...row, confirmed: false }));
  assert.equal(compareConfirmedShiftHours(completeShifts, unconfirmedPayroll).status, "incomplete");
});

test("blocks comparison when employee identities differ", () => {
  const shifts = [{ type: "shift", employeeKey: "PERSON A", periodKey: "2026-11", date: "2026-11-17", confirmed: true, shifts: [{ start: "08:00", end: "16:00" }] }];
  const payslip = payroll.map(row => ({ ...row, employeeKey: "PERSON B" }));
  assert.equal(compareConfirmedShiftHours(shifts, payslip).status, "mismatch");
});

test("blocks comparison when payroll month differs from shift month", () => {
  const shifts = [{ type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-17", confirmed: true, shifts: [{ start: "08:00", end: "16:00" }] }];
  const payslip = payroll.map(row => ({ ...row, periodKey: "2026-09" }));
  assert.equal(compareConfirmedShiftHours(shifts, payslip).status, "mismatch");
});

test("requires verifiable employee and month metadata", () => {
  const shifts = [{ type: "shift", date: "2026-11-17", confirmed: true, shifts: [{ start: "08:00", end: "16:00" }] }];
  assert.equal(compareConfirmedShiftHours(shifts, payroll).status, "incomplete");
});

test("clips an overnight shift at the end of the payroll month", () => {
  const shifts = [{
    type: "shift", employeeKey: "TEST USER", periodKey: "2026-11",
    date: "2026-11-30", confirmed: true, shifts: [{ start: "22:00", end: "06:00" }]
  }];
  const paid = [
    { type: "payroll", employeeKey: "TEST USER", periodKey: "2026-11", fieldKey: "paid_ordinary_hours", value: "2,00", confirmed: true },
    { type: "payroll", employeeKey: "TEST USER", periodKey: "2026-11", fieldKey: "paid_overtime_hours", value: "0,00", confirmed: true }
  ];
  const result = compareConfirmedShiftHours(shifts, paid);
  assert.equal(result.status, "aligned");
  assert.equal(result.scheduledHours, 2);
});

test("blocks overlapping split shifts instead of double-counting hours", () => {
  const shifts = [{
    type: "shift", employeeKey: "TEST USER", periodKey: "2026-11",
    date: "2026-11-17", confirmed: true,
    shifts: [{ start: "08:00", end: "13:00" }, { start: "12:00", end: "16:00" }]
  }];
  assert.equal(compareConfirmedShiftHours(shifts, payroll).status, "incomplete");
});

test("compares only the payroll month when weekly rosters from adjacent months are archived", () => {
  const shifts = [
    { type: "shift", employeeKey: "TEST USER", periodKey: "2026-10", date: "2026-10-31", confirmed: true, shifts: [{ start: "08:00", end: "16:00" }] },
    { type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-01", confirmed: true, shifts: [{ start: "08:00", end: "16:00" }] }
  ];
  const paid = [
    { type: "payroll", employeeKey: "TEST USER", periodKey: "2026-11", fieldKey: "paid_ordinary_hours", value: "8,00", confirmed: true },
    { type: "payroll", employeeKey: "TEST USER", periodKey: "2026-11", fieldKey: "paid_overtime_hours", value: "0,00", confirmed: true }
  ];
  const result = compareConfirmedShiftHours(shifts, paid);
  assert.equal(result.status, "aligned");
  assert.equal(result.scheduledHours, 8);
});


test("blocks duplicate shifts imported from two different weekly PDFs", () => {
  const shifts = [
    { type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-17", confirmed: true, shifts: [{ start: "08:00", end: "16:00" }] },
    { type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-17", confirmed: true, shifts: [{ start: "08:00", end: "16:00" }] }
  ];
  const result = compareConfirmedShiftHours(shifts, payroll);
  assert.equal(result.status, "incomplete");
  assert.match(result.reason, /duplicati o sovrapposti/i);
});

test("blocks shifts overlapping across two archived PDF rows on the same date", () => {
  const shifts = [
    { type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-17", confirmed: true, shifts: [{ start: "08:00", end: "14:00" }] },
    { type: "shift", employeeKey: "TEST USER", periodKey: "2026-11", date: "2026-11-17", confirmed: true, shifts: [{ start: "13:00", end: "16:00" }] }
  ];
  const result = compareConfirmedShiftHours(shifts, payroll);
  assert.equal(result.status, "incomplete");
  assert.match(result.reason, /duplicati o sovrapposti/i);
});
