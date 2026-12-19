import test from "node:test";
import assert from "node:assert/strict";
import { buildLabourConsultantReport } from "../src/core/payroll/labour-consultant-engine.mjs";
import { makeSalaryComponent } from "../src/core/payroll/salary-reference.mjs";

test("integra il riposo compensativo del PDF quando lo statino contiene solo il segnaposto generico", () => {
  const salary = makeSalaryComponent({
    id: "HV17-GPG-L4-BASE-TEST",
    ccnl: "HV17",
    section: "gpg",
    level: "4",
    code: "base_pay",
    amount: "1468,88",
    status: "source_verified",
    sourceType: "collective_agreement",
    effectiveFrom: "2026-01-01",
    evidence: "Fixture sintetica"
  }).component;

  const days = Array.from({ length: 31 }, (_, index) => {
    const day = String(index + 1).padStart(2, "0");
    const date = "2026-12-" + day;
    const isCompensatoryRest = day === "08";
    return {
      date,
      ordinary_hours: isCompensatoryRest ? null : 6,
      overtime_hours: null,
      ferie_hours: null,
      paid_leave_hours: null,
      unpaidDays: 0,
      unpaidHours: 0,
      codes: [],
      status: "nessuna presenza o causale registrata"
    };
  });

  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-12-01",
    scheduleSystem: "6+1+1",
    salaryComponents: [salary],
    shifts: [{
      date: "2026-12-08",
      type: "riposo",
      rest_role: "compensatory_rest",
      cycle_basis: "explicit_pdf",
      hours: 0
    }],
    parsedPayroll: {
      attendance: {
        period: "dicembre 2026",
        contractedMonthlyHours: 174,
        days
      },
      payroll_items: []
    }
  });

  assert.equal(report.provisional.fixedEntitlement.status, "calculated");
  assert.equal(report.provisional.fixedAccrualToDate.status, "calculated");
  assert.equal(report.provisional.fixedAccrualToDate.asOfDate, "2026-12-31");
  assert.equal(report.provisional.fixedAccrualToDate.payableDayUnits, 31);
});
