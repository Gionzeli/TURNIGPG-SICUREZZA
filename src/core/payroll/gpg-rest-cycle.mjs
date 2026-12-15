/**
 * Classificazione prudente dei giorni di riposo nel ciclo GPG 6+1+1.
 * Non inventa la sequenza: usa solo giornate esplicite nel PDF e il turno
 * del giorno precedente per distinguere riposo da smonto.
 */
const ISO = /^\d{4}-\d{2}-\d{2}$/;
function validDate(value) {
  if (!ISO.test(String(value || ""))) return false;
  const d = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
function previousDate(value) {
  const d = new Date(value + "T12:00:00.000Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
function nextDate(value) {
  const d = new Date(value + "T12:00:00.000Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
function isOvernight(shift) {
  if (!shift || !/^\d{2}:\d{2}$/.test(shift.start_time || "") ||
      !/^\d{2}:\d{2}$/.test(shift.end_time || "")) return false;
  return shift.end_time <= shift.start_time;
}

/**
 * Restituisce una copia dei record con rest_role:
 * weekly_rest, compensatory_rest oppure smonto.
 * Un riposo non esplicitamente presente non viene creato.
 */
export function classifyGpgRestDays(shifts = []) {
  if (!Array.isArray(shifts)) throw new TypeError("shifts must be an array");
  const byDate = new Map();
  for (const shift of shifts) {
    if (!shift || !validDate(shift.date)) continue;
    const list = byDate.get(shift.date) || [];
    list.push(shift);
    byDate.set(shift.date, list);
  }
  return shifts.map(shift => {
    if (!shift || !validDate(shift.date)) return { ...shift };
    const type = String(shift.type || "").toLowerCase();
    const isRest = type === "riposo" || type === "riposo_compensativo" ||
      type === "riposo_lavorato" || type === "riposo_compensativo_lavorato";
    if (!isRest) {
      const previous = byDate.get(previousDate(shift.date)) || [];
      const previousSmonto = previous.some(item => {
        if (item.rest_role === "smonto") return true;
        const previousType = String(item.type || "").toLowerCase();
        if (!["riposo", "riposo_compensativo"].includes(previousType)) return false;
        const beforePrevious = byDate.get(previousDate(item.date)) || [];
        return beforePrevious.some(prior =>
          (String(prior.type || "").toLowerCase() === "turno" ||
           String(prior.type || "").toLowerCase() === "turno_riposo") && isOvernight(prior)
        );
      });
      if (previousSmonto && (type === "turno" || type === "turno_riposo")) {
        return { ...shift, rest_role: "compensatory_rest", rest_worked: true, cycle_basis: "user_confirmed_second_plus_one_worked" };
      }
      return { ...shift };
    }
    if (type.includes("compensativo")) {
      const previous = byDate.get(previousDate(shift.date)) || [];
      const followedNight = previous.some(item =>
        (String(item.type || "").toLowerCase() === "turno" ||
         String(item.type || "").toLowerCase() === "turno_riposo") && isOvernight(item)
      );
      // La regola di ciclo confermata dall'utente prevale sull'etichetta generica
      // del PDF: dopo una notte il primo giorno è smonto.
      const next = byDate.get(nextDate(shift.date)) || [];
      const followedByWorkedDay = next.some(item =>
        ["turno", "turno_riposo"].includes(String(item.type || "").toLowerCase())
      );
      if (followedNight && followedByWorkedDay) {
        return { ...shift, rest_role: "smonto", cycle_basis: "user_confirmed_previous_day_overnight", source_label: shift.type };
      }
      return { ...shift, rest_role: "compensatory_rest", cycle_basis: "explicit_pdf" };
    }
    if (type === "riposo_lavorato") {
      return { ...shift, rest_role: "weekly_rest", cycle_basis: "explicit_pdf" };
    }
    // Una classificazione esplicita già associata al PDF è autoritativa:
    // non degradare un compensativo genericamente etichettato "riposo".
    const explicitRoles = new Set(["weekly_rest", "compensatory_rest", "smonto"]);
    if (shift.cycle_basis === "explicit_pdf" && explicitRoles.has(shift.rest_role)) {
      return { ...shift };
    }
    if (shift.rest_role === "smonto") {
      return { ...shift, rest_role: "smonto", cycle_basis: shift.cycle_basis || "explicit_pdf" };
    }
    const previous = byDate.get(previousDate(shift.date)) || [];
    const previousRest = previous.find(item => {
      const previousType = String(item.type || "").toLowerCase();
      return previousType === "riposo" || previousType === "riposo_compensativo" ||
        previousType === "riposo_lavorato" || previousType === "riposo_compensativo_lavorato";
    });
    const previousRestRole = previousRest?.rest_role ||
      (String(previousRest?.type || "").toLowerCase().includes("compensativo")
        ? "compensatory_rest"
        : (previousRest ? "weekly_rest" : null));
    const followedNight = previous.some(item =>
      (String(item.type || "").toLowerCase() === "turno" ||
       String(item.type || "").toLowerCase() === "turno_riposo") && isOvernight(item)
    );
    // Nel ciclo 6+1+1, il secondo giorno consecutivo di riposo è compensativo.
    // Il primo giorno dopo una notte resta smonto; dopo una mattina è riposo
    // settimanale. Le causali esplicite già gestite sopra hanno sempre priorità.
    const role = previousRest
      ? "compensatory_rest"
      : (followedNight ? "smonto" : "weekly_rest");
    return {
      ...shift,
      rest_role: role,
      cycle_basis: previousRest
        ? "previous_day_rest_in_6_1_1_cycle"
        : (followedNight ? "previous_day_overnight" : "explicit_pdf")
    };
  });
}
