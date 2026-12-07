"use client";

import { useEffect, useState } from "react";
import { checkIdentityTextPresence } from "@/lib/identity-text-match";

const labels = {
  net_pay: "Netto in busta",
  base_pay: "Paga base",
  seniority_steps: "Scatti di anzianità",
  overtime_pay: "Straordinari",
  night_pay: "Notturno",
  sunday_pay: "Domenicale",
  holiday_pay: "Festivo",
  rest_not_taken_pay: "Riposi non goduti (voce retributiva)",
  worked_rest_pay: "Riposi lavorati (voce retributiva)",
  leave_hours: "Ferie",
  permit_hours: "Permessi / ROL",
  taxable_social_security: "Imponibile previdenziale",
  taxable_tax: "Imponibile fiscale",
  withholdings: "Trattenute",
  vacation_accrued: "Ferie maturate",
  permits_accrued: "Permessi maturati",
  permits_used: "Permessi goduti",
  permits_residual: "Permessi residui",
  vacation_used: "Ferie godute",
  vacation_residual: "Ferie residue",
  rol_accrued: "ROL maturati",
  rol_used: "ROL goduti",
  rol_residual: "ROL residui",
  ex_holidays_accrued: "Ex festività maturate",
  ex_holidays_used: "Ex festività godute",
  ex_holidays_residual: "Ex festività residue",
  bank_hours_residual: "Banca ore residua",
  employee_social_security: "INPS a carico dipendente",
  employer_social_security: "INPS a carico azienda (informativo)",
  social_security_contributions: "Contributi previdenziali",
  irpef_gross: "IRPEF lorda",
  irpef_net: "IRPEF netta",
  irpef_withholding: "Trattenuta IRPEF",
  tax_deductions: "Detrazioni fiscali",
  integrative_treatment: "Trattamento integrativo",
  regional_additional_tax: "Addizionale regionale",
  municipal_additional_tax: "Addizionale comunale",
  provincial_additional_tax: "Addizionale provinciale",
  tfr: "TFR",
  fifth_assignment: "Cessione del quinto",
  garnishment: "Pignoramento",
  union_dues: "Quota sindacale",
  other_withholdings_total: "Totale trattenute (dato riepilogativo)",
  other_withholding_line: "Altre trattenute (da dettagliare)",
  paid_hours_total: "Ore totali retribuite",
  paid_ordinary_hours: "Ore ordinarie retribuite",
  paid_overtime_hours: "Ore straordinarie retribuite",
  paid_night_hours: "Ore notturne retribuite",
  paid_sunday_hours: "Ore domenicali retribuite",
  paid_holiday_hours: "Ore festive retribuite",
  paid_worked_rest_hours: "Ore di riposo lavorato retribuite",
  shift_entry: "Turno",
  attendance_day: "Presenza giornaliera (statino)",
  attendance_summary: "Riepilogo mensile statino presenze"
};

