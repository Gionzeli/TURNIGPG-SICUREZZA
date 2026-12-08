"use client";

import { useEffect, useState } from "react";
import { deleteLocalPdf, getLocalPdf, getLocalStorageInfo, listLocalPdfs, requestLocalPersistence, saveLocalPdf } from "./local-pdf-archive";
import { extractLocalCandidates, groupLocalCandidates } from "./local-document-candidates";
import { compareConfirmedShiftHours } from "./local-document-comparison";
import { extractLocalDocumentMetadata } from "./local-document-metadata";
import { listConfirmedDocuments, saveConfirmedDocument } from "./local-confirmed-archive";

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_PAGES = 6;

function appendConfirmedRows(existing = [], incoming = []) {
  const rows = [...existing];
  const seen = new Set(rows.map(row => JSON.stringify([
    row.sourceFile, row.type, row.employeeKey, row.periodKey, row.date,
    row.fieldKey, row.value, row.shifts
  ])));
  for (const row of incoming.filter(item => item.confirmed)) {
    const key = JSON.stringify([
      row.sourceFile, row.type, row.employeeKey, row.periodKey, row.date,
      row.fieldKey, row.value, row.shifts
    ]);
    if (!seen.has(key)) {
      rows.push(row);
      seen.add(key);
    }
  }
  return rows;
}

