"use client";

import { useState } from "react";

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_PAGES = 6;

export default function LocalPdfDemo() {
  const [busy, setBusy] = useState(false);
  const [pages, setPages] = useState([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function readPdf(event) {
    const file = event.target.files?.[0];
    setPages([]);
    setFileName("");
    setError("");
    setNotice("");
    if (!file) return;

    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setError("Seleziona un file PDF.");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Il PDF supera il limite di 15 MB.");
      event.target.value = "";
      return;
    }

    setBusy(true);
    try {
      // The PDF bytes are read in this browser tab and are never sent to an API.
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
        throw new Error("Il file non sembra contenere un PDF valido.");
      }
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/legacy/build/pdf.worker.mjs",
        import.meta.url
      ).toString();
      const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: true });
      const pdf = await task.promise;
      try {
        if (pdf.numPages > MAX_PAGES) {
          throw new Error("Per questa prima demo sono consentite al massimo 6 pagine.");
        }
        const extracted = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          try {
            const content = await page.getTextContent();
            const items = content.items
              .filter(item => typeof item.str === "string" && item.str.trim())
              .map(item => ({
                text: item.str,
                x: Number(item.transform?.[4] ?? 0),
                y: Number(item.transform?.[5] ?? 0)
              }))
              .sort((a, b) => b.y - a.y || a.x - b.x);
            const lines = [];
            let row = [];
            let previousY = null;
            for (const item of items) {
              if (previousY !== null && Math.abs(item.y - previousY) > 3) {
                if (row.length) lines.push(row.join(" "));
                row = [];
              }
              row.push(item.text);
              previousY = item.y;
            }
            if (row.length) lines.push(row.join(" "));
            extracted.push({ pageNumber, text: lines.join("\n").replace(/[ \\t]+/g, " ").trim() });
          } finally {
            page.cleanup();
          }
        }
        setPages(extracted);
        setFileName(file.name);
        if (extracted.every(page => !page.text)) {
          setNotice("Il PDF non contiene testo selezionabile: questa demo non esegue ancora OCR sulle scansioni.");
        } else if (extracted.some(page => !page.text)) {
          setNotice("Alcune pagine non contengono testo selezionabile. Le scansioni richiedono ancora OCR.");
        } else {
          setNotice("Lettura del testo completata nel browser. Nessun caricamento del documento.");
        }
      } finally {
        await pdf.destroy();
      }
    } catch (err) {
      setError(err?.message || "Impossibile leggere questo PDF.");
    } finally {
      setBusy(false);
    }
  }

  function clearDocument() {
    setPages([]);
    setFileName("");
    setError("");
    setNotice("");
  }

  return (
    <section style={{ background: "white", border: "1px solid #dfe3e8", borderRadius: 14, padding: 22 }}>
      <h2 style={{ marginTop: 0 }}>Prova locale — PDF nel browser</h2>
      <p style={{ color: "#475467", lineHeight: 1.55 }}>
        Questa pagina legge il testo selezionabile direttamente sul dispositivo. Il PDF non viene caricato,
        archiviato o inviato a servizi AI. Per ora non esegue OCR sulle pagine scannerizzate e non salva i dati
        quando chiudi o aggiorni la pagina.
      </p>
      <label style={{ display: "grid", gap: 8, marginBottom: 14 }}>
        Scegli un PDF (massimo 15 MB e 6 pagine)
        <input type="file" accept="application/pdf,.pdf" onChange={readPdf} disabled={busy} />
      </label>
      {busy && <p role="status">Lettura locale in corso…</p>}
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      {notice && <p role="status" style={{ color: "#175c37", lineHeight: 1.5 }}>{notice}</p>}
      {pages.length > 0 && (
        <div style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
            <strong>{fileName} — {pages.length} pagine</strong>
            <button type="button" onClick={clearDocument} style={{ padding: "8px 12px", border: "1px solid #cbd2dc", borderRadius: 8, background: "white" }}>
              Cancella dalla schermata
            </button>
          </div>
          {pages.map(page => (
            <details key={page.pageNumber} open>
              <summary style={{ cursor: "pointer", fontWeight: 700 }}>Pagina {page.pageNumber} — {page.text.length} caratteri</summary>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: "#f8fafc", border: "1px solid #e5e7eb", borderRadius: 8, padding: 12, fontSize: 13, lineHeight: 1.5, maxHeight: 420, overflow: "auto" }}>
                {page.text || "Nessun testo selezionabile rilevato in questa pagina."}
              </pre>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
