"use client";

import { useState } from "react";

export default function UploadForm() {
  const [documentType, setDocumentType] = useState("payslip");
  const [employeeName, setEmployeeName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [periodYear, setPeriodYear] = useState("");
  const [periodMonth, setPeriodMonth] = useState("");
  const [file, setFile] = useState(null);
  const [storageConsent, setStorageConsent] = useState(false);
  const [aiConsent, setAiConsent] = useState(false);
  const [shiftDocumentId, setShiftDocumentId] = useState("");
  const [payslipDocumentId, setPayslipDocumentId] = useState("");
  const [comparison, setComparison] = useState(null);
  const [comparisonBusy, setComparisonBusy] = useState(false);
  const [comparisonError, setComparisonError] = useState("");
  const [previousPayslipId, setPreviousPayslipId] = useState("");
  const [currentPayslipId, setCurrentPayslipId] = useState("");
  const [leaveComparison, setLeaveComparison] = useState(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  function handleFileChange(event) {
    const selected = event.target.files?.[0] ?? null;
    setStorageConsent(false);
    setAiConsent(false);
    setError("");
    setResult(null);
    if (!selected) {
      setFile(null);
      return;
    }
    const isPdf = selected.type === "application/pdf" || selected.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setFile(null);
      event.target.value = "";
      setError("Seleziona un file PDF.");
      return;
    }
    if (selected.size > 15 * 1024 * 1024) {
      setFile(null);
      event.target.value = "";
      setError("Il PDF supera il limite di 15 MB.");
      return;
    }
    setFile(selected);
  }

  async function submit(event) {
    event.preventDefault();
    if (!file) {
      setError("Seleziona prima un PDF.");
      return;
    }
    if (!storageConsent) {
      setError("Per procedere autorizzi il trasferimento del PDF alla tua installazione Turni GPG, dove viene archiviato sul disco locale. Non viene conservato in un archivio cloud. Usa questa funzione solo con un server o computer sotto il tuo controllo.");
      return;
    }
    if (documentType === "payslip" && (!periodYear || !periodMonth)) {
      setError("Per il cedolino indica anno e mese.");
      return;
    }
    if (documentType !== "other" && (!employeeName.trim() || !companyName.trim() || !periodYear)) {
      setError("Indica dipendente, azienda e anno del documento.");
      return;
    }
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const form = new FormData();
      form.append("document", file);
      form.append("documentType", documentType);
      form.append("employeeName", employeeName);
      form.append("companyName", companyName);
      form.append("aiConsent", String(aiConsent));
      if (periodYear) form.append("periodYear", periodYear);
      if (periodMonth) form.append("periodMonth", periodMonth);
      const response = await fetch("/api/documents", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Caricamento non riuscito");
      setResult(data);
      if (documentType === "shift_roster") setShiftDocumentId(data.document.id);
      if (documentType === "payslip") setPayslipDocumentId(data.document.id);
      if (documentType === "payslip") setCurrentPayslipId(data.document.id);
    } catch (err) {
      setError(err.message || "Errore durante il caricamento");
    } finally {
      setBusy(false);
    }
  }

  async function compareDocuments(event) {
    event.preventDefault();
    setComparisonBusy(true);
    setComparisonError("");
    setComparison(null);
    try {
      const response = await fetch("/api/documents/compare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shiftDocumentId, payslipDocumentId })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Confronto non riuscito");
      setComparison(data.report);
    } catch (err) {
      setComparisonError(err.message || "Errore durante il confronto");
    } finally {
      setComparisonBusy(false);
    }
  }

  async function compareLeaveBalances(event) {
    event.preventDefault();
    setLeaveBusy(true);
    setLeaveError("");
    setLeaveComparison(null);
    try {
      const response = await fetch("/api/documents/compare-leave-balances", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ previousDocumentId: previousPayslipId, currentDocumentId: currentPayslipId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Confronto saldi non riuscito");
      setLeaveComparison(data.report);
    } catch (err) { setLeaveError(err.message || "Errore durante il confronto saldi"); }
    finally { setLeaveBusy(false); }
  }
  return (
    <section style={{ background: "white", border: "1px solid #dfe3e8", borderRadius: 14, padding: 22 }}>
      <h2 style={{ marginTop: 0 }}>Carica un PDF</h2>
      <p style={{ color: "#596579", lineHeight: 1.5 }}>
        Prototipo locale. Il file viene inviato al backend configurato; i dati estratti restano da verificare.
      </p>
      <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
        <label style={{ display: "grid", gap: 6 }}>
          Tipo documento
          <select value={documentType} onChange={e => setDocumentType(e.target.value)} style={fieldStyle}>
            <option value="payslip">Busta paga</option>
            <option value="shift_roster">Turni / presenze</option>
            <option value="other">Altro PDF</option>
          </select>
        </label>
        {documentType !== "other" && <>
          <label style={{ display: "grid", gap: 6 }}>
            Dipendente (come riportato nel documento)
            <input required value={employeeName} onChange={e => setEmployeeName(e.target.value)} maxLength={160} style={fieldStyle} />
          </label>
          <label style={{ display: "grid", gap: 6 }}>
            Azienda
            <input required value={companyName} onChange={e => setCompanyName(e.target.value)} maxLength={200} style={fieldStyle} />
          </label>
        </>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 12 }}>
          <label style={{ display: "grid", gap: 6 }}>
            Anno
            <input type="number" min="2000" max="2100" required={documentType !== "other"} value={periodYear} onChange={e => setPeriodYear(e.target.value)} style={fieldStyle} />
          </label>
          <label style={{ display: "grid", gap: 6 }}>
            Mese
            <input type="number" min="1" max="12" required={documentType === "payslip"} value={periodMonth} onChange={e => setPeriodMonth(e.target.value)} style={fieldStyle} />
          </label>
        </div>
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
          <input type="checkbox" required checked={storageConsent} onChange={e => setStorageConsent(e.target.checked)} />
          <span>Autorizzo, per questo documento, il trasferimento del PDF originale alla mia installazione di Turni GPG per archivio sul disco locale del server. Il PDF non viene archiviato in servizi cloud. Il consenso all’analisi AI online è separato e facoltativo.</span>
        </label>
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
          <input type="checkbox" checked={aiConsent} onChange={e => setAiConsent(e.target.checked)} />
          <span>Acconsento, per questo documento, a inviare al servizio AI online configurato soltanto il testo estratto (mai il PDF originale). Prima dell’invio vengono oscurati nome e azienda inseriti e alcuni identificativi comuni, come codice fiscale, IBAN, email e numeri di telefono. Potrebbero restare altri dati personali nel testo. I risultati vanno verificati. Se non seleziono, nessun testo viene inviato all’AI.</span>
        </label>
        <label style={{ display: "grid", gap: 6 }}>
          File PDF (massimo 15 MB)
          <input type="file" accept="application/pdf,.pdf" required onChange={handleFileChange} />
          <small style={{ color: "#596579" }}>PDF fino a 15 MB. Il controllo viene eseguito anche dal server.</small>
        </label>
        <button disabled={busy || !file || !storageConsent} type="submit" style={{ ...buttonStyle, opacity: busy || !file || !storageConsent ? 0.6 : 1 }}>
          {busy ? "Analisi in corso…" : "Carica e analizza"}
        </button>
      </form>
      {error && <p role="alert" style={{ color: "#b42318", marginBottom: 0 }}>{error}</p>}
      <div style={{ marginTop: 22, borderTop: "1px solid #e5e7eb", paddingTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>Verifica turni ↔ cedolino</h3>
        <p style={{ color: "#596579" }}>Carica entrambi i PDF in questo flusso: gli ID vengono compilati automaticamente. Prima del confronto, conferma le righe turno e le quantità cedolino nella schermata di verifica.</p>
        <form onSubmit={compareDocuments} style={{ display: "grid", gap: 12 }}>
          <label style={{ display: "grid", gap: 6 }}>ID PDF turni
            <input required value={shiftDocumentId} onChange={e => setShiftDocumentId(e.target.value)} style={fieldStyle} />
          </label>
          <label style={{ display: "grid", gap: 6 }}>ID cedolino
            <input required value={payslipDocumentId} onChange={e => setPayslipDocumentId(e.target.value)} style={fieldStyle} />
          </label>
          <button type="submit" disabled={comparisonBusy || !shiftDocumentId || !payslipDocumentId} style={{ ...buttonStyle, opacity: comparisonBusy || !shiftDocumentId || !payslipDocumentId ? 0.6 : 1 }}>
            {comparisonBusy ? "Confronto…" : "Confronta quantità confermate"}
          </button>
        </form>
        {comparisonError && <p role="alert" style={{ color: "#b42318" }}>{comparisonError}</p>}
        {comparison && <div>
          <h4>Esito confronto deterministico</h4>
          <p>Ore turni complessive: {comparison.rosterTotals.totalHours} · notturne: {comparison.rosterTotals.nightHours} · domenicali: {comparison.rosterTotals.sundayHours} · festive: {comparison.rosterTotals.holidayHours} · riposi lavorati: {comparison.rosterTotals.workedRestDayHours}</p>
          {comparison.payrollHoursBreakdown && <p>Quantità cedolino confermate: ordinarie {comparison.payrollHoursBreakdown.ordinary.minutes === null ? "non disponibili" : comparison.payrollHoursBreakdown.ordinary.minutes / 60 + " h"} · straordinarie {comparison.payrollHoursBreakdown.overtime.minutes === null ? "non disponibili" : comparison.payrollHoursBreakdown.overtime.minutes / 60 + " h"}</p>}
          <ul>{comparison.comparisons.map(item => <li key={item.fieldKey}>
            <strong>{item.label}</strong>: {item.status === "matched" ? "coincide" : item.status === "mismatch" ? "differenza" : item.status}
            {item.paidMinutes !== null && <> — turni {item.workedMinutes / 60} h, cedolino {item.paidMinutes / 60} h, differenza {item.differenceMinutes / 60} h</>}
          </li>)}</ul>
          <p style={{ color: "#596579" }}>{comparison.warning}</p>
        </div>}
      </div>

      <div style={{ marginTop: 22, borderTop: "1px solid #e5e7eb", paddingTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>Verifica ferie e permessi tra due cedolini</h3>
        <p style={{ color: "#596579" }}>Inserisci gli ID dei due cedolini consecutivi. Il confronto usa solo valori confermati o corretti e non presume movimenti mancanti.</p>
        <form onSubmit={compareLeaveBalances} style={{ display: "grid", gap: 12 }}>
          <label style={{ display: "grid", gap: 6 }}>ID cedolino precedente<input required value={previousPayslipId} onChange={e => setPreviousPayslipId(e.target.value)} style={fieldStyle} /></label>
          <label style={{ display: "grid", gap: 6 }}>ID cedolino successivo<input required value={currentPayslipId} onChange={e => setCurrentPayslipId(e.target.value)} style={fieldStyle} /></label>
          <button type="submit" disabled={leaveBusy || !previousPayslipId || !currentPayslipId} style={{ ...buttonStyle, opacity: leaveBusy || !previousPayslipId || !currentPayslipId ? 0.6 : 1 }}>{leaveBusy ? "Confronto…" : "Confronta saldi confermati"}</button>
        </form>
        {leaveError && <p role="alert" style={{ color: "#b42318" }}>{leaveError}</p>}
        {leaveComparison && <div><h4>Esito controllo saldi: {leaveComparison.status}</h4><ul>{leaveComparison.categories.map(item => <li key={item.category}><strong>{item.category}</strong>: {item.status}{item.expectedResidual !== null && <> — residuo atteso {item.expectedResidual} {item.unit === "hours" ? "ore" : "giorni"}, dichiarato {item.declaredResidual}, differenza {item.difference}</>}</li>)}</ul><p style={{ color: "#596579" }}>{leaveComparison.warning}</p></div>}
      </div>
      {result && <div style={{ marginTop: 20, borderTop: "1px solid #e5e7eb", paddingTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Esito acquisizione</h3>
        <p>Documento: <strong>{result.document?.original_filename}</strong></p>
        <p style={{ fontSize: 12, color: "#596579", overflowWrap: "anywhere" }}>ID documento: {result.document?.id}</p>
        <p>Pagine lette: {result.extraction?.pagesRead ?? 0} · Con testo: {result.extraction?.pagesWithText ?? 0}</p>
        {result.extraction?.needsOcr && <p role="alert" style={{ color: "#b42318", background: "#fff4f2", border: "1px solid #f3b4ad", borderRadius: 8, padding: 10 }}>
          Lettura incompleta: una o più pagine non contengono testo sufficiente. Controlla il PDF originale e verifica manualmente tutte le pagine prima di confermare i dati.
        </p>}
        {result.extraction?.ocrPages?.length > 0 && <p style={{ color: "#596579" }}>Pagine elaborate anche con OCR: {result.extraction.ocrPages.join(", ")}</p>}
        <p>Candidati voci cedolino: {result.extraction?.payrollCandidates ?? 0} · Saldi ferie/permessi: {result.extraction?.leaveCandidates ?? 0} · Presenze statino: {result.extraction?.attendanceCandidates ?? 0} · Righe turno: {result.extraction?.shiftCandidates ?? 0}</p>
        {result.extraction?.warning && <p style={{ color: "#9a6700" }}>Avviso: {result.extraction.warning}</p>}
        <p style={{ color: "#596579" }}>I dati sono in attesa di verifica: non usarli ancora per calcolare la retribuzione.</p>
        <p><a href={"/document/" + result.document.id} style={{ color: "#173b66", fontWeight: 700 }}>Apri la schermata di verifica →</a></p>
        {result.candidates?.length > 0 && <div>
          <h4>Candidati individuati</h4>
          <ol style={{ paddingLeft: 22 }}>
            {result.candidates.map((candidate, index) => <li key={candidate.fieldKey + "-" + candidate.pageNumber + "-" + index} style={{ marginBottom: 12 }}>
              <strong>{candidate.fieldKey}</strong> · pagina {candidate.pageNumber}
              <div>{candidate.value === null || candidate.value === undefined ? "Importo da verificare" : typeof candidate.value === "object" ? JSON.stringify(candidate.value) : candidate.value}</div>
              {candidate.alternatives?.length > 0 && <div>Alternative: {candidate.alternatives.join(" / ")}</div>}
              {candidate.ambiguous && <span style={{ color: "#9a6700" }}>Ambiguo — richiede controllo</span>}
              <small style={{ display: "block", color: "#596579", marginTop: 4 }}>{candidate.sourceExcerpt}</small>
            </li>)}
          </ol>
        </div>}
        <details>
          <summary>Dettagli tecnici</summary>
          <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: "#f6f8fa", padding: 12, borderRadius: 8 }}>{JSON.stringify(result, null, 2)}</pre>
        </details>
      </div>}
    </section>
  );
}

const fieldStyle = { width: "100%", boxSizing: "border-box", padding: "10px 12px", border: "1px solid #cbd2dc", borderRadius: 8, font: "inherit", background: "white" };
const buttonStyle = { padding: "12px 16px", border: 0, borderRadius: 8, background: "#173b66", color: "white", fontWeight: 700, cursor: "pointer" };