export default function LocalPdfDemo() {
  const [busy, setBusy] = useState(false);
  const [pages, setPages] = useState([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [documentType, setDocumentType] = useState("payslip");
  const [periodYear, setPeriodYear] = useState(String(new Date().getFullYear()));
  const [candidates, setCandidates] = useState([]);
  const [confirmedArchive, setConfirmedArchive] = useState({ payslip: [], shift_roster: [] });
  const [ocrProgress, setOcrProgress] = useState("");
  const [selectedPayrollPeriod, setSelectedPayrollPeriod] = useState("");
  const [savedPdfs, setSavedPdfs] = useState([]);
  const [archiveError, setArchiveError] = useState("");
  const [storageInfo, setStorageInfo] = useState(null);
  const [storageNotice, setStorageNotice] = useState("");
  const [documentKey, setDocumentKey] = useState("");
  const [confirmedSaveNotice, setConfirmedSaveNotice] = useState("");
  const [backupNotice, setBackupNotice] = useState("");
  const [aiConsent, setAiConsent] = useState(false);
  const [aiEmployeeName, setAiEmployeeName] = useState("");
  const [aiCompanyName, setAiCompanyName] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState("");

  async function refreshPdfArchive() {
    try {
      setSavedPdfs(await listLocalPdfs());
      setArchiveError("");
    } catch (archiveErr) {
      setArchiveError(archiveErr?.message || "Archivio PDF locale non disponibile.");
    }
  }

  async function refreshStorageInfo() {
    setStorageInfo(await getLocalStorageInfo());
  }

  useEffect(() => {
    refreshPdfArchive();
    refreshStorageInfo();
    listConfirmedDocuments().then(records => {
      const restored = { payslip: [], shift_roster: [] };
      for (const record of records) {
        if (restored[record.documentType]) {
          restored[record.documentType] = appendConfirmedRows(restored[record.documentType], (record.rows || []).map(row => ({ ...row, documentKey: record.documentKey })));
        }
      }
      setConfirmedArchive(restored);
    }).catch(err => setArchiveError(err?.message || "Impossibile recuperare i dati confermati."));
  }, []);

  async function protectLocalArchive() {
    const result = await requestLocalPersistence();
    setStorageNotice(result.persisted
      ? "Il browser ha concesso la protezione dell'archivio dai normali processi automatici di pulizia."
      : "Il browser non ha concesso la protezione oppure non supporta questa funzione. Esporta regolarmente una copia di sicurezza.");
    await refreshStorageInfo();
  }

  async function exportConfirmedBackup() {
    try {
      const records = await listConfirmedDocuments();
      const payload = {
        format: "turnigpg-confirmed-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        records
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "turnigpg-backup-dati-confermati.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupNotice("Backup dei dati confermati esportato. Conservalo in un luogo sicuro.");
    } catch (backupError) {
      setBackupNotice(backupError?.message || "Esportazione del backup non riuscita.");
    }
  }

  async function importConfirmedBackup(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Il file di backup supera il limite di 5 MB.");
      const payload = JSON.parse(await file.text());
      if (payload?.format !== "turnigpg-confirmed-backup" || payload?.version !== 1 || !Array.isArray(payload.records) || payload.records.length > 2000) {
        throw new Error("Formato del backup non riconosciuto.");
      }
      let imported = 0;
      for (const record of payload.records) {
        if (!record || typeof record.documentKey !== "string" ||
            !["payslip", "shift_roster"].includes(record.documentType) ||
            !Array.isArray(record.rows) || record.rows.length > 10000 ||
            !record.rows.every(row => row && typeof row === "object" && row.confirmed === true)) {
          continue;
        }
        await saveConfirmedDocument({
          documentKey: record.documentKey,
          documentType: record.documentType,
          sourceFile: typeof record.sourceFile === "string" ? record.sourceFile : "Backup importato",
          rows: record.rows
        });
        imported += 1;
      }
      const records = await listConfirmedDocuments();
      const restored = { payslip: [], shift_roster: [] };
      for (const record of records) {
        if (restored[record.documentType]) {
          restored[record.documentType] = appendConfirmedRows(
            restored[record.documentType],
            (record.rows || []).map(row => ({ ...row, documentKey: record.documentKey }))
          );
        }
      }
      setConfirmedArchive(restored);
      setBackupNotice(imported
        ? "Ripristinati " + imported + " documenti di dati confermati su questo dispositivo."
        : "Il backup non conteneva documenti validi da ripristinare.");
    } catch (backupError) {
      setBackupNotice(backupError?.message || "Importazione del backup non riuscita.");
    } finally {
      event.target.value = "";
    }
  }

  function formatStorageBytes(value) {
    if (!Number.isFinite(value)) return "non disponibile";
    if (value < 1024 * 1024) return Math.round(value / 1024) + " KB";
    return (value / 1024 / 1024).toFixed(1) + " MB";
  }

  async function downloadOriginalPdf(id) {
    try {
      const record = await getLocalPdf(id);
      if (!record?.blob) throw new Error("PDF originale non trovato nell'archivio.");
      const url = URL.createObjectURL(record.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = record.name || "documento.pdf";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (archiveErr) {
      setArchiveError(archiveErr?.message || "Impossibile scaricare il PDF.");
    }
  }

  async function removeOriginalPdf(id) {
    try {
      await deleteLocalPdf(id);
      await refreshPdfArchive();
    } catch (archiveErr) {
      setArchiveError(archiveErr?.message || "Impossibile eliminare il PDF.");
    }
  }

  async function readPdf(event) {
    const file = event.target.files?.[0];
    setPages([]);
    setFileName("");
    setError("");
    setNotice("");
    setCandidates([]);
    setDocumentKey("");
    setConfirmedSaveNotice("");
    setAiConsent(false);
    setAiNotice("");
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
            extracted.push({ pageNumber, text: lines.join("\n").replace(/[ \t]+/g, " ").trim(), source: "pdf-text" });
          } finally {
            page.cleanup();
          }
        }

        const pagesNeedingOcr = extracted.filter(page => {
          const lines = page.text.split(/\r?\n/).filter(Boolean);
          return page.text.length < 100 || (page.text.length < 160 && lines.length < 5);
        });
        if (pagesNeedingOcr.length) {
          setNotice("Avvio OCR italiano direttamente nel browser. Il PDF non viene caricato.");
          setOcrProgress("Preparazione OCR locale…");
          let worker;
          try {
            const { createWorker } = await import("tesseract.js");
            worker = await createWorker("ita+eng");
            for (const candidate of pagesNeedingOcr) {
              setOcrProgress("OCR locale pagina " + candidate.pageNumber + " di " + pdf.numPages + "…");
              let page;
              try {
                page = await pdf.getPage(candidate.pageNumber);
                const viewport = page.getViewport({ scale: 2 });
                const canvas = document.createElement("canvas");
                canvas.width = Math.ceil(viewport.width);
                canvas.height = Math.ceil(viewport.height);
                const context = canvas.getContext("2d", { willReadFrequently: true });
                await page.render({ canvasContext: context, canvas, viewport }).promise;
                const result = await worker.recognize(canvas);
                const recognized = String(result.data?.text ?? "").replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim();
                if (recognized.length > candidate.text.length) {
                  candidate.text = recognized;
                  candidate.source = "ocr-locale";
                  candidate.ocrConfidence = Number.isFinite(result.data?.confidence) ? result.data.confidence / 100 : null;
                }
                canvas.width = 0;
                canvas.height = 0;
              } catch (ocrError) {
                candidate.ocrError = ocrError?.message || "OCR non riuscito";
              } finally {
                page?.cleanup();
              }
            }
          } catch (ocrError) {
            for (const candidate of pagesNeedingOcr) candidate.ocrError = ocrError?.message || "Motore OCR non disponibile";
          } finally {
            await worker?.terminate();
            setOcrProgress("");
          }
        }

        const nextDocumentKey = typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : "doc-" + Date.now() + "-" + Math.random().toString(36).slice(2);
        let archiveSaveError = "";
        try {
          await saveLocalPdf({ name: file.name, documentType, blob: file, size: file.size });
        } catch (archiveErr) {
          // A full or unavailable local archive must not block reading the selected PDF.
          archiveSaveError = archiveErr?.message || "PDF letto, ma non è stato possibile conservarne la copia locale.";
        }
        await refreshPdfArchive();
        if (archiveSaveError) setArchiveError(archiveSaveError);
        if (fileName) {
          setConfirmedArchive(previous => ({
            ...previous,
            [documentType]: appendConfirmedRows(previous[documentType] ?? [], candidates)
          }));
        }
        setPages(extracted);
        setFileName(file.name);
        setDocumentKey(nextDocumentKey);
        const metadata = extractLocalDocumentMetadata(extracted, documentType);
        setCandidates(extractLocalCandidates(extracted, documentType, Number(periodYear) || null).map((row, id) => ({
          ...row,
          ...metadata,
          periodKey: row.type === "shift" && row.date ? row.date.slice(0, 7) : metadata.periodKey,
          sourceFile: file.name,
          id,
          confirmed: false
        })));
        const recognizedCount = extracted.filter(page => page.source === "ocr-locale").length;
        if (recognizedCount) {
          setNotice("OCR locale completato su " + recognizedCount + " pagina/e. Controlla ogni dato prima di confermarlo.");
        } else if (pagesNeedingOcr.length) {
          setNotice("OCR non riuscito su alcune pagine: verifica il testo o usa un PDF più nitido. Il documento è rimasto nel browser.");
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

  async function runOptionalAiExtraction() {
    if (!aiConsent || !aiEmployeeName.trim() || !aiCompanyName.trim() || !pages.length) return;
    setAiBusy(true);
    setAiNotice("");
    try {
      const response = await fetch("/api/ai-extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          consent: true,
          identifiers: [aiEmployeeName.trim(), aiCompanyName.trim()],
          pages: pages.map(page => ({ pageNumber: page.pageNumber, text: page.text }))
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Servizio AI non disponibile.");
      const mapped = (payload.candidates || []).map((candidate, index) => {
        const shift = candidate.fieldKey === "shift_entry" && candidate.candidateValue;
        return {
          type: shift ? "shift" : "payroll",
          fieldKey: candidate.fieldKey,
          pageNumber: candidate.pageNumber,
          ...(shift ? { date: candidate.candidateValue.date, shifts: candidate.candidateValue.shifts || [], restDay: Boolean(candidate.candidateValue.restDay) } : { value: String(candidate.candidateValue ?? ""), unit: candidate.unit || "unknown", alternatives: [] }),
          sourceExcerpt: candidate.sourceExcerpt, extractionSource: "ai-cloud-text", aiSupplemental: true,
          ambiguous: false, confirmed: false, id: "ai-" + Date.now() + "-" + index
        };
      });
      setCandidates(previous => {
        const existing = new Set(previous.map(row => [row.type, row.fieldKey, row.pageNumber, row.sourceExcerpt].join("|")));
        const fresh = mapped.filter(row => !existing.has([row.type, row.fieldKey, row.pageNumber, row.sourceExcerpt].join("|")));
        return [...previous, ...fresh];
      });
      setAiNotice(mapped.length ? "L’AI ha proposto " + mapped.length + " dati aggiuntivi. Controllali e confermali singolarmente." : "L’AI non ha trovato dati aggiuntivi verificabili nel testo inviato.");
    } catch (aiError) {
      setAiNotice(aiError?.message || "Analisi AI non riuscita. I dati locali restano invariati.");
    } finally {
      setAiBusy(false);
    }
  }
  async function saveConfirmedDataLocally() {
    const confirmed = candidates.filter(row => row.confirmed);
    if (!documentKey || !confirmed.length) return;
    try {
      await saveConfirmedDocument({ documentKey, documentType, sourceFile: fileName, rows: confirmed });
      const taggedRows = confirmed.map(row => ({ ...row, documentKey }));
      setConfirmedArchive(previous => ({
        ...previous,
        [documentType]: [
          ...(previous[documentType] ?? []).filter(row => row.documentKey !== documentKey),
          ...taggedRows
        ]
      }));
      setConfirmedSaveNotice("Dati confermati salvati su questo dispositivo.");
    } catch (err) {
      setConfirmedSaveNotice(err?.message || "Salvataggio locale non riuscito.");
    }
  }

  function downloadConfirmedData() {
    const confirmed = candidates.filter(row => row.confirmed);
    const payload = {
      sourceFile: fileName,
      documentType,
      exportedAt: new Date().toISOString(),
      records: confirmed
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = (fileName.replace(/\.pdf$/i, "") || "documento") + "-dati-confermati.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  function clearDocument() {
    setPages([]);
    setFileName("");
    setError("");
    setNotice("");
    setCandidates([]);
    setDocumentKey("");
    setConfirmedSaveNotice("");
  }

  const candidateGroups = groupLocalCandidates(candidates);
  const comparisonShifts = [
    ...confirmedArchive.shift_roster,
    ...(documentType === "shift_roster" ? candidates : [])
  ];
  const allPayrollRows = [
    ...confirmedArchive.payslip,
    ...(documentType === "payslip" ? candidates : [])
  ];
  const payrollPeriods = [...new Set(allPayrollRows.map(row => row.periodKey).filter(Boolean))].sort();
  const effectivePayrollPeriod = payrollPeriods.includes(selectedPayrollPeriod)
    ? selectedPayrollPeriod
    : payrollPeriods.at(-1) ?? "";
  const comparisonPayroll = allPayrollRows.filter(row => row.periodKey === effectivePayrollPeriod);
  const comparison = compareConfirmedShiftHours(comparisonShifts, comparisonPayroll);

  return (
    <section style={{ background: "white", border: "1px solid #dfe3e8", borderRadius: 14, padding: 22 }}>
      <h2 style={{ marginTop: 0 }}>Prova locale — PDF nel browser</h2>
      <p style={{ color: "#475467", lineHeight: 1.55 }}>
        Il testo PDF e l’OCR italiano vengono elaborati direttamente nel browser. Il documento non viene caricato
        su un server. Al primo OCR il dispositivo scarica il motore e il modello linguistico; i dati estratti
        restano nella scheda. I PDF originali selezionati vengono conservati nell'archivio privato del browser su questo dispositivo. Non vengono caricati online.
      </p>
      <section style={{ border: "1px solid #d5dce5", borderRadius: 10, padding: 14, marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Archivio PDF originali su questo dispositivo</h3>
        <p style={{ color: "#596579", fontSize: 13 }}>I documenti restano sul dispositivo nel browser. Su iPhone/iPad e Android lo spazio può essere limitato e il sistema può eliminare dati del sito: non è un backup garantito. Esporta periodicamente i PDF importanti.</p>
        {storageInfo?.supported && <p style={{ color: "#596579", fontSize: 13 }}>Spazio browser utilizzato: {formatStorageBytes(storageInfo.usage)} · quota indicativa: {formatStorageBytes(storageInfo.quota)} · protezione persistente: {storageInfo.persisted === null ? "non verificabile" : storageInfo.persisted ? "concessa" : "non concessa"}.</p>}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "10px 0" }}>
          <button type="button" onClick={exportConfirmedBackup} style={{ padding: "8px 12px", border: "1px solid #cbd2dc", borderRadius: 8, background: "white" }}>Esporta backup dati confermati</button>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 12px", border: "1px solid #cbd2dc", borderRadius: 8, background: "white", cursor: "pointer" }}>
            Ripristina backup JSON
            <input type="file" accept="application/json,.json" onChange={importConfirmedBackup} style={{ maxWidth: 150 }} />
          </label>
        </div>
        {backupNotice && <p role="status" style={{ color: "#175c37", fontSize: 13 }}>{backupNotice}</p>}
        <button type="button" onClick={protectLocalArchive} style={{ padding: "8px 12px", border: "1px solid #cbd2dc", borderRadius: 8, background: "white" }}>Richiedi al browser di proteggere l'archivio</button>
        {storageNotice && <p role="status" style={{ color: "#596579", fontSize: 13 }}>{storageNotice}</p>}
        {archiveError && <p role="alert" style={{ color: "#b42318" }}>{archiveError}</p>}
        {savedPdfs.length === 0 ? <p>Nessun PDF archiviato.</p> : savedPdfs.map(item => (
          <div key={item.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "8px 0", borderTop: "1px solid #edf0f3" }}>
            <span style={{ flex: "1 1 220px" }}>{item.name} · {item.documentType === "payslip" ? "Cedolino" : "Turni"} · {(item.size / 1024 / 1024).toFixed(2)} MB</span>
            <button type="button" onClick={() => downloadOriginalPdf(item.id)}>Scarica originale</button>
            <button type="button" onClick={() => removeOriginalPdf(item.id)}>Elimina</button>
          </div>
        ))}
      </section>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12, marginBottom: 14 }}>
        <label style={{ display: "grid", gap: 6 }}>Tipo documento
          <select value={documentType} onChange={event => { const nextType = event.target.value; setConfirmedArchive(previous => ({ ...previous, [documentType]: appendConfirmedRows(previous[documentType] ?? [], candidates) })); setDocumentType(nextType); const metadata = extractLocalDocumentMetadata(pages, nextType); setCandidates(extractLocalCandidates(pages, nextType, Number(periodYear) || null).map((row, id) => ({
          ...row, ...metadata,
          periodKey: row.type === "shift" && row.date ? row.date.slice(0, 7) : metadata.periodKey,
          sourceFile: fileName,
          id, confirmed: false
        }))); }} disabled={busy} style={{ padding: 10, border: "1px solid #cbd2dc", borderRadius: 8 }}>
            <option value="payslip">Cedolino</option><option value="shift_roster">Turni / ordine di servizio</option>
          </select>
        </label>
        <label style={{ display: "grid", gap: 6 }}>Anno di riferimento
          <input type="number" min="2000" max="2100" value={periodYear} onChange={event => { const nextYear = event.target.value; setPeriodYear(nextYear); const metadata = extractLocalDocumentMetadata(pages, documentType); setCandidates(previous => extractLocalCandidates(pages, documentType, Number(nextYear) || null).map((row, id) => {
            const prior = previous.find(item => item.id === id);
            const unchanged = prior && prior.fieldKey === row.fieldKey &&
              prior.sourceExcerpt === row.sourceExcerpt && prior.date === row.date &&
              JSON.stringify(prior.shifts ?? []) === JSON.stringify(row.shifts ?? []) &&
              String(prior.value ?? "") === String(row.value ?? "");
            return {
              ...row, ...metadata,
              periodKey: row.type === "shift" && row.date ? row.date.slice(0, 7) : metadata.periodKey,
              sourceFile: fileName,
              id,
              confirmed: Boolean(unchanged && prior.confirmed)
            };
          })); }} disabled={busy} style={{ padding: 10, border: "1px solid #cbd2dc", borderRadius: 8 }} />
        </label>
      </div>
      <label style={{ display: "grid", gap: 8, marginBottom: 14 }}>
        Scegli un PDF (massimo 15 MB e 6 pagine)
        <input type="file" accept="application/pdf,.pdf" onChange={readPdf} disabled={busy} />
      </label>
      {busy && <p role="status">Lettura locale in corso…</p>}
      {ocrProgress && <p role="status">{ocrProgress}</p>}
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      {notice && <p role="status" style={{ color: "#175c37", lineHeight: 1.5 }}>{notice}</p>}
      {pages.length > 0 && (
        <section style={{ border: "1px solid #d5dce5", borderRadius: 10, padding: 14, marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>AI facoltativa — solo testo minimizzato</h3>
          <p style={{ color: "#596579", fontSize: 13, lineHeight: 1.5 }}>
            È disattivata per impostazione predefinita. Se la attivi, il browser invia al servizio AI soltanto il testo estratto, dopo aver oscurato il nome e l’azienda indicati e alcuni identificativi riconoscibili. Il PDF originale resta su questo dispositivo. L’oscuramento non garantisce l’anonimato: il testo potrebbe contenere altri dati personali.
          </p>
          <label style={{ display: "grid", gap: 5, marginBottom: 8 }}>Nome e cognome da oscurare
            <input value={aiEmployeeName} onChange={event => setAiEmployeeName(event.target.value)} autoComplete="off" placeholder="Nome presente nel documento" style={{ padding: 9, border: "1px solid #cbd2dc", borderRadius: 7 }} />
          </label>
          <label style={{ display: "grid", gap: 5, marginBottom: 10 }}>Azienda da oscurare
            <input value={aiCompanyName} onChange={event => setAiCompanyName(event.target.value)} autoComplete="off" placeholder="Nome azienda presente nel documento" style={{ padding: 9, border: "1px solid #cbd2dc", borderRadius: 7 }} />
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", lineHeight: 1.45, fontSize: 13 }}>
            <input type="checkbox" checked={aiConsent} onChange={event => setAiConsent(event.target.checked)} />
            Acconsento per questo documento all’invio del solo testo estratto e minimizzato al servizio AI esterno per individuare dati di turni e cedolino. So che la minimizzazione non garantisce l’anonimato.
          </label>
          <button type="button" onClick={runOptionalAiExtraction} disabled={!aiConsent || !aiEmployeeName.trim() || !aiCompanyName.trim() || aiBusy || !pages.length} style={{ marginTop: 10, padding: "9px 13px", border: "1px solid #315b91", borderRadius: 8, background: aiConsent ? "#eef4fb" : "#f7f8fa" }}>
            {aiBusy ? "Analisi AI in corso…" : "Analizza il testo con AI (facoltativo)"}
          </button>
          {aiNotice && <p role="status" style={{ color: "#596579", fontSize: 13 }}>{aiNotice}</p>}
        </section>
      )}
      {candidates.length > 0 && (
        <section style={{ marginTop: 18, borderTop: "1px solid #e5e7eb", paddingTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>Dati individuati automaticamente</h3>
          <p style={{ color: "#596579", fontSize: 13 }}>Controlla e correggi i valori. Nessun dato viene confermato automaticamente. Solo dopo la conferma puoi salvarli nell’archivio locale del dispositivo.</p>
          <p style={{ fontWeight: 700 }}>Confermati: {candidates.filter(row => row.confirmed).length} / {candidates.length}</p>
          <button type="button" onClick={() => setCandidates(rows => rows.map(row => row.ambiguous ? row : ({ ...row, confirmed: true })))} style={{ padding: "8px 12px", border: "1px solid #176b43", borderRadius: 8, background: "#edf8f1", color: "#175c37", marginBottom: 12 }}>
            Conferma tutti i dati visibili
          </button>
          <button type="button" disabled={!documentKey || !candidates.some(row => row.confirmed)} onClick={saveConfirmedDataLocally} style={{ padding: "8px 12px", border: "1px solid #176b43", borderRadius: 8, background: "#edf8f1", color: "#175c37", margin: "0 0 12px 0" }}>Salva dati confermati su questo dispositivo</button>
          <button type="button" disabled={!candidates.some(row => row.confirmed)} onClick={downloadConfirmedData} style={{ padding: "8px 12px", border: "1px solid #cbd2dc", borderRadius: 8, background: "white", margin: "0 0 12px 8px" }}>
            Esporta dati confermati (JSON)
          </button>
          {Object.entries(candidateGroups).map(([group, rows]) => (
            <div key={group} style={{ marginBottom: 14 }}>
              <h4 style={{ marginBottom: 8 }}>{group === "turni" ? "Righe turno" : "Voci cedolino"} ({rows.length})</h4>
              <div style={{ display: "grid", gap: 8 }}>
                {rows.map((row, index) => (
                  <article key={group + index} style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: 10, background: "#fbfcfe" }}>
                    {row.type === "shift" ? (
                      <>
                        <strong>{row.restDay ? "Riposo indicato" : "Turno"}</strong>
                        <label style={{ display: "grid", gap: 4, marginTop: 8 }}>Data
                          <input type="date" value={row.date || ""} onChange={event => setCandidates(items => items.map(item => item.id === row.id ? { ...item, date: event.target.value || null, ambiguous: !event.target.value } : item))} style={{ padding: 8, border: "1px solid #cbd2dc", borderRadius: 7 }} />
                        </label>
                        {row.shifts.map((shift, shiftIndex) => (
                          <div key={shiftIndex} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                            <label>Inizio <input type="time" value={shift.start} onChange={event => setCandidates(items => items.map(item => item.id === row.id ? { ...item, shifts: item.shifts.map((s, i) => i === shiftIndex ? { ...s, start: event.target.value } : s) } : item))} /></label>
                            <label>Fine <input type="time" value={shift.end} onChange={event => setCandidates(items => items.map(item => item.id === row.id ? { ...item, shifts: item.shifts.map((s, i) => i === shiftIndex ? { ...s, end: event.target.value } : s) } : item))} /></label>
                          </div>
                        ))}
                      </>
                    ) : (
                      <>
                        <strong>{row.fieldKey.replaceAll("_", " ")}</strong>
                        <label style={{ display: "grid", gap: 4, marginTop: 8 }}>Valore rilevato / corretto
                          <input value={row.value ?? ""} placeholder="Inserisci il valore corretto" onChange={event => setCandidates(items => items.map(item => item.id === row.id ? { ...item, value: event.target.value, ambiguous: !event.target.value.trim() } : item))} style={{ padding: 8, border: "1px solid #cbd2dc", borderRadius: 7 }} />
                        </label>
                        {row.alternatives.length > 1 && <small>Alternative rilevate: {row.alternatives.join(", ")}</small>}
                      </>
                    )}
                    <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, fontWeight: 700 }}>
                      <input type="checkbox" checked={row.confirmed} disabled={row.type === "shift" ? (!row.date || (!row.restDay && (row.shifts.length === 0 || row.shifts.some(shift => !shift.start || !shift.end)))) : !String(row.value ?? "").trim()} onChange={event => setCandidates(items => items.map(item => item.id === row.id ? { ...item, confirmed: event.target.checked } : item))} />
                      Dato controllato e confermato
                    </label>
                    <small style={{ display: "block", color: row.ambiguous ? "#9a3412" : "#596579", marginTop: 5 }}>Pagina {row.pageNumber} · {row.ambiguous ? "Richiede correzione" : "Candidato estratto"}</small>
                    <small style={{ display: "block", color: "#697586", marginTop: 4 }}>{row.extractionSource === "ai-cloud-text" ? "Suggerimento AI · " : ""}{row.sourceExcerpt}</small>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
      {(comparisonShifts.length > 0 || comparisonPayroll.length > 0) && (
        <section aria-live="polite" style={{ marginTop: 18, border: "1px solid #d5dce5", borderRadius: 10, padding: 14 }}>
          <h3 style={{ marginTop: 0 }}>Confronto ore turni / cedolino</h3>
          {payrollPeriods.length > 1 && (
            <label style={{ display: "grid", gap: 6, maxWidth: 260, marginBottom: 12 }}>
              Mese del cedolino da confrontare
              <select value={effectivePayrollPeriod} onChange={event => setSelectedPayrollPeriod(event.target.value)} style={{ padding: 9, border: "1px solid #cbd2dc", borderRadius: 8 }}>
                {payrollPeriods.map(period => <option key={period} value={period}>{period}</option>)}
              </select>
            </label>
          )}
          {comparison.status === "incomplete" || comparison.status === "mismatch" ? (
            <p style={{ marginBottom: 0, color: "#7a4b00" }}>{comparison.reason}</p>
          ) : (
            <>
              <p>Ore dai turni confermati: <strong>{comparison.scheduledHours.toFixed(2)}</strong></p>
              <p>Ore ordinarie + straordinarie dichiarate nel cedolino: <strong>{comparison.paidHours.toFixed(2)}</strong></p>
              <p style={{ marginBottom: 0, fontWeight: 700, color: comparison.status === "aligned" ? "#176b43" : "#b42318" }}>
                {comparison.status === "aligned"
                  ? "Totale ore allineato entro la tolleranza di 0,02 ore."
                  : "Differenza rilevata: " + (comparison.differenceHours > 0 ? "+" : "") + comparison.differenceHours.toFixed(2) + " ore (turni meno cedolino)."}
              </p>
              <small>È un confronto del totale: non assegna automaticamente le ore a notte, domenica, festività o straordinario.</small>
            </>
          )}
        </section>
      )}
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
              <summary style={{ cursor: "pointer", fontWeight: 700 }}>Pagina {page.pageNumber} — {page.text.length} caratteri{page.source === "ocr-locale" ? " · OCR locale" : ""}</summary>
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