export default function ReviewDocument({ id }) {
  const [data, setData] = useState(null);
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [shiftTotals, setShiftTotals] = useState(null);
  const [calculatingShifts, setCalculatingShifts] = useState(false);
  const [attendanceComparison, setAttendanceComparison] = useState(null);
  const [comparingAttendance, setComparingAttendance] = useState(false);

  async function load() {
    setError("");
    const response = await fetch("/api/documents/" + encodeURIComponent(id), { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Documento non disponibile");
    setData(body);
    const initial = {};
    for (const candidate of body.candidates || []) {
      const raw = candidate.field_value;
      initial[candidate.id] = raw && typeof raw === "object" && "candidate" in raw
        ? (raw.candidate ?? "")
        : raw && typeof raw === "object" ? JSON.stringify(raw) : (raw ?? "");
    }
    setValues(initial);
  }

  useEffect(() => {
    load().catch(err => setError(err.message));
  }, [id]);

  async function review(candidate, verificationStatus) {
    const enteredValue = String(values[candidate.id] ?? "").trim();
    if (verificationStatus === "confirmed" &&
        (candidate.field_value?.ambiguous || !enteredValue)) {
      setError("Questo dato è ambiguo o vuoto: correggilo prima di confermarlo.");
      return;
    }
    if (verificationStatus === "corrected" && !enteredValue) {
      setError("Inserisci il valore corretto prima di salvare.");
      return;
    }
    setBusy(candidate.id);
    setError("");
    setNotice("");
    try {
      const body = { verificationStatus };
      if (verificationStatus === "corrected") {
        if (["shift_entry", "attendance_day", "attendance_summary"].includes(candidate.field_key)) {
          try {
            const parsed = JSON.parse(enteredValue);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error("Formato non valido");
            }
            body.fieldValue = parsed;
          } catch {
            setError("Per correggere questo dato strutturato, inserisci un oggetto JSON valido mantenendo data, orari e causali.");
            setBusy("");
            return;
          }
        } else {
          body.fieldValue = values[candidate.id];
        }
      }
      const response = await fetch(
        "/api/documents/" + encodeURIComponent(id) + "/candidates/" + encodeURIComponent(candidate.id),
        { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Salvataggio non riuscito");
      setNotice("Verifica salvata.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function compareAttendance() {
    setComparingAttendance(true);
    setError("");
    setNotice("");
    setAttendanceComparison(null);
    try {
      const response = await fetch("/api/documents/compare-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: id })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Confronto statino non riuscito");
      setAttendanceComparison(result.report);
    } catch (err) {
      setError(err.message || "Errore durante il confronto statino/cedolino");
    } finally {
      setComparingAttendance(false);
    }
  }

  async function calculateShifts() {
    setCalculatingShifts(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/documents/" + encodeURIComponent(id) + "/calculate-shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Calcolo turni non riuscito");
      setShiftTotals(result.totals);
      setNotice("Riepilogo ore calcolato sulle righe turno confermate.");
    } catch (err) {
      setError(err.message);
    } finally {
      setCalculatingShifts(false);
    }
  }

  if (error && !data) return <p role="alert">{error}</p>;
  if (!data) return <p>Caricamento documento…</p>;

  return (
    <main style={{ maxWidth: 980, margin: "36px auto", padding: 24 }}>
      <p><a href="/">← Torna al caricamento</a></p>
      <h1>Verifica documento</h1>
      <p><strong>{data.document.original_filename}</strong></p>
      <p><a href={"/api/documents/" + encodeURIComponent(id) + "/pdf"} download style={{ color: "#174f86", fontWeight: 700 }}>Scarica copia del PDF originale</a></p>
      <p>{data.document.employee_name || "Dipendente non indicato"} · {data.document.company_name || "Azienda non indicata"} · {data.document.period_month || "—"}/{data.document.period_year || "—"}</p>
      <section style={{ background: "#f6f8fa", borderRadius: 10, padding: 14, margin: "14px 0" }}>
        <strong>Controllo preliminare dell'identità nel testo PDF</strong>
        <p style={{ margin: "8px 0 0" }}>
          Dipendente: {checkIdentityTextPresence(data.document.employee_name, data.pages) === "found" ? "nome rilevato nel testo" : checkIdentityTextPresence(data.document.employee_name, data.pages) === "not-found" ? "nome non rilevato — controlla manualmente" : "controllo non disponibile"}.
        </p>
        <p style={{ margin: "4px 0 0" }}>
          Azienda: {checkIdentityTextPresence(data.document.company_name, data.pages) === "found" ? "nome rilevato nel testo" : checkIdentityTextPresence(data.document.company_name, data.pages) === "not-found" ? "nome non rilevato — controlla manualmente" : "controllo non disponibile"}.
        </p>
        <small style={{ color: "#596579" }}>È solo una ricerca testuale, non un'identificazione certa. L'OCR può omettere o alterare nomi; non viene dichiarato un mismatch automatico.</small>
      </section>
      <p style={{ color: "#596579" }}>Ogni valore va confrontato con la prova riportata. Conferma solo ciò che corrisponde al PDF originale.</p>
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      {notice && <p role="status" style={{ color: "#18794e" }}>{notice}</p>}
      {data.document.document_type === "payslip" && data.candidates?.some(candidate => candidate.field_key === "attendance_summary") && <section style={{ border: "1px solid #dfe3e8", borderRadius: 12, padding: 16, margin: "16px 0" }}>
        <h2 style={{ marginTop: 0 }}>Verifica statino presenze e cedolino</h2>
        <p>Confronta le ore ordinarie e straordinarie riepilogate nello statino con le quantità stampate nel cedolino. Conferma prima i due dati del cedolino e il riepilogo dello statino.</p>
        <button disabled={comparingAttendance} onClick={compareAttendance} style={buttonStyle}>{comparingAttendance ? "Confronto…" : "Confronta ore statino / cedolino"}</button>
        {attendanceComparison && <div style={{ marginTop: 12 }}>
          <strong>{({ matched: "Quantità coincidenti", differences_found: "Differenze rilevate", partially_reconciled: "Confronto parziale", attendance_not_confirmed: "Riepilogo statino da confermare", attendance_incomplete: "Riepilogo statino incompleto" })[attendanceComparison.status] || attendanceComparison.status}</strong>
          {(attendanceComparison.comparisons || []).map(item => <p key={item.fieldKey} style={{ margin: "8px 0" }}>
            <strong>{item.label}:</strong> {({ matched: "coincide", mismatch: "differenza", not_found: "dato cedolino non confermato", invalid_value: "formato non valido", ambiguous: "più valori confermati" })[item.status] || item.status}
            {item.attendanceMinutes != null && item.payrollMinutes != null ? " · statino " + formatMinutes(item.attendanceMinutes) + " · cedolino " + formatMinutes(item.payrollMinutes) + " · scarto " + (item.differenceMinutes > 0 ? "+" : item.differenceMinutes < 0 ? "−" : "") + formatMinutes(Math.abs(item.differenceMinutes)) : ""}
          </p>)}
          <small>{attendanceComparison.warning}</small>
        </div>}
      </section>}
      {data.document.document_type === "shift_roster" && <section style={{ border: "1px solid #dfe3e8", borderRadius: 12, padding: 16, margin: "16px 0" }}>
        <h2 style={{ marginTop: 0 }}>Riepilogo turni confermati</h2>
        <button disabled={calculatingShifts} onClick={calculateShifts} style={buttonStyle}>{calculatingShifts ? "Calcolo…" : "Calcola ore dei turni confermati"}</button>
        {shiftTotals && <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 0 }}>
          <div><dt>Ore totali</dt><dd><strong>{shiftTotals.totalHours}</strong></dd></div>
          <div><dt>Ore notturne</dt><dd><strong>{shiftTotals.nightHours}</strong></dd></div>
          <div><dt>Ore domenicali</dt><dd><strong>{shiftTotals.sundayHours}</strong></dd></div>
          <div><dt>Ore festive</dt><dd><strong>{shiftTotals.holidayHours}</strong></dd></div>
          <div><dt>Giornate di riposo indicate</dt><dd><strong>{shiftTotals.restDayCount}</strong></dd></div>
          <div><dt>Ore lavorate nei riposi</dt><dd><strong>{shiftTotals.workedRestDayHours}</strong></dd></div>
        </dl>}
        <small>Il calcolo usa soltanto righe confermate/corrette. Le giornate di riposo non vengono dedotte automaticamente dalla domenica.</small>
      </section>}
      {!data.candidates?.length && <p>Nessun dato candidato individuato. Il documento e le pagine estratte restano consultabili qui sotto.</p>}
      {data.payrollSummary?.withholdingReconciliation && (() => {
        const summary = data.payrollSummary.withholdingReconciliation;
        const statusText = {
          reconciled: "Riconciliazione disponibile sulle sole voci confermate",
          over_itemized: "Attenzione: le voci confermate superano il totale trattenute",
          unavailable: "Totale trattenute non ancora confermato",
          ambiguous_total: "Totale trattenute assente, multiplo o ambiguo",
          invalid_amount: "Importo non valido: controllare i valori confermati"
        }[summary.status] || "Riconciliazione da verificare";
        return <section style={{ border: "1px solid #dfe3e8", borderRadius: 12, padding: 16, margin: "16px 0" }}>
          <h2 style={{ marginTop: 0 }}>Riepilogo trattenute</h2>
          <p>{statusText}</p>
          {summary.total !== null && <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
            <div><dt>Totale da cedolino</dt><dd><strong>{summary.total} €</strong></dd></div>
            <div><dt>Voci già dettagliate</dt><dd><strong>{summary.itemizedTotal} €</strong></dd></div>
            <div><dt>Altre trattenute residue</dt><dd><strong>{summary.residual} €</strong></dd></div>
            {summary.excess !== "0,00" && <div><dt>Importo eccedente</dt><dd><strong>{summary.excess} €</strong></dd></div>}
          </dl>}
          <small>Il residuo considera solo righe confermate o corrette e non include voci in attesa di verifica. Non è un calcolo fiscale o retributivo.</small>
        </section>;
      })()}
      <section style={{ display: "grid", gap: 14 }}>
        {(data.candidates || []).map(candidate => {
          const field = candidate.field_value;
          const ambiguous = Boolean(field?.ambiguous);
          return <article key={candidate.id} style={{ border: "1px solid #dfe3e8", borderRadius: 12, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <strong>{labels[candidate.field_key] || candidate.field_key}</strong>
              <span>Pagina {candidate.page_number || "—"} · Stato: {candidate.verification_status}</span>
            </div>
            <label style={{ display: "grid", gap: 6, marginTop: 12 }}>
              Valore estratto / corretto
              <input value={values[candidate.id] ?? ""} onChange={event => setValues(old => ({ ...old, [candidate.id]: event.target.value }))} style={inputStyle} />
            </label>
            {candidate.field_key === "attendance_day" && <p>Data: {field.date || "da verificare"} · Ordinarie: {formatMinutes(field.ordinaryMinutes)} · Straordinario: {formatMinutes(field.overtimeMinutes)} · Causali: {(field.justifications || []).map(item => item.code + " " + formatMinutes(item.minutes)).join(", ") || "nessuna rilevata"} · {field.restDay ? "Riposo esplicitamente indicato" : "nessun riposo esplicito"}</p>}
            {candidate.field_key === "attendance_summary" && <p>Totale ordinarie: {formatMinutes(field.ordinaryMinutes)} · {(field.codeTotals || []).map(item => item.code + " " + item.description + " " + formatMinutes(item.minutes)).join(" · ")}</p>}
            {field?.unit && <p>Unità rilevata: {field.unit === "hours" ? "ore" : field.unit === "days" ? "giorni" : "da verificare"}</p>}
            {field?.extractionSource && <small>Fonte lettura: {field.extractionSource}{candidate.confidence != null ? " · confidenza OCR: " + candidate.confidence : ""}</small>}
            {ambiguous && <p style={{ color: "#9a6700" }}>Estrazione ambigua: confronta le alternative con il documento.</p>}
            {field?.alternatives?.length > 0 && <p>Alternative rilevate: {field.alternatives.join(" · ")}</p>}
            <blockquote style={{ margin: "12px 0", padding: "10px 12px", background: "#f6f8fa", borderLeft: "3px solid #9aa4b2" }}>
              {candidate.source_excerpt || "Nessun estratto testuale disponibile"}
            </blockquote>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button disabled={busy === candidate.id || ambiguous || !String(values[candidate.id] ?? "").trim()} onClick={() => review(candidate, "confirmed")} style={buttonStyle}>Conferma</button>
              <button disabled={busy === candidate.id} onClick={() => review(candidate, "corrected")} style={secondaryStyle}>Correggi e salva</button>
              <button disabled={busy === candidate.id} onClick={() => review(candidate, "rejected")} style={secondaryStyle}>Scarta</button>
            </div>
          </article>;
        })}
      </section>
      <h2>Pagine estratte</h2>
      {(data.pages || []).map(page => <details key={page.page_number} style={{ marginBottom: 10 }}>
        <summary>Pagina {page.page_number} · {page.extraction_source} · {page.extracted_text?.trim() ? "testo presente" : "testo assente"}</summary>
        <p style={{ color: "#596579", fontSize: 13, margin: "8px 0" }}>
          {page.ocr_confidence !== null && page.ocr_confidence !== undefined
            ? "Affidabilità OCR registrata: " + (Number(page.ocr_confidence) <= 1 ? Math.round(Number(page.ocr_confidence) * 100) : Math.round(Number(page.ocr_confidence))) + "%"
            : "Affidabilità OCR: non disponibile"}
        </p>
        {!page.extracted_text?.trim() && <p role="alert" style={{ color: "#b42318" }}>Questa pagina non ha prodotto testo: verifica direttamente il PDF originale.</p>}
        <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: "#f6f8fa", padding: 12 }}>{page.extracted_text}</pre>
      </details>)}
      <p style={{ color: "#596579", fontSize: 13 }}>La verifica manuale non equivale ancora a un calcolo retributivo o a un confronto automatico.</p>
    </main>
  );
}

function formatMinutes(value) {
  if (value === null || value === undefined) return "—";
  return Math.floor(value / 60) + "h " + String(value % 60).padStart(2, "0") + "m";
}

const inputStyle = { width: "100%", boxSizing: "border-box", padding: "10px 12px", border: "1px solid #cbd2dc", borderRadius: 8, font: "inherit" };
const buttonStyle = { padding: "9px 13px", border: 0, borderRadius: 8, background: "#173b66", color: "white", fontWeight: 700, cursor: "pointer" };
const secondaryStyle = { ...buttonStyle, background: "#eef2f6", color: "#243247" };
