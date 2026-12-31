import { getHv17SalaryComponents } from "../core/payroll/hv17-salary-tables.mjs";

// Expose the shared, source-verified reference to the legacy inline forecast.
window.getHv17SalaryComponents = getHv17SalaryComponents;
