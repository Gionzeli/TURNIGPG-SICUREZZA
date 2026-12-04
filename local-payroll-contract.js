// Contratto canonico del dominio busta paga: niente logica turni/OCR qui.
export function normalizePayrollResult(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out = { ...value };
  for (const [key, item] of Object.entries(out)) {
    if (["details", "leave", "profile"].includes(key)) continue;
    if (typeof item === "number" && !Number.isFinite(item)) { delete out[key]; continue; }
    if (typeof item === "string" && item.trim() !== "" && /^[-+]?\d+(?:[.,]\d+)?$/.test(item.trim())) {
      const n = Number(item.trim().replace(",", "."));
      if (Number.isFinite(n)) out[key] = n;
    }
  }
  if (out.details && typeof out.details !== "object") out.details = {};
  if (out.leave && typeof out.leave !== "object") delete out.leave;
  return out;
}
