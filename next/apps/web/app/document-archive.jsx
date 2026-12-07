"use client";

import { useCallback, useEffect, useState } from "react";

const typeLabels = { payslip: "Cedolino", shift_roster: "Turni" };
const styles = {
  panel: { background: "white", border: "1px solid #dfe3e8", borderRadius: 14, padding: 22, marginTop: 18 },
  button: { padding: "9px 13px", border: "1px solid #cbd2dc", borderRadius: 8, background: "white", fontWeight: 600, cursor: "pointer" }
};

export default function DocumentArchive() {
  const [documents, setDocuments] = useState([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [previousId, setPreviousId] = useState("");
  const [currentId, setCurrentId] = useState("");
  const [comparison, setComparison] = useState(null);
  const [comparing, setComparing] = useState(false);
  const [shiftId, setShiftId] = useState("");
  const [payrollId, setPayrollId] = useState("");
  const [shiftComparison, setShiftComparison] = useState(null);
  const [shiftComparing, setShiftComparing] = useState(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/documents", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Archivio non disponibile");
      setDocuments(Array.isArray(data.documents) ? data.documents : []);
    } catch (err) {
      setError(err.message || "Errore durante il caricamento dell'archivio");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const payslips = documents.filter(doc => doc.document_type === "payslip");

  async function compareShiftPayroll() {
    setShiftComparing(true);
    setError("");
    setShiftComparison(null);
    try {
      const response = await fetch("/api/documents/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shiftDocumentId: shiftId, payslipDocumentId: payrollId })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Confronto turni e cedolino non riuscito");
      setShiftComparison(data.report);
    } catch (err) {
      setError(err.message || "Errore durante il confronto");
    } finally {
      setShiftComparing(false);
    }
  }

  async function compareLeaveBalances() {
    setComparing(true);
    setError("");
    setComparison(null);
    try {
      const response = await fetch("/api/documents/compare-leave-balances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ previousDocumentId: previousId, currentDocumentId: currentId })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Confronto saldi non riuscito");
      setComparison(data.report);
    } catch (err) {
      setError(err.message || "Errore durante il confronto");
    } finally {
      setComparing(false);
    }
  }

  return (
    <section style={styles.panel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div><h2 style={{ margin: 0 }}>Archivio PDF</h2><p style={{ color: "#596579", margin: "6px 0 0" }}>Documenti conservati nell'archivio privato del tuo account.</p></div>
        <button type="button" onClick={refresh} disabled={busy} style={styles.button}>{busy ? "Aggiornamento…" : "Aggiorna elenco"}</button>
      </div>
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      {!error && !busy && documents.length === 0 && <p>Nessun PDF archiviato.</p>}
      <section style={{ borderTop: "1px solid #e5e7eb", marginTop: 18, paddingTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Confronta turni e cedolino</h3>
        <p style={{ color: "#596579" }}>Seleziona i PDF dello stesso dipendente, azienda e periodo. Il confronto usa solo righe turno e quantità retributive già confermate o corrette.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
          <label style={{ display: "grid", gap: 5 }}>PDF turni
            <select value={shiftId} onChange={event => setShiftId(event.target.value)} style={{ padding: 10, border: "1px solid #cbd2dc", borderRadius: 8 }}>
              <option value="">Seleziona…</option>
              {documents.filter(doc => doc.document_type === "shift_roster").map(doc => <option key={doc.id} value={doc.id}>{doc.period_month || "—"}/{doc.period_year || "—"} · {doc.employee_name || "Dipendente"} · {doc.original_filename}</option>)}
            </select>
          </label>
          <label style={{ display: "grid", gap: 5 }}>Cedolino
            <select value={payrollId} onChange={event => setPayrollId(event.target.value)} style={{ padding: 10, border: "1px solid #cbd2dc", borderRadius: 8 }}>
              <option value="">Seleziona…</option>
              {payslips.map(doc => <option key={doc.id} value={doc.id}>{doc.period_month || "—"}/{doc.period_year || "—"} · {doc.employee_name || "Dipendente"} · {doc.original_filename}</option>)}
            </select>
          </label>
        </div>
        <button type="button" disabled={shiftComparing || !shiftId || !payrollId} onClick={compareShiftPayroll} style={{ ...styles.button, marginTop: 10, background: "#173b66", color: "white" }}>{shiftComparing ? "Confronto…" : "Confronta ore confermate"}</button>
        {shiftComparison && <div style={{ marginTop: 12 }}>
          <strong>Ore turni: {shiftComparison.rosterTotals.totalHours} · notturne: {shiftComparison.rosterTotals.nightHours} · domenicali: {shiftComparison.rosterTotals.sundayHours} · festive: {shiftComparison.rosterTotals.holidayHours} · riposi lavorati: {shiftComparison.rosterTotals.workedRestDayHours}</strong>
          {shiftComparison.payrollHoursBreakdown && <p>Quantità cedolino confermate: ordinarie {shiftComparison.payrollHoursBreakdown.ordinary.minutes === null ? "non disponibili" : shiftComparison.payrollHoursBreakdown.ordinary.minutes / 60 + " h"} · straordinarie {shiftComparison.payrollHoursBreakdown.overtime.minutes === null ? "non disponibili" : shiftComparison.payrollHoursBreakdown.overtime.minutes / 60 + " h"}</p>}
          <ul>{(shiftComparison.comparisons || []).map(item => <li key={item.fieldKey}><strong>{item.label}</strong>: {({ matched: "coincide", mismatch: "differenza", not_found: "dato non confermato", ambiguous: "dato ambiguo", invalid_value: "valore non valido" })[item.status] || item.status}{item.paidMinutes !== null && item.paidMinutes !== undefined ? ` — turni ${item.workedMinutes / 60} h, cedolino ${item.paidMinutes / 60} h, differenza ${item.differenceMinutes / 60} h` : ""}</li>)}</ul>
          <small style={{ color: "#697586" }}>{shiftComparison.warning}</small>
        </div>}
      </section>
      <section style={{ borderTop: "1px solid #e5e7eb", marginTop: 18, paddingTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Confronta ferie e permessi tra due cedolini</h3>
        <p style={{ color: "#596579" }}>Seleziona due mesi consecutivi dello stesso dipendente e della stessa azienda. Sono utilizzati solo valori confermati o corretti.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
          <label style={{ display: "grid", gap: 5 }}>Cedolino precedente
            <select value={previousId} onChange={event => setPreviousId(event.target.value)} style={{ padding: 10, border: "1px solid #cbd2dc", borderRadius: 8 }}>
              <option value="">Seleziona…</option>
              {payslips.map(doc => <option key={doc.id} value={doc.id}>{doc.period_month || "—"}/{doc.period_year || "—"} · {doc.employee_name || "Dipendente"} · {doc.original_filename}</option>)}
            </select>
          </label>
          <label style={{ display: "grid", gap: 5 }}>Cedolino successivo
            <select value={currentId} onChange={event => setCurrentId(event.target.value)} style={{ padding: 10, border: "1px solid #cbd2dc", borderRadius: 8 }}>
              <option value="">Seleziona…</option>
              {payslips.map(doc => <option key={doc.id} value={doc.id}>{doc.period_month || "—"}/{doc.period_year || "—"} · {doc.employee_name || "Dipendente"} · {doc.original_filename}</option>)}
            </select>
          </label>
        </div>
        <button type="button" disabled={comparing || !previousId || !currentId || previousId === currentId} onClick={compareLeaveBalances} style={{ ...styles.button, marginTop: 10, background: "#173b66", color: "white" }}>{comparing ? "Confronto…" : "Confronta saldi"}</button>
        {comparison && <div style={{ marginTop: 14 }}>
          <strong>Esito: {({ differences_found: "Differenze rilevate", partially_reconciled: "Confronto parziale", incomplete: "Dati insufficienti" })[comparison.status] || comparison.status}</strong>
          <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
            {(comparison.categories || []).map(item => <article key={item.category} style={{ border: "1px solid #dfe3e8", borderRadius: 8, padding: 10 }}>
              <strong>{{ vacation: "Ferie", permits: "Permessi", rol: "ROL", ex_holidays: "Ex festività", bank_hours: "Banca ore" }[item.category] || item.category}</strong>
              <span> · {({ matched: "coincide", mismatch: "differenza", usage_exceeds_available: "utilizzo superiore al disponibile", incomplete: "dati incompleti", unit_mismatch: "unità diverse", invalid_quantity: "valore non valido", period_not_consecutive: "mesi non consecutivi" })[item.status] || item.status}</span>
              {item.expectedResidual != null && <p style={{ margin: "5px 0 0" }}>Residuo atteso: {item.expectedResidual} {item.unit === "hours" ? "ore" : item.unit === "days" ? "giorni" : ""} · residuo indicato: {item.declaredResidual} · differenza: {item.difference}</p>}
            </article>)}
          </div>
          <small style={{ color: "#697586" }}>{comparison.warning}</small>
        </div>}
      </section>
      {documents.length > 0 && <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
        {documents.map(doc => <article key={doc.id} style={{ borderTop: "1px solid #e5e7eb", paddingTop: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <strong>{doc.original_filename}</strong>
            <span>{typeLabels[doc.document_type] || doc.document_type}</span>
          </div>
          <p style={{ margin: "5px 0", color: "#596579" }}>{doc.employee_name || "Dipendente non indicato"} · {doc.company_name || "Azienda non indicata"} · {doc.period_month || "—"}/{doc.period_year || "—"}</p>
          <a href={"/document/" + encodeURIComponent(doc.id)} style={{ color: "#173b66", fontWeight: 700 }}>Apri PDF e verifica dati →</a>
        </article>)}
      </div>}
      <small style={{ display: "block", color: "#697586", marginTop: 12 }}>Sono mostrati gli ultimi 100 documenti. L'accesso è limitato al proprietario dell'account.</small>
    </section>
  );
}
