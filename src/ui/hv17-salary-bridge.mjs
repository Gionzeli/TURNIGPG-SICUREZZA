import { getHv17SalaryComponents } from "../core/payroll/hv17-salary-tables.mjs";

// Expose the verified table to the legacy forecast and refresh its first view.
window.getHv17SalaryComponents = getHv17SalaryComponents;
if (typeof window.refreshProgressiveForecast === "function") {
  window.refreshProgressiveForecast();
}
