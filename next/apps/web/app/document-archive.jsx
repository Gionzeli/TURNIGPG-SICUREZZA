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

  return (
    <section style={styles.panel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div><h2 style={{ margin: 0 }}>Archivio PDF</h2><p style={{ color: "#596579", margin: "6px 0 0" }}>Documenti conservati nell'archivio privato del tuo account.</p></div>
        <button type="button" onClick={refresh} disabled={busy} style={styles.button}>{busy ? "Aggiornamento…" : "Aggiorna elenco"}</button>
      </div>
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      {!error && !busy && documents.length === 0 && <p>Nessun PDF archiviato.</p>}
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
