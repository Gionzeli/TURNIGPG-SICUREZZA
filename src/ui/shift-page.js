const TYPES = Object.freeze([
  ["turno", "Turno"],
  ["turno_riposo", "Turno di riposo"],
  ["riposo", "Riposo"],
  ["riposo_compensativo", "Riposo compensativo"],
  ["ferie", "Ferie"],
  ["permesso", "Permesso"],
  ["malattia", "Malattia"]
]);

function node(tag, text = "") {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  return item;
}

function field(labelText, control) {
  const label = node("label");
  label.className = "dsm-shift-field";
  label.append(node("span", labelText), control);
  return label;
}

function localDateValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(0);
  date.setHours(12, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "medium" }).format(date);
}

/**
 * Riepiloga i riposi lavorati per data, usando le causali e i ruoli
 * già definiti dal classificatore GPG. Non deduce riposi dalle sole ore.
 * Un giorno con causali settimanali e compensative in conflitto resta da verificare.
 */
export function summarizeWorkedRestDays(records = []) {
  const byDate = new Map();
  for (const record of records) {
    const data = record?.data ?? record;
    if (!data || typeof data.date !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(data.date)) continue;
    const type = String(data.type || "").trim().toLowerCase();
    const role = String(data.rest_role || "").trim().toLowerCase();
    const explicitWorkedType = type === "turno_riposo" || type === "riposo_lavorato" ||
      type === "riposo_compensativo_lavorato";
    if (role === "smonto" || type === "smonto") continue;
    const worked = explicitWorkedType || data.rest_worked === true || data.is_rest_not_enjoyed === true;
    if (!worked) continue;
    const kinds = byDate.get(data.date) || new Set();
    let kind = null;
    if (type === "riposo_compensativo_lavorato" || role === "compensatory_rest") kind = "compensatory";
    else if (type === "turno_riposo" || type === "riposo_lavorato" || role === "weekly_rest") kind = "weekly";
    else if (data.is_rest_not_enjoyed === true && data.rest_not_enjoyed_type === "compensativo") kind = "compensatory";
    else if (data.is_rest_not_enjoyed === true && data.rest_not_enjoyed_type === "settimanale") kind = "weekly";
    if (kind) kinds.add(kind);
    else kinds.add("unclassified");
    byDate.set(data.date, kinds);
  }
  const result = { weekly: 0, compensatory: 0, unclassified: 0, conflicts: 0 };
  for (const kinds of byDate.values()) {
    const weekly = kinds.has("weekly");
    const compensatory = kinds.has("compensatory");
    if (weekly && compensatory) result.conflicts++;
    else if (weekly) result.weekly++;
    else if (compensatory) result.compensatory++;
    else if (kinds.has("unclassified")) result.unclassified++;
  }
  return result;
}

function shiftLabel(type) {
  return TYPES.find(([value]) => value === type)?.[1] ?? "Tipo non riconosciuto";
}

/**
 * Prima vista turni DSM. Opera esclusivamente tramite ShiftService dell'account
 * locale già attivato dal composition root; non accede direttamente al DB.
 */
export async function mountShiftPage(container, { shiftService, lifecycleCoordinator = null, onRecordsChange = null } = {}) {
  if (!container || typeof container.replaceChildren !== "function") {
    throw new TypeError("Contenitore turni non valido.");
  }
  if (!shiftService || typeof shiftService.getAll !== "function" ||
      typeof shiftService.create !== "function" || typeof shiftService.delete !== "function") {
    throw new TypeError("ShiftService non disponibile.");
  }
  if (lifecycleCoordinator && (
    typeof lifecycleCoordinator.capture !== "function" ||
    typeof lifecycleCoordinator.isCurrent !== "function" ||
    typeof lifecycleCoordinator.subscribe !== "function"
  )) throw new TypeError("Coordinatore lifecycle non valido.");

  const capture = lifecycleCoordinator ? lifecycleCoordinator.capture() : null;
  const heading = node("h1", "Turni");
  const intro = node("p", "Gestione locale dei turni tramite DSM Core. I dati restano nel database locale di questa sessione.");
  intro.className = "dsm-shift-intro";
  const form = node("form");
  form.className = "dsm-shift-form";
  const date = node("input");
  date.type = "date";
  date.required = true;
  date.value = localDateValue();
  const type = node("select");
  type.required = true;
  for (const [value, label] of TYPES) {
    const option = node("option", label);
    option.value = value;
    type.append(option);
  }
  const post = node("input");
  post.type = "text";
  post.maxLength = 80;
  post.placeholder = "Sede o nota (facoltativa)";
  const start = node("input");
  start.type = "time";
  const end = node("input");
  end.type = "time";
  const hours = node("input");
  hours.type = "number";
  hours.min = "0";
  hours.max = "48";
  hours.step = "0.25";
  hours.value = "0";
  const night = node("input");
  night.type = "checkbox";
  const nightLabel = field("Turno notturno", night);
  nightLabel.classList.add("dsm-shift-checkbox");
  const sunday = node("input");
  sunday.type = "checkbox";
  const sundayLabel = field("Domenica / festivo", sunday);
  sundayLabel.classList.add("dsm-shift-checkbox");
  const piantonato = node("input");
  piantonato.type = "checkbox";
  const piantonatoLabel = field("Servizio piantonato", piantonato);
  piantonatoLabel.classList.add("dsm-shift-checkbox");
  const restNotEnjoyed = node("input");
  restNotEnjoyed.type = "checkbox";
  const restLabel = field("Riposo non goduto", restNotEnjoyed);
  restLabel.classList.add("dsm-shift-checkbox");
  const restKind = node("select");
  for (const [value, label] of [["", "Seleziona il tipo di riposo"], ["settimanale", "Riposo settimanale"], ["compensativo", "Riposo compensativo"]]) {
    const option = node("option", label);
    option.value = value;
    restKind.append(option);
  }
  const restKindField = field("Tipo di riposo non goduto", restKind);
  restKindField.hidden = true;
  restNotEnjoyed.addEventListener("change", () => {
    restKindField.hidden = !restNotEnjoyed.checked;
    restKind.required = restNotEnjoyed.checked;
    if (!restNotEnjoyed.checked) restKind.value = "";
  });
  const mealVoucher = node("input");
  mealVoucher.type = "checkbox";
  mealVoucher.checked = true;
  const mealLabel = field("Buono pasto", mealVoucher);
  mealLabel.classList.add("dsm-shift-checkbox");
  const submit = node("button", "Aggiungi turno");
  submit.type = "submit";
  const cancelEdit = node("button", "Annulla modifica");
  cancelEdit.type = "button";
  cancelEdit.hidden = true;
  const monthNav = node("div");
  monthNav.className = "dsm-shift-month-nav";
  const previousMonth = node("button", "‹ Mese precedente");
  previousMonth.type = "button";
  const monthLabel = node("strong");
  const nextMonth = node("button", "Mese successivo ›");
  nextMonth.type = "button";
  const typeFilter = node("select");
  typeFilter.setAttribute("aria-label", "Filtra turni per tipologia");
  const allTypes = node("option", "Tutte le tipologie");
  allTypes.value = "";
  typeFilter.append(allTypes);
  for (const [value, label] of TYPES) {
    const option = node("option", label);
    option.value = value;
    typeFilter.append(option);
  }
  const exportMonth = node("button", "Esporta mese CSV");
  exportMonth.type = "button";
  exportMonth.disabled = true;
  monthNav.append(previousMonth, monthLabel, nextMonth, typeFilter, exportMonth);
  let currentMonth = localDateValue().slice(0, 7);
  const status = node("p", "Caricamento turni…");
  status.className = "dsm-shift-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const list = node("ol");
  list.className = "dsm-shift-list";
  form.append(
    field("Data", date),
    field("Tipo", type),
    field("Sede / nota", post),
    field("Inizio", start),
    field("Fine", end),
    field("Ore", hours),
    nightLabel,
    sundayLabel,
    piantonatoLabel,
    restLabel,
    restKindField,
    mealLabel,
    submit,
    cancelEdit
  );
  container.replaceChildren(heading, intro, monthNav, form, status, list);

  let destroyed = false;
  let busy = false;
  let editingRecord = null;
  const listeners = [];
  let unsubscribeLifecycle = null;
  const on = (target, eventName, handler) => {
    target.addEventListener(eventName, handler);
    listeners.push(() => target.removeEventListener(eventName, handler));
  };
  const isCurrent = () => !destroyed && (!lifecycleCoordinator || lifecycleCoordinator.isCurrent(capture));

  function renderMonthLabel() {
    const [year, month] = currentMonth.split("-").map(Number);
    const date = new Date(0);
    date.setHours(12, 0, 0, 0);
    date.setFullYear(year, month - 1, 1);
    monthLabel.textContent = new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" }).format(date);
  }

  function moveMonth(delta) {
    if (!isCurrent() || busy) return;
    const [year, month] = currentMonth.split("-").map(Number);
    const date = new Date(0);
    date.setHours(12, 0, 0, 0);
    date.setFullYear(year, month - 1 + delta, 1);
    currentMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    renderMonthLabel();
    refresh();
  }

  async function refresh() {
    if (!isCurrent()) return;
    const records = await shiftService.getAll();
    if (!isCurrent()) return;
    if (typeof onRecordsChange === "function") await onRecordsChange(records);
    if (!isCurrent()) return;
    records.sort((a, b) => b.data.date.localeCompare(a.data.date) || b.createdAt.localeCompare(a.createdAt));
    const monthRecords = records.filter(record => record.data.date.startsWith(currentMonth));
    const restCounts = summarizeWorkedRestDays(monthRecords);
    const restSummary = `Riposi lavorati: settimanali ${restCounts.weekly} · compensativi ${restCounts.compensatory}${restCounts.unclassified ? ` · da classificare ${restCounts.unclassified}` : ""}${restCounts.conflicts ? ` · conflitti ${restCounts.conflicts}` : ""}`;
    const visibleRecords = monthRecords.filter(record => !typeFilter.value || record.data.type === typeFilter.value);
    exportMonth.disabled = visibleRecords.length === 0;
    list.replaceChildren();
    renderMonthLabel();
    if (visibleRecords.length === 0) {
      list.append(node("li", monthRecords.length ? "Nessun turno corrisponde al filtro selezionato." : "Nessun turno registrato in questo mese."));
      status.textContent = `Nessun turno presente · ${restSummary} · ${records.length} in archivio.`;
      return;
    }
    for (const record of visibleRecords) {
      const item = node("li");
      item.className = "dsm-shift-item";
      const title = node("strong", `${formatDate(record.data.date)} · ${shiftLabel(record.data.type)}`);
      const details = node("span", [
        record.data.post,
        record.data.start_time && record.data.end_time ? `${record.data.start_time}–${record.data.end_time}` : "",
        `${record.data.hours} ore`,
        record.data.is_night ? "Notturno" : "",
        record.data.is_sunday ? "Domenica/festivo" : "",
        record.data.is_piantonato ? "Piantonato" : "",
        record.data.is_rest_not_enjoyed ? `Riposo non goduto (${record.data.rest_not_enjoyed_type || "da classificare"})` : "",
        record.data.has_meal_voucher ? "Buono pasto" : ""
      ].filter(Boolean).join(" · "));
      const edit = node("button", "Modifica");
      edit.type = "button";
      edit.addEventListener("click", () => {
        if (!isCurrent() || busy) return;
        editingRecord = record;
        currentMonth = record.data.date.slice(0, 7);
        renderMonthLabel();
        date.value = record.data.date;
        type.value = record.data.type;
        post.value = record.data.post;
        start.value = record.data.start_time;
        end.value = record.data.end_time;
        hours.value = String(record.data.hours);
        night.checked = record.data.is_night;
        sunday.checked = record.data.is_sunday;
        piantonato.checked = record.data.is_piantonato;
        restNotEnjoyed.checked = record.data.is_rest_not_enjoyed;
        restKind.value = record.data.rest_not_enjoyed_type || "";
        restKindField.hidden = !restNotEnjoyed.checked;
        restKind.required = restNotEnjoyed.checked;
        mealVoucher.checked = record.data.has_meal_voucher;
        submit.textContent = "Salva modifiche";
        cancelEdit.hidden = false;
        status.textContent = "Modifica del turno selezionato.";
        form.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      });
      const remove = node("button", "Elimina");
      remove.type = "button";
      remove.addEventListener("click", async () => {
        if (!isCurrent() || busy) return;
        if (!window.confirm("Vuoi eliminare questo turno? L’operazione non può essere annullata.")) return;
        busy = true;
        remove.disabled = true;
        try {
          await shiftService.delete(record.id, { expectedRevision: record.revision });
          if (isCurrent()) {
            status.textContent = "Turno eliminato.";
            await refresh();
          }
        } catch (error) {
          if (isCurrent()) status.textContent = error?.message || "Impossibile eliminare il turno.";
        } finally {
          busy = false;
          if (isCurrent()) remove.disabled = false;
        }
      });
      item.append(title, details, edit, remove);
      list.append(item);
    }
    const monthHours = monthRecords.reduce((sum, record) => sum + record.data.hours, 0);
    status.textContent = `${visibleRecords.length} visualizzati · ${monthRecords.length} turni nel mese · ${restSummary} · ${monthHours.toLocaleString("it-IT", { maximumFractionDigits: 2 })} ore complessive · ${records.length} nell'archivio.`;
  }

  on(previousMonth, "click", () => moveMonth(-1));
  on(nextMonth, "click", () => moveMonth(1));
  on(typeFilter, "change", () => refresh());
  on(exportMonth, "click", async () => {
    if (!isCurrent() || busy) return;
    busy = true;
    exportMonth.disabled = true;
    try {
      const records = await shiftService.getAll();
      if (!isCurrent()) return;
      const selected = records
        .filter(record => record.data.date.startsWith(currentMonth) &&
          (!typeFilter.value || record.data.type === typeFilter.value))
        .sort((a, b) => a.data.date.localeCompare(b.data.date));
      if (!selected.length) {
        status.textContent = "Nessun turno da esportare per il filtro corrente.";
        return;
      }
      const columns = ["Data", "Tipologia", "Sede o nota", "Inizio", "Fine", "Ore",
        "Notturno", "Domenica/festivo", "Piantonato", "Riposo non goduto", "Tipo riposo non goduto", "Buono pasto"];
      const cell = value => {
        let text = String(value ?? "");
        if (/^[=+\-@\t\r\n]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
      };
      const rows = selected.map(record => {
        const data = record.data;
        return [data.date, shiftLabel(data.type), data.post, data.start_time, data.end_time,
          data.hours, data.is_night, data.is_sunday, data.is_piantonato,
          data.is_rest_not_enjoyed, data.rest_not_enjoyed_type, data.has_meal_voucher];
      });
      const csv = ["\uFEFF" + [columns, ...rows].map(row => row.map(cell).join(",")).join("\r\n")].join("");
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = node("a");
      link.href = url;
      link.download = `turni-core-${currentMonth}.csv`;
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      status.textContent = `Esportati ${selected.length} turni Core del mese ${currentMonth}.`;
    } catch (error) {
      if (isCurrent()) status.textContent = error?.message || "Esportazione non riuscita.";
    } finally {
      busy = false;
      if (isCurrent()) await refresh();
    }
  });

  on(cancelEdit, "click", () => {
    if (!isCurrent() || busy) return;
    editingRecord = null;
    form.reset();
    date.value = localDateValue();
    hours.value = "0";
    restKind.value = "";
    restKindField.hidden = true;
    restKind.required = false;
    mealVoucher.checked = true;
    submit.textContent = "Aggiungi turno";
    cancelEdit.hidden = true;
    status.textContent = "Modifica annullata.";
  });

  on(form, "submit", async event => {
    event.preventDefault();
    if (!isCurrent() || busy) return;
    busy = true;
    submit.disabled = true;
    status.textContent = "Salvataggio turno…";
    try {
      const changes = {
        date: date.value,
        type: type.value,
        post: post.value,
        start_time: start.value,
        end_time: end.value,
        hours: Number(hours.value),
        is_night: night.checked,
        is_sunday: sunday.checked,
        is_piantonato: piantonato.checked,
        is_rest_not_enjoyed: restNotEnjoyed.checked,
        rest_not_enjoyed_type: restNotEnjoyed.checked ? restKind.value : "",
        has_meal_voucher: mealVoucher.checked
      };
      if (editingRecord) {
        await shiftService.update(editingRecord.id, changes, { expectedRevision: editingRecord.revision });
      } else {
        await shiftService.create(changes);
      }
      if (!isCurrent()) return;
      currentMonth = date.value.slice(0, 7);
      renderMonthLabel();
      const wasEditing = Boolean(editingRecord);
      editingRecord = null;
      form.reset();
      date.value = localDateValue();
      hours.value = "0";
      restKind.value = "";
      restKindField.hidden = true;
      restKind.required = false;
      mealVoucher.checked = true;
      submit.textContent = "Aggiungi turno";
      cancelEdit.hidden = true;
      status.textContent = wasEditing ? "Modifiche del turno salvate." : "Turno salvato.";
      await refresh();
    } catch (error) {
      if (isCurrent()) status.textContent = error?.message || "Impossibile salvare il turno.";
    } finally {
      busy = false;
      if (isCurrent()) submit.disabled = false;
    }
  });

  if (lifecycleCoordinator) {
    unsubscribeLifecycle = lifecycleCoordinator.subscribe(event => {
      if (event.type === "transition-start") destroy();
    });
  }

  try {
    await refresh();
  } catch (error) {
    status.textContent = error?.message || "Impossibile caricare i turni.";
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    for (const remove of listeners.splice(0)) remove();
    unsubscribeLifecycle?.();
    unsubscribeLifecycle = null;
    container.replaceChildren();
  }

  return Object.freeze({ destroy });
}
