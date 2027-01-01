// Lettore documentale locale per Turni GPG: PDF.js + Tesseract.js, senza API o upload dei documenti.
import { normalizeOcrWords, addNormalizedOcrCoordinates, normalizePdfTextItems } from "./src/core/privacy/ocr-layout.mjs";
const PDFJS_VERSION = "4.10.38";
const TESS_VERSION = "5.1.1";
const PDFJS_CDN = "https://cdn.jsdelivr.net/npm/pdfjs-dist@" + PDFJS_VERSION + "/build/";
const PDFJS_CDN_FALLBACKS = [PDFJS_CDN, "https://unpkg.com/pdfjs-dist@" + PDFJS_VERSION + "/build/"];
const TESS_CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@" + TESS_VERSION + "/dist/";
const TESS_CDN_FALLBACKS = [TESS_CDN, "https://unpkg.com/tesseract.js@" + TESS_VERSION + "/dist/"];
const TESS_CORE_CDNS = [
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@" + TESS_VERSION + "/",
  "https://unpkg.com/tesseract.js-core@" + TESS_VERSION + "/"
];
let pdfjsPromise, tesseractPromise, activeTesseractCdn = TESS_CDN, activeTesseractCoreCdn = TESS_CORE_CDNS[0];

async function importWithFallback(bases, asset, importer) {
  const failures = [];
  for (const base of bases) {
    try {
      return { module: await importer(base + asset), base };
    } catch (error) {
      failures.push(base + ": " + (error?.message || error));
    }
  }
  throw new Error("Impossibile caricare " + asset + " dai server disponibili. " + failures.join(" | "));
}
function normalizeTesseractModule(module) {
  const createWorker = module?.createWorker ||
    module?.default?.createWorker ||
    (typeof module?.default === "function" ? module.default : null);
  if (typeof createWorker !== "function") {
    throw new Error("Il modulo OCR è stato caricato, ma non espone una funzione createWorker valida.");
  }
  return { ...module, createWorker };
}
async function findAvailableAsset(bases, asset, fetcher = fetch) {
  const failures = [];
  for (const base of bases) {
    const url = base + asset;
    try {
      const response = await fetcher(url, {
        method: "GET",
        mode: "cors",
        cache: "no-store",
        headers: { Range: "bytes=0-0" }
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      if (response.body && typeof response.body.cancel === "function") await response.body.cancel();
      return url;
    } catch (error) {
      failures.push(url + ": " + (error?.message || error));
    }
  }
  throw new Error("Impossibile raggiungere " + asset + " dai server disponibili. " + failures.join(" | "));
}
async function loadPdfJs() {
  if (!pdfjsPromise) pdfjsPromise = (async () => {
    const loaded = await importWithFallback(PDFJS_CDN_FALLBACKS, "pdf.min.mjs", url => import(url));
    loaded.module.GlobalWorkerOptions.workerSrc = await findAvailableAsset(
      [loaded.base, ...PDFJS_CDN_FALLBACKS.filter(base => base !== loaded.base)],
      "pdf.worker.min.mjs"
    );
    return loaded.module;
  })().catch(error => { pdfjsPromise = null; throw error; });
  return pdfjsPromise;
}
async function loadTesseract() {
  if (!tesseractPromise) tesseractPromise = (async () => {
    const loaded = await importWithFallback(TESS_CDN_FALLBACKS, "tesseract.esm.min.js", url => import(url));
    activeTesseractCdn = loaded.base;
    const index = TESS_CDN_FALLBACKS.indexOf(loaded.base);
    activeTesseractCoreCdn = TESS_CORE_CDNS[index >= 0 ? index : 0];
    return normalizeTesseractModule(loaded.module);
  })().catch(error => { tesseractPromise = null; throw error; });
  return tesseractPromise;
}

async function createTesseractWorkerWithFallback(createWorker, status) {
  const preferred = TESS_CDN_FALLBACKS.indexOf(activeTesseractCdn);
  const order = TESS_CDN_FALLBACKS.map((_, index) => index)
    .sort((a, b) => (a === preferred ? -1 : b === preferred ? 1 : a - b));
  const failures = [];
  for (const index of order) {
    try {
      return await createWorker("ita", 1, {
        workerPath: TESS_CDN_FALLBACKS[index] + "worker.min.js",
        corePath: TESS_CORE_CDNS[index] + "tesseract-core.wasm.js",
        langPath: "https://tessdata.projectnaptha.com/4.0.0",
        logger: message => {
          if (status && message && message.status === "recognizing text") {
            status.textContent = "OCR locale in corso: " + Math.round((message.progress || 0) * 100) + "%…";
          }
        }
      });
    } catch (error) {
      failures.push(TESS_CDN_FALLBACKS[index] + ": " + (error?.message || error));
    }
  }
  throw new Error("Impossibile avviare OCR dai server disponibili. " + failures.join(" | "));
}
// Zucchetti Securpol: alcuni font esportano il separatore tra parole come una "s" minuscola (es. TOTALEsCOMPETENZE). Normalizzalo solo tra lettere maiuscole.
const cleanText = value => String(value || "").replace(/\u00a0/g, " ").replace(/(?<=[A-Z])s(?=[A-Z])/g, " ").replace(/[\t ]+/g, " ").trim();
function textItemsToLines(items, pageRotation = 0, forceHorizontal = false) {
  const normalizedRotation = ((Number(pageRotation) || 0) % 360 + 360) % 360;
  const pageIsRotated = normalizedRotation === 90 || normalizedRotation === 270;
  const source = (items || []).filter(item => cleanText(item.str));
  const verticalItems = source.filter(item => {
    const t = item.transform || [];
    return Math.abs(Number(t[1] || 0)) > Math.abs(Number(t[0] || 0));
  });
  // Alcuni PDF AFP ruotati hanno item PDF.js con matrice di orientamento neutra.
  // In quel caso il solo transform[1] non rileva la colonna verticale: la deduciamo
  // dalla geometria reale, verificando che data e almeno due frammenti non-data
  // condividano la stessa X ma abbiano baseline Y differenti.
  const dateItemPattern = /\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/;
  const dateItems = source.filter(item => dateItemPattern.test(cleanText(item.str)));
  const dateXs = dateItems.map(item => Number(item.transform?.[4] || 0)).sort((a,b)=>a-b);
  const dateGaps = dateXs.slice(1).map((x,i)=>x-dateXs[i]).filter(x=>x>0).sort((a,b)=>a-b);
  const columnReach = dateGaps.length ? Math.min(72, dateGaps[Math.floor(dateGaps.length/2)] * 0.48) : 18;
  // La matrice PDF.js può essere neutra anche quando la pagina è impaginata
  // per colonne. I frammenti della stessa giornata non sempre condividono
  // la X esatta della data: riconosciamo la colonna tramite l'ancora più vicina.
  const verticalGeometryEvidence = dateItems.some(anchor => {
    const ax = Number(anchor.transform?.[4] || 0), ay = Number(anchor.transform?.[5] || 0);
    const aligned = source.filter(other => other !== anchor &&
      !dateItemPattern.test(cleanText(other.str)) &&
      Math.abs(Number(other.transform?.[4] || 0) - ax) <= columnReach &&
      Math.abs(Number(other.transform?.[5] || 0) - ay) > 2.4 &&
      dateItems.every(candidate => Math.abs(Number(other.transform?.[4] || 0) - ax) <=
        Math.abs(Number(other.transform?.[4] || 0) - Number(candidate.transform?.[4] || 0)) + 0.01)
    );
    return new Set(aligned.map(other=>Math.round(Number(other.transform?.[5] || 0)/3))).size >= 2;
  });
  const vertical = !forceHorizontal && (pageIsRotated || verticalItems.length > source.length / 2 || verticalGeometryEvidence);
  const rows = [];
  for (const item of source) {
    const value = cleanText(item.str);
    const x = Number(item.transform?.[4] || 0), y = Number(item.transform?.[5] || 0);
    const axis = vertical ? x : y;
    // Nei PDF Securpol ruotati PDF.js può restituire data, giorno e testo della stessa fascia con baseline X leggermente diverse.
    // 9 pt unisce i frammenti della stessa riga, ma lascia separate le due postazioni (distanza tipica 12 pt).
    const rowTolerance = vertical ? 9 : 2.4;
    let row = rows.find(entry => Math.abs(entry.axis - axis) < rowTolerance);
    if (!row) { row = { axis, x, y, items: [] }; rows.push(row); }
    row.items.push({ x, y, value });
  }
  if (vertical) {
    // Nei prospetti Securpol ogni giornata occupa una fascia X e può contenere
    // due colonne distinte (una per ciascuna postazione). La data è un'ancora
    // della giornata, non l'inizio della sola colonna immediatamente vicina.
    const weekdayPattern = /\b(lun|mar|mer|gi[o0]|ven|sab|dom)(?:edì|edi|ato|enica)?\b/i;
    // Usa il periodo stampato nel PDF come vincolo: una data valida nel
    // periodo è un'ancora anche quando PDF.js separa o perde il weekday.
    // Questo evita di scartare giornate come il riposo dell'08/12.
    const pagePeriod = findPeriod(source.map(item => cleanText(item.str)).join(" "));
    const anchors = rows.map(row => {
      const rowText = row.items.map(item => item.value).join(" ");
      const match = rowText.match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/i);
      if (!match) return null;
      const hasWeekday = weekdayPattern.test(rowText) || rows.some(other =>
        other !== row &&
        Math.abs(other.axis - row.axis) <= 18 &&
        other.items.some(item => weekdayPattern.test(item.value))
      );
      const year = Number(match[3]) < 100 ? 2000 + Number(match[3]) : Number(match[3]);
      const date = year * 10000 + Number(match[2]) * 100 + Number(match[1]);
      const iso = year + "-" + String(Number(match[2])).padStart(2,"0") + "-" + String(Number(match[1])).padStart(2,"0");
      const inPeriod = !!pagePeriod?.start && iso >= pagePeriod.start && iso <= (pagePeriod.end || pagePeriod.start);
      // Senza periodo manteniamo la prudenza del controllo weekday.
      if (!hasWeekday && !inPeriod) return null;
      return { x: row.axis, date, label: match[0] };
    }).filter(Boolean).sort((a,b) => a.x-b.x);
    if (anchors.length >= 2) {
      const gaps = anchors.slice(1).map((a,i) => a.x-anchors[i].x).filter(n=>n>0).sort((a,b)=>a-b);
      const tolerance = gaps.length ? Math.min(32, gaps[Math.floor(gaps.length/2)] * 0.72) : 18;
      const datedRows = [];
      for (const row of rows) {
        const nearest = anchors.reduce((best,a) =>
          !best || Math.abs(a.x-row.axis)<Math.abs(best.x-row.axis) ? a : best, null);
        // Il verso dell'asse Y cambia tra PDF AFP: in alcuni file la data
        // ha la coordinata minore, in altri la maggiore. Usa la data come
        // ancora e ordina i frammenti dal giorno verso orari e postazione.
        const dateItem = row.items.find(item => dateItemPattern.test(item.value));
        const minY = Math.min(...row.items.map(item => item.y));
        const maxY = Math.max(...row.items.map(item => item.y));
        const dateFirst = dateItem ? dateItem.y <= (minY + maxY) / 2 : false;
        const line = row.items.sort((a,b)=>dateFirst ? a.y-b.y : b.y-a.y)
          .map(item=>item.value).join(" ").replace(/\s+/g," ").trim();
        if (!line || !nearest) continue;
        const distance = Math.abs(nearest.x-row.axis);
        const isRest = /\b(?:RIPOSO|TURNO\s+DI\s+RIPOSO)\b/i.test(line);
        // Nei PDF Securpol la postazione può essere disallineata rispetto
        // alla X della data, come accade alle causali di riposo. Non scartiamo
        // i frammenti di servizio solo perché superano la tolleranza stretta:
        // li associamo all'ancora più vicina entro una fascia massima prudente.
        // La fascia è limitata a 72 pt per non trascinare intestazioni lontane.
        if (distance > 72) continue;
        const hasDate = /\b\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}\b/.test(line);
        datedRows.push({ date: nearest.date, x: row.axis,
          line: !hasDate && distance > tolerance
            ? (anchors.find(a=>a.date===nearest.date)?.label || "") + " " + line
            : line
        });      }
      // Prima la riga-ancora della data (distanza zero), poi i frammenti
      // della stessa colonna. Un frammento disallineato prima della data
      // aprirebbe un blocco separato che verrebbe azzerato dalla data seguente.
      datedRows.sort((a,b)=>a.date-b.date ||
        Math.abs(a.x-(anchors.find(anchor=>anchor.date===a.date)?.x ?? a.x)) -
        Math.abs(b.x-(anchors.find(anchor=>anchor.date===b.date)?.x ?? b.x)) ||
        b.x-a.x);
      // Prefix the explicit date only once per day. Repeating it on every
      // vertical OCR fragment makes parseShifts start a fresh block for each
      // row (times, service type, facility and post), losing the post label.
      const emittedDates = new Set();
      return datedRows.map(row => {
        const hasDate = /\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/.test(row.line);
        if (hasDate) emittedDates.add(row.date);
        else if (!emittedDates.has(row.date)) {
          emittedDates.add(row.date);
          return anchors.find(a=>a.date===row.date)?.label + " " + row.line;
        }
        return row.line;
      });
    }
  }
  rows.sort((a,b) => vertical ? a.axis-b.axis : b.axis-a.axis);
  return rows.map(row =>
    row.items.sort((a,b) => vertical ? b.y-a.y : a.x-b.x)
      .map(item=>item.value).join(" ").replace(/\s+/g," ").trim()
  ).filter(Boolean);
}
async function recognizeImageDetailed(source, status) {
  const { createWorker } = await loadTesseract();
  status && (status.textContent = "Scansione locale: caricamento riconoscimento italiano…");
  const worker = await createTesseractWorkerWithFallback(createWorker, status);
  try {
    const result = await worker.recognize(source);
    const data = result.data || {};
    return {
      text: String(data.text || ""),
      words: Array.isArray(data.words) ? data.words : [],
      imageWidth: Number(data.imageWidth || data.width || source.width || 0),
      imageHeight: Number(data.imageHeight || data.height || source.height || 0)
    };
  } finally {
    await worker.terminate();
  }
}
async function recognizeImage(source, status) {
  return (await recognizeImageDetailed(source, status)).text;
}
function createOcrLayoutPage(ocrResult, pageNumber, metadata = {}) {
  const width = Number(ocrResult?.imageWidth);
  const height = Number(ocrResult?.imageHeight);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) return null;
  const pixelWords = normalizeOcrWords(ocrResult.words, width, height);
  if (!pixelWords.length) return null;
  const words = addNormalizedOcrCoordinates(pixelWords, width, height);
  if (!words.length) return null;
  return {
    pageNumber,
    coordinateSpace: "rendered-image-pixels",
    normalizedCoordinateSpace: "page-fraction-0-to-1",
    imageWidth: width,
    imageHeight: height,
    viewport: metadata.viewport || null,
    rotation: Number(metadata.rotation || 0),
    words
  };
}
function hasUsablePdfText(text) {
  const markers = /(?:\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|PROGRAMMA|ORDINE DI SERVIZIO|MESE RETRIBUITO|PERIODO\s+DI\s+(?:RIFERIMENTO|RETRIBUZIONE)|ELEMENTI\s+DELLA\s+RETRIBUZIONE|VOCI\s+VARIABILI\s+DEL\s+MESE|PAGA\s+BASE|P\.?\s*B\.?\s*T\.?\s*C\.?|IMPONIBILE\s+IRPEF|TOTALE\s+COMPETENZE|TOTALE\s+TRATTENUTE|ORE\s+CCNL|CODICE\s+CNEL)/i;
  return String(text || "").replace(/\s/g, "").length >= 35 && markers.test(text);
}
async function extractDocumentText(file, status, kind = "s") {
  const name = String(file.name || "").toLowerCase();
  const isPdf = file.type === "application/pdf" || name.endsWith(".pdf");
  if (!isPdf) {
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type || "") && !/\.(jpe?g|png|webp)$/i.test(name)) {
      throw new Error("Formato non supportato: scegli un PDF, JPG, PNG o WEBP.");
    }
    let detailed;
    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(file);
      try {
        detailed = await recognizeImageDetailed(bitmap, status);
      } finally {
        bitmap.close?.();
      }
    } else {
      // Fallback compatibile: la lettura resta disponibile anche senza ImageBitmap,
      // ma in questo browser non vengono promesse coordinate immagine.
      detailed = { text: await recognizeImage(file, status), words: [], imageWidth: 0, imageHeight: 0 };
    }
    const text = detailed.text;
    if (text.trim().length < 8) throw new Error("Non riesco a leggere il testo dell'immagine. Prova con una scansione più nitida.");
    const ocrLayout = createOcrLayoutPage(detailed, 1);
    return { text, pages: 1, source: "OCR locale", ...(ocrLayout ? { ocrLayoutPages: [ocrLayout] } : {}) };
  }
  if (file.size > 25 * 1024 * 1024) throw new Error("PDF troppo grande: limite di 25 MB.");
  status && (status.textContent = "Apertura PDF sul dispositivo…");
  const pdfjs = await loadPdfJs();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  if (!pdf.numPages) throw new Error("Il PDF non contiene pagine.");
  if (pdf.numPages > 20) throw new Error("Il PDF contiene più di 20 pagine. Dividilo in documenti più piccoli.");
  const textPages = [];
  const rawTextPages = [];
  const pdfPages = [];
  const pdfTextLayoutPages = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    status && (status.textContent = "Lettura locale PDF: pagina " + pageNumber + " di " + pdf.numPages + "…");
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const geometryViewport = page.getViewport({ scale: 1.7 });
    const textLayout = normalizePdfTextItems(content.items || [], geometryViewport, pageNumber);
    if (textLayout) pdfTextLayoutPages.push(textLayout);
    if (kind === "p") pdfPages.push({ items: content.items || [], rotate: page.rotate || 0 });
    // Conserva l'ordine originale degli item PDF.js per il fallback dei prospetti AFP verticali.
    if (kind === "s") rawTextPages.push((content.items || []).map(item => cleanText(item.str)).filter(Boolean).join("\n"));
    textPages.push(textItemsToLines(content.items, page.rotate, kind === "p").join("\n"));
  }
  let text = textPages.join("\n\n");
  const payrollTextMarkers = /(?:\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|PROGRAMMA|ORDINE DI SERVIZIO|MESE RETRIBUITO|PERIODO\s+DI\s+(?:RIFERIMENTO|RETRIBUZIONE)|ELEMENTI\s+DELLA\s+RETRIBUZIONE|VOCI\s+VARIABILI\s+DEL\s+MESE|PAGA\s+BASE|P\.?\s*B\.?\s*T\.?\s*C\.?|IMPONIBILE\s+IRPEF|TOTALE\s+COMPETENZE|TOTALE\s+TRATTENUTE|ORE\s+CCNL|CODICE\s+CNEL)/i;
  if (text.replace(/\s/g,"").length >= 35 && payrollTextMarkers.test(text)) return { text, rawText: rawTextPages.join("\n\n"), pageTexts: textPages, pages: pdf.numPages, source: "PDF testuale", ...(pdfTextLayoutPages.length ? { pdfTextLayoutPages } : {}), ...(kind === "p" ? { pdfPages } : {}) };
  status && (status.textContent = "PDF scansionato: avvio OCR italiano sul dispositivo…");
  const ocrPages = [];
  const ocrLayoutPages = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    status && (status.textContent = "OCR locale: pagina " + pageNumber + " di " + pdf.numPages + "…");
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1.7 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext("2d", { alpha: false });
    await page.render({ canvasContext: context, viewport }).promise;
    try {
      const detailed = await recognizeImageDetailed(canvas, status);
      ocrPages.push(detailed.text);
      const layout = createOcrLayoutPage(detailed, pageNumber, {
        viewport: { width: viewport.width, height: viewport.height, scale: 1.7 },
        rotation: page.rotate || 0
      });
      if (layout) ocrLayoutPages.push(layout);
    } finally {
      canvas.width = 0; canvas.height = 0;
    }
  }
  text = ocrPages.join("\n\n");
  if (text.replace(/\s/g,"").length < 20) throw new Error("OCR completato ma non è stato riconosciuto testo sufficiente. Usa una scansione più nitida.");
  return { text, pageTexts: ocrPages, pages: pdf.numPages, source: "OCR locale", ...(ocrLayoutPages.length ? { ocrLayoutPages } : {}), ...(kind === "p" ? { pdfPages } : {}) };
}
const MONTHS = {gennaio:1,febbraio:2,marzo:3,aprile:4,maggio:5,giugno:6,luglio:7,agosto:8,settembre:9,ottobre:10,novembre:11,dicembre:12};
const DAY_NAMES = "lunedì|lunedi|lun|martedì|martedi|mar|mercoledì|mercoledi|mer|giovedì|giovedi|gio|venerdì|venerdi|ven|sabato|sab|domenica|dom";
function isoDate(day, month, year) {
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return "";
  return year + "-" + String(month).padStart(2,"0") + "-" + String(day).padStart(2,"0");
}
function findPeriod(text) {
  const m = String(text).match(/(?:DAL|PERIODO\s*:)\s*(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\s*(?:AL|[-–])\s*(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/i);
  if (!m) return null;
  const year = n => Number(n) < 100 ? 2000 + Number(n) : Number(n);
  return { start: isoDate(+m[1],+m[2],year(m[3])), end: isoDate(+m[4],+m[5],year(m[6])) };
}
function dateForDay(day, period) {
  if (!period?.start) return "";
  const start = new Date(period.start + "T12:00:00"), end = new Date((period.end || period.start) + "T12:00:00");
  const candidates = [];
  for (let y = start.getFullYear(); y <= end.getFullYear(); y++) for (let m = 1; m <= 12; m++) {
    const value = isoDate(day,m,y);
    if (!value) continue;
    const d = new Date(value + "T12:00:00");
    if (d >= start && d <= end) candidates.push(value);
  }
  return candidates[0] || "";
}
function parseExplicitDate(value) {
  const m = String(value).match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
  if (!m) return "";
  const year = +m[3] < 100 ? 2000 + +m[3] : +m[3];
  return isoDate(+m[1],+m[2],year);
}
function normalizeTime(value) {
  const m = String(value || "").match(/^(\d{1,2})[.:,](\d{2})$/);
  if (!m || +m[1] > 23 || +m[2] > 59) return "";
  return String(+m[1]).padStart(2,"0") + ":" + m[2];
}
function parseShifts(text) {
  const lines = String(text || "").split(/\r?\n/).map(cleanText).filter(Boolean);
  const period = findPeriod(text);
  // Prima ricompone tutti i frammenti appartenenti alla stessa giornata.
  // Nei PDF Securpol ruotati l'OCR può restituire 18,00 e 6,00 su righe
  // distinte, seguite da descrizione servizio/postazione su altre righe.
  const dayBlocks = [];
  let current = null;
  for (const line of lines) {
    // Il periodo stampato nell’intestazione non è una giornata di servizio.
    // Interrompiamo il blocco all’inizio del piè di pagina, così
    // firma e diciture amministrative non contaminano l’ultima postazione.
    if (/^\(?\s*(?:SERVIZI\s+PER\s+DIPENDENTE|PER\s+RICEVUTA|FIRMA|TIMBRO)\b/i.test(line)) {
      current = null;
      continue;
    }
    const explicit = !/^PERIODO\b/i.test(line) && line.match(/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})\s*(?:(?:lun|mar|mer|gio|ven|sab|dom)[a-zì]*)?/i);
    const dayRow = !explicit && line.match(new RegExp("^\\s*(\\d{1,2})\\s+(?:" + DAY_NAMES + ")\\s*(.*)$","i"));
    let date = "";
    let rest = line;
    if (explicit) {
      date = parseExplicitDate(explicit[1]);
      rest = line.slice(explicit[0].length).trim();
    } else if (dayRow) {
      date = dateForDay(+dayRow[1], period);
      rest = dayRow[2];
    }
    if (date) {
      current = { date, parts: [] };
      dayBlocks.push(current);
      if (rest) current.parts.push(rest);
    } else if (current) {
      current.parts.push(line);
    }
  }

  const result = [];
  for (const block of dayBlocks) {
    const targetDate = block.date;
    const rest = cleanText(block.parts.join(" "));
    if (!rest) continue;
    // Le causali di assenza sono registrate come giornate senza orari né postazione.
    if (/\bFERIE\b/i.test(rest)) {
      result.push({ date: targetDate, type: "ferie", post: "", start_time: "", end_time: "", hours: 0 });
      continue;
    }
    if (/\bPERMESS(?:O|I)\b/i.test(rest)) {
      result.push({ date: targetDate, type: "permesso", post: "", start_time: "", end_time: "", hours: 0 });
      continue;
    }
    if (/\b(riposo|rip\.?)\b/i.test(rest) && !/\d{1,2}[.:,]\d{2}/.test(rest)) {
      result.push({ date: targetDate, type: /compensativo|recupero/i.test(rest) ? "riposo_compensativo" : "riposo", post: "", start_time: "", end_time: "", hours: 0 });
      continue;
    }
    const times = [...rest.matchAll(/(\d{1,2}[.:,]\d{2})\s+(\d{1,2}[.:,]\d{2})/g)];
    if (!times.length) continue;
    for (let i=0;i<times.length;i++) {
      const match = times[i], start = normalizeTime(match[1]), end = normalizeTime(match[2]);
      if (!start || !end || start === end) continue;
      const after = rest.slice(match.index + match[0].length);
      const next = times[i+1];
      let post = next ? rest.slice(match.index + match[0].length, next.index) : after;
      post = post.replace(/\b(?:ore\s*)?\d{1,3}[,.]\d{2}\s*$/i,"").replace(/^[-–\s]+|[-–\s]+$/g,"").trim();
      post = post.replace(/\bVIGILANZA\s+FISSA\b/gi,"").replace(/A\.?O\.?U\.?C\.?\s*POLICLINICO(\s+DI)?\s+BARI/gi,"").replace(/\s+/g," ").trim();
      if (!post) continue;
      const a = +start.slice(0,2)*60 + +start.slice(3), b = +end.slice(0,2)*60 + +end.slice(3);
      const hours = Math.round(((b > a ? b-a : 1440-a+b)/60)*100)/100;
      if (hours <= 0 || hours > 24) continue;
      result.push({ date: targetDate, type: "turno", post: post.slice(0,120), start_time: start, end_time: end, hours });
    }
  }
  const seen = new Set();
  return result.filter(item => {
    if (!item.date) return false;
    const key = [item.date,item.type,item.start_time,item.end_time,item.post.toLowerCase()].join("|");
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}
function money(value) {
  const s = String(value || "").replace(/\s/g,"");
  if (!s) return null;
  const normalized = s.includes(",") ? s.replace(/\./g,"").replace(",",".") : s;
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n*100)/100 : null;
}
function parsePayrollLeaveFromPdfPages(pdfPages) {
  const leave = {
    ferie: { opening: null, maturate: null, godute: null, residue: null, unit: null },
    permessi: { opening: null, maturate: null, godute: null, residue: null, unit: null }
  };
  let found = false;
  const inferLeaveUnit = value => { const source=String(value||""); const days=/\b(?:GG|GIORNI?)\b/i.test(source); const hours=/\b(?:ORE|HH)\b/i.test(source); // Nel riquadro RATEI l’unità GG appartiene al saldo ferie: non va sovrascritta da ORE di altre voci vicine.
    if(days)return "giorni"; if(hours)return "ore"; return null; };
  const amountPattern = /(?<![\w/])(?:\d{1,3}(?:\.\d{3})*|\d+),\d{2,5}(?!\w)/g;
  for (const page of Array.isArray(pdfPages) ? pdfPages : []) {
    if ([90, 270].includes(((Number(page.rotate) || 0) % 360 + 360) % 360)) continue;
    const rows = [];
    for (const item of (page.items || [])) {
      const value = cleanText(item?.str);
      if (!value) continue;
      const x = Number(item.transform?.[4] || 0);
      const y = Number(item.transform?.[5] || 0);
      let row = rows.find(candidate => Math.abs(candidate.y - y) < 2.8);
      if (!row) { row = { y, items: [] }; rows.push(row); }
      row.items.push({ x, y, value });
    }
    for (const row of rows) {
      row.items.sort((a, b) => a.x - b.x);
      row.text = row.items.map(item => item.value).join(" ").replace(/\s+/g, " ").trim();
    }
    // Layout Zucchetti/G4: le celle sono allineate sotto le intestazioni
    // FERIE A.P./MAT./GOD./RES. e PERMESSI A.P./MAT./GOD./RES.
    const g4Header = rows.find(row =>
      /\bFERIE\b/i.test(row.text) && /\bPERMESSI\b/i.test(row.text) &&
      /\bA\.?P\.?\b/i.test(row.text) && /\bMAT\./i.test(row.text) &&
      /\bGOD\./i.test(row.text) && /\bRES\./i.test(row.text)
    );
    if (g4Header) {
      const starts = { ferie: [], permessi: [] };
      for (const item of g4Header.items) {
        if (/^FERIE(?:\s|$)/i.test(item.value)) starts.ferie.push(item.x);
        if (/^PERMESSI(?:\s|$)/i.test(item.value)) starts.permessi.push(item.x);
      }
      starts.ferie.sort((a,b)=>a-b);
      starts.permessi.sort((a,b)=>a-b);
      const dataRow = rows
        .filter(row => Math.abs(row.y - g4Header.y) >= 4 && Math.abs(row.y - g4Header.y) <= 20 &&
          row.items.some(item => [...item.value.matchAll(amountPattern)].length))
        .sort((a,b)=>Math.abs(a.y-g4Header.y)-Math.abs(b.y-g4Header.y))[0];
      if (dataRow && starts.ferie.length >= 4 && starts.permessi.length >= 4) {
        for (const item of dataRow.items) {
          const matches = [...item.value.matchAll(amountPattern)];
          if (!matches.length) continue;
          const amount = money(matches[0][0]);
          if (amount === null) continue;
          const group = starts.ferie.some(x => Math.abs(item.x-x) <= 35) ? "ferie"
            : starts.permessi.some(x => Math.abs(item.x-x) <= 35) ? "permessi" : null;
          if (!group) continue;
          const groupStarts = starts[group];
          const index = groupStarts.reduce((best, x, i) =>
            Math.abs(item.x-x) < Math.abs(item.x-groupStarts[best]) ? i : best, 0);
          const field = ({0:"opening",1:"maturate",2:"godute",3:"residue"})[index];
          const nearbyUnitText=rows.filter(candidate=>Math.abs(candidate.y-g4Header.y)<=36).map(candidate=>candidate.text).join(" ");
          leave[group].unit = leave[group].unit || inferLeaveUnit(g4Header.text + " " + dataRow.text + " " + nearbyUnitText);
          if (field) { leave[group][field] = amount; found = true; }
        }
      }
    }
    // Layout Zucchetti/Securpol: una riga "Ferie" sotto Residuo AP,
    // Maturato, Goduto e Saldo.
    const ferieHeader = rows.find(row =>
      /\bRESIDUO\b/i.test(row.text) && /\bMATURATO\b/i.test(row.text) &&
      /\bGODUTO\b/i.test(row.text) && /\bSALDO\b/i.test(row.text)
    );
    if (ferieHeader) {
      const headings = ferieHeader.items.filter(item =>
        /^(?:RESIDUO|MATURATO|GODUTO|SALDO)$/i.test(item.value)
      );
      const dataRow = rows.find(row =>
        Math.abs(row.y - ferieHeader.y) >= 4 && Math.abs(row.y - ferieHeader.y) <= 20 &&
        /\bFERIE\b/i.test(row.text) &&
        row.items.some(item => [...item.value.matchAll(amountPattern)].length >= 1)
      );
      if (dataRow && headings.length >= 4) {
        for (const item of dataRow.items) {
          const match = item.value.match(amountPattern);
          if (!match) continue;
          const amount = money(match[0]);
          if (amount === null) continue;
          const nearest = headings.reduce((best, heading) =>
            Math.abs(item.x-heading.x) < Math.abs(item.x-best.x) ? heading : best, headings[0]);
          const distance = Math.abs(item.x-nearest.x);
          if (distance > 24) continue;
          const field = ({RESIDUO:"opening",MATURATO:"maturate",GODUTO:"godute",SALDO:"residue"})[nearest.value.toUpperCase()];
          const nearbyUnitText=rows.filter(candidate=>Math.abs(candidate.y-ferieHeader.y)<=36).map(candidate=>candidate.text).join(" ");
          leave.ferie.unit = leave.ferie.unit || inferLeaveUnit(ferieHeader.text + " " + dataRow.text + " " + nearbyUnitText);
          if (field) { leave.ferie[field] = amount; found = true; }
        }
      }
    }
  }
  return found ? leave : null;
}
function parsePayrollLeaveFromText(text) {
  const source = String(text || "");
  const unit = /\b(?:GG|GIORNI?)\b/i.test(source) ? "giorni" : /\b(?:ORE|HH)\b/i.test(source) ? "ore" : null;
  const amount = "(?:\\d{1,3}(?:\\.\\d{3})*|\\d+),\\d{2,5}";
  const labels = [
    ["ferie","opening",/FERIE\s+A\.?\s*P\.?/i],
    ["ferie","maturate",/FERIE\s+MAT\.?/i],
    ["ferie","godute",/FERIE\s+GOD\.?/i],
    ["ferie","residue",/FERIE\s+RES\.?/i],
    ["permessi","opening",/PERMESSI\s+A\.?\s*P\.?/i],
    ["permessi","maturate",/PERMESSI\s+MAT\.?/i],
    ["permessi","godute",/PERMESSI\s+GOD\.?/i],
    ["permessi","residue",/PERMESSI\s+RES\.?/i]
  ];
  const hits = labels.map(([group,field,pattern]) => {
    const match = pattern.exec(source);
    return match ? {group,field,index:match.index,end:match.index+match[0].length} : null;
  }).filter(Boolean).sort((a,b)=>a.index-b.index);
  if (hits.length >= 2) {
    const result = {
      ferie: {opening:null,maturate:null,godute:null,residue:null,unit},
      permessi: {opening:null,maturate:null,godute:null,residue:null,unit}
    };
    let found = false;
    for (let i=0;i<hits.length;i++) {
      const hit=hits[i];
      const tail=source.slice(hit.end,hits[i+1]?.index ?? Math.min(source.length,hit.end+80));
      const match=tail.match(new RegExp("^\\s*(?:" + amount + ")"));
      if (!match) continue;
      const value=money(match[0]);
      if (value===null) continue;
      result[hit.group][hit.field]=value;
      found=true;
    }
    const inlineCount = ["ferie","permessi"].reduce((sum,group) =>
      sum + ["opening","maturate","godute","residue"].filter(field => result[group][field] !== null).length, 0);
    // Se il PDF ha messo tutte le intestazioni prima della riga numerica,
    // l'ultimo titolo può catturare per errore il primo numero del prospetto.
    if (inlineCount >= 2) return result;
    // Alcuni estrattori PDF restituiscono prima tutta la riga delle intestazioni
    // e poi la riga numerica: in questo caso associamo i valori nello stesso ordine.
    const trailing = source.slice(hits[hits.length-1].end);
    const amounts = [...trailing.matchAll(new RegExp(amount, "g"))].slice(0, hits.length);
    if (amounts.length >= 4) {
      for (let i=0;i<Math.min(amounts.length,hits.length);i++) {
        const value=money(amounts[i][0]);
        if (value!==null) result[hits[i].group][hits[i].field]=value;
      }
      return result;
    }
  }
  // Fallback Securpol: riga unica "Ferie" seguita da AP, maturato, goduto e saldo.
  const match = source.match(new RegExp("\\bFerie\\s+(" + amount + ")\\s+(" + amount + ")\\s+(" + amount + ")\\s+(" + amount + ")", "i"));
  if (!match) return null;
  return {
    ferie: { opening: money(match[1]), maturate: money(match[2]), godute: money(match[3]), residue: money(match[4]), unit },
    permessi: { opening: null, maturate: null, godute: null, residue: null, unit }
  };
}
function parsePayrollAttendanceFromText(text, authoritativePayrollMonth = "") {
  const raw = String(text || "");
  const lines = raw.split(/\r?\n/).map(cleanText).filter(Boolean);
  const monthYearRx = /\b(GENNAIO|FEBBRAIO|MARZO|APRILE|MAGGIO|GIUGNO|LUGLIO|AGOSTO|SETTEMBRE|OTTOBRE|NOVEMBRE|DICEMBRE)\s+(20\d{2})\b/i;
  // Il primo anno del PDF può appartenere a una data anagrafica o a un testo OCR
  // estraneo allo statino. Ricaviamo mese e anno dalla stessa intestazione.
  const headerLine = lines.find(line => /STATINO|PRESENZE/i.test(line) && monthYearRx.test(line));
  const periodMatch = (headerLine || lines.find(line => monthYearRx.test(line)) || "").match(monthYearRx);
  let month = periodMatch ? periodMatch[1].toLowerCase() : "";
  let year = periodMatch ? Number(periodMatch[2]) : 0;
  // Il periodo del cedolino, letto dall'intero documento, è la fonte autorevole
  // quando il mese coincide: corregge l'anno OCR errato nello statino.
  const payrollMatch = String(authoritativePayrollMonth || "").match(/\b(GENNAIO|FEBBRAIO|MARZO|APRILE|MAGGIO|GIUGNO|LUGLIO|AGOSTO|SETTEMBRE|OTTOBRE|NOVEMBRE|DICEMBRE)\s+(20\d{2})\b/i);
  if (payrollMatch && (!month || month === payrollMatch[1].toLowerCase())) {
    month = payrollMatch[1].toLowerCase();
    year = Number(payrollMatch[2]);
  }
  if (!month || !year || !MONTHS[month]) return null;
  const monthNumber = MONTHS[month];
  const toHours = value => {
    const m = String(value || "").match(/^(\d{1,3}),(\d{2})$/);
    if (!m || Number(m[2]) > 59) return null;
    return Math.round((Number(m[1]) * 60 + Number(m[2])) / 60 * 100) / 100;
  };
  const totals = { ordinary: null, ferie: null, straordinario: null, straordinario_feriale: null, straordinario_festivo: null };
  const totalPatterns = [
    ["ordinary", /ORE\s+ORDINARIE\s+(\d{1,3},\d{2})\s*HM/i],
    ["ferie", /FE\s+FERIE\s+(\d{1,3},\d{2})\s*HM/i],
    ["straordinario_feriale", /ST\s+STRAORDINARIO\s+(\d{1,3},\d{2})\s*HM/i],
    ["straordinario_festivo", /SH\s+STRAORD\.?\s*FEST(?:IVO)?\.?\s+(\d{1,3},\d{2})\s*HM/i]
  ];
  for (const [key, pattern] of totalPatterns) {
    const m = raw.match(pattern);
    if (m) totals[key] = toHours(m[1]);
  }
  const overtimeTotals = [totals.straordinario_feriale, totals.straordinario_festivo]
    .filter(value => value !== null);
  if (overtimeTotals.length) totals.straordinario = Math.round(overtimeTotals.reduce((sum, value) => sum + value, 0) * 100) / 100;
  const days = [];
  for (const line of lines) {
    const row = line.match(/^\s*(LU|MA|ME|GI|VE|SA|DO)\s+(\d{1,2})\b(.*)$/i);
    if (!row) continue;
    const day = Number(row[2]);
    const date = new Date(year, monthNumber - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== monthNumber - 1 || date.getDate() !== day) continue;
    const rest = row[3] || "";
    const values = [...rest.matchAll(/\b(\d{1,3},\d{2})\b/g)].map(m => toHours(m[1])).filter(v => v !== null);
    // Keep paid leave, unpaid absence, ordinary hours and overtime as separate evidence.
    const hasFerie = /\bFE\b/i.test(rest);
    const hasOvertime = /\b(?:ST|SH)\b/i.test(rest);
    const hasPaidLeave = /\b(?:PE|ROL|PERMESSO|PERMESSI)\b/i.test(rest);
    const hasUnpaid = /\b(?:ANR|ASSENZA NON RETRIBUITA|ASPETTATIVA NON RETRIBUITA)\b/i.test(rest);
    const ordinary = hasFerie || hasPaidLeave || hasUnpaid || !values.length || (hasOvertime && values.length < 2) ? null : values[0];
    const overtime = hasOvertime ? (values.length >= 2 ? values[1] : (values[0] ?? null)) : null;
    const ferieHours = hasFerie ? (values[0] ?? null) : null;
    const paidLeaveHours = hasPaidLeave ? (values[0] ?? null) : null;
    const unpaidHours = hasUnpaid && values.length ? values[0] : null;
    const unpaidDays = hasUnpaid && !values.length ? 1 : null;
    const codes = [...rest.matchAll(/\b(FE|ST|SH|PE|PR|ROL|MAL|MALATTIA|PERM|ANR|RIPOSO|RIP|SMONTO|FESTIVITA|FESTIVO)\b/gi)].map(m => m[1].toUpperCase());
    days.push({
      date: year + "-" + String(monthNumber).padStart(2, "0") + "-" + String(day).padStart(2, "0"),
      weekday: row[1].toUpperCase(),
      ordinary_hours: ordinary,
      overtime_hours: overtime,
      ferie_hours: ferieHours,
      ...(paidLeaveHours !== null ? { paid_leave_hours: paidLeaveHours } : {}),
      ...(unpaidDays !== null ? { unpaidDays } : {}),
      ...(unpaidHours !== null ? { unpaidHours } : {}),
      codes: [...new Set(codes)],
      status: values.length || codes.length ? "presenza o causale registrata" : "nessuna presenza o causale indicata"
    });
  }
  if (!days.length && Object.values(totals).every(v => v === null)) return null;
  return { period: month.toUpperCase() + " " + year, totals, days };
}
function parsePayroll(text, pdfPages = [], attendanceText = "") {
  // PDF.js può accodare la riga successiva subito dopo il simbolo euro, senza newline.
  // Se il nuovo codice voce è attaccato all’importo precedente, separiamo le due righe
  // prima del parser: evita di perdere voci come RIPOSI NON GODUTI e contaminare la voce precedente.
  const separatedText = String(text || "").replace(/€\s*(?=(?:\*{1,2}\s*)?(?:[A-Z]{1,3}\d{1,6}|\d{1,6})\s+)/gi, "€\n");
  const lines = separatedText.split(/\r?\n/).map(cleanText).filter(Boolean);
  const raw = lines.join("\n"), flat = raw.replace(/\s+/g," ");
  const profile = {};
  const cnel = flat.match(/(?:Codice\s+)?CNEL\s+([A-Z0-9]+)/i); if (cnel) profile.cnel = cnel[1].toUpperCase(); const employer=flat.match(/\b(SECURPOL(?:\s+SPA)?|G4\s+VIGILANZA(?:\s+S\.?P\.?A\.?)?)\b/i); if(employer) profile.company=/^G4/i.test(employer[1])?"G4 VIGILANZA":"SECURPOL"; const payrollMonth=flat.match(/\b(GENNAIO|FEBBRAIO|MARZO|APRILE|MAGGIO|GIUGNO|LUGLIO|AGOSTO|SETTEMBRE|OTTOBRE|NOVEMBRE|DICEMBRE)\s+(20\d{2})\b/i); if(payrollMonth) profile.payroll_month=payrollMonth[1].toUpperCase()+" "+payrollMonth[2]; const role = flat.match(/\b(PORTIERE\s+PRIVATO|GUARDIA\s+PART\.?\s*GIUR\.?|GUARDIA\s+PARTICOLARE\s+GIURATA|GPG|OPERATORE\s+FIDUCIARIO)(?=\s|$|[.,])/i); if (role) profile.role = role[1].toUpperCase();
  const level = flat.match(/\b[A-F]\s+([1-7])\s+\d{2,3},\d{2}\b/i) || flat.match(/\bLIVELLO\s+([1-7])\b/i); if (level) profile.level = level[1];
  const section = flat.match(/\b(VIGILANZA\s+PRIVATA|SERVIZI\s+FIDUCIARI|SERVIZI\s+DI\s+SICUREZZA)\b/i); if (section) profile.section = section[1];
  const parseProfileDate = value => {
    const match = String(value || "").match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
    if (!match) return null;
    const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
      ? year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0") : null;
  };
  const hireDateMatch = flat.match(/\b(?:DATA\s+DI\s+)?ASSUNZIONE\b[^0-9]{0,40}(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/i);
  const endDateMatch = flat.match(/\b(?:DATA\s+DI\s+)?CESSAZIONE\b[^0-9]{0,40}(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/i);
  if (hireDateMatch) profile.employmentStartDate = parseProfileDate(hireDateMatch[1]);
  if (endDateMatch) profile.employmentEndDate = parseProfileDate(endDateMatch[1]);
  const values = {}, evidence = {};
  const amount = "(\\d{1,3}(?:\\.\\d{3})*,\\d{2,5}|\\d+,\\d{2,5})";
  const setValue = (key, regex) => { const m = flat.match(regex); if (m) { const n = money(m[1]); if (n !== null) { values[key]=n; evidence[key]=m[0].slice(0,180); } } };
  setValue("paga_base", new RegExp("\\bPAGA\\s+BASE\\s*[:€]?\\s*" + amount,"i"));
  setValue("scatti", new RegExp("\\bSCATTI(?:\\s+(?:DI\\s+)?ANZ(?:IANITA)?)?\\s*[:€]?\\s*" + amount,"i"));
  // Layout G4 Zucchetti: P.B.T.C. è la paga base tabellare; gli scatti sono esposti separatamente come SCATTI ANZ.
  if (values.paga_base === undefined) {
    const g4Base = flat.match(new RegExp("\\bP\\.?\\s*B\\.?\\s*T\\.?\\s*C\\.?\\s*[:€]?\\s*" + amount, "i"));
    if (g4Base) { values.paga_base = money(g4Base[1]); evidence.paga_base = "P.B.T.C. · " + g4Base[1]; }
  }
  if (values.scatti === undefined) {
    const g4Scatti = flat.match(new RegExp("\\bSCATTI\\s+ANZ(?:IANITA)?\\.?\\s*[:€]?\\s*" + amount, "i"));
    if (g4Scatti) { values.scatti = money(g4Scatti[1]); evidence.scatti = "Scatti anzianità · " + g4Scatti[1]; }
  }
  setValue("ore_mensili", /ORE\s+CCNL[\s\S]{0,220}?\b((?:1\d{2}|2[0-4]\d),\d{2})\b/i);
  const payrollItems = [];
  const pdfLeave = parsePayrollLeaveFromPdfPages(pdfPages);
  const textLeave = parsePayrollLeaveFromText(text);
  const leave = pdfLeave || textLeave ? Object.fromEntries(["ferie","permessi"].map(kind => {
    const pdf = pdfLeave?.[kind] || {};
    const parsed = textLeave?.[kind] || {};
    const merged = Object.fromEntries(["opening","maturate","godute","residue","unit"].map(field => [
      field, field === "unit" && parsed[field] === "giorni" ? "giorni" : (pdf[field] !== null && pdf[field] !== undefined && pdf[field] !== "" ? pdf[field] : parsed[field] ?? null)
    ]));
    return [kind, merged];
  })) : null;
  const attendance=parsePayrollAttendanceFromText(attendanceText, profile.payroll_month || "");
  const moneyRx = /(?<![\w/])(?:\d{1,3}(?:\.\d{3})*|\d+),\d{2,5}(?!\w)/g;

  const baseHeader = lines.findIndex(line => /PAGA\s+BASE/i.test(line) && /SCATTI/i.test(line));
  // The flat-text recognizers above are more precise when both labels and values
  // are on the same row. Do not let the multi-row fallback overwrite them with
  // amounts from the following payroll-item rows (e.g. the overtime unit rate).
  if (baseHeader >= 0 && values.paga_base === undefined && values.scatti === undefined) {
    const nearby = lines.slice(baseHeader + 1, baseHeader + 5).join(" ");
    const baseAmounts = [...nearby.matchAll(moneyRx)].map(x => x[0]);
    if (baseAmounts.length >= 2) {
      values.paga_base = money(baseAmounts[0]);
      values.scatti = money(baseAmounts[1]);
      evidence.paga_base = "Paga base · " + baseAmounts[0];
      evidence.scatti = "Scatti · " + baseAmounts[1];
    }
  }
  const deduction = /tratten|rata\s+add(?:iz|\.)|addiz(?:ionale)?\.?|add\.\s*(?:com|reg|prov)|provinc(?:iale)?|irpef|contribut|\bcontr\b|\bcigs\b|\bFIS\b|cessione|sindacal|imposta|pignor|prestito|ritenut|acconto|buoni\s+pasto|sgravio|defiscalizz/i;
  const competence = /lavoro\s+ordinario|retribuzione|ferie|permess|rol\b|lav\.?\s*(?:domen|straor|not|fest)|straor|straord|domen|fest|magg|notturn|nott\.?|ind(?:ennit|\.?\s*lav)|piant(?:onato|\.?\s*fisso)|quattordicesima|tredicesima|riposo|premio|somma|increm|assog|trasfert|reperibil|rimborso|riposi|sesto\s+giorno|malattia/i;
  // Una voce Zucchetti può essere spezzata su più righe: codice/descrizione,
  // poi "Competenze" o "Trattenute" e importo sulla riga successiva.
  // Ricomponiamo soltanto le continuazioni riconoscibili, senza inglobare la voce seguente.
  const codeRow = /^\s*(?:\*\s*){0,2}((?:[A-Z]{1,3}\d{1,6})|(?:\d{1,6}))\s+(.+)$/i;
  const continuations = [];
  for (let i = 0; i < lines.length; i++) {
    const row = lines[i].match(codeRow);
    if (!row) continue;
    const sourceLine = i + 1;
    const parts = [row[2]];
    for (let j = i + 1; j < lines.length && !codeRow.test(lines[j]); j++) {
      const next = cleanText(lines[j]);
      moneyRx.lastIndex = 0;
      const continuationHasMoney = moneyRx.test(next);
      moneyRx.lastIndex = 0;
      if (/^(?:[-–—]\s*)?(?:COMPETENZE|TRATTENUTE|VALORE\s+BUONI\s+PASTO)\b/i.test(next) &&
          continuationHasMoney) {
        parts.push(next);
        i = j;
      } else {
        moneyRx.lastIndex = 0;
        // PDF.js può isolare anche il solo importo/valore nella riga seguente.
        if (/^(?:[-–—]\s*)?(?:€\s*)?\d{1,3}(?:\.\d{3})*,\d{2,5}\s*€?$/i.test(next)) {
          parts.push(next);
          i = j;
        } else if (/^(?:ORE|GG|HM)\b/i.test(next)) {
          parts.push(next);
          i = j;
        } else break;
      }
    }
    continuations.push({ code: row[1], text: parts.join(" "), source_line: sourceLine });
  }
  for (const row of continuations) {
    const amounts = [...row.text.matchAll(moneyRx)].map(m=>({value:money(m[0]),raw:m[0],index:m.index}));
    if (!amounts.length) continue;
    let label = cleanText(row.text.slice(0,amounts[0].index))
      .replace(/\s*[-–—]\s*(?:COMPETENZE|TRATTENUTE)\s*$/i, "")
      .replace(/\s+/g, " ").slice(0,120);
    if (!label || /^IMP\./i.test(label) || /DATI\s+STATISTICI/i.test(label)) continue;
    // Voci a carico azienda o importi figurativi non sono trattenute personali.
    if (/C\s*\/\s*(?:DITTA|AZIE)|C\/AZIE|COASCO\s*\(FIG\.\)|FONDO\s+ASSISTENZA\s+SANITARIA/i.test(label)) continue;
    const last = amounts[amounts.length-1].value;
    if (last === null) continue;
    const item = {
      code: row.code, label, withholding: null, competence: null, benefit: null,
      tax_base: null, tax_deduction: null, adjustment: null,
      source_line: row.source_line ?? null, original_text: row.text.slice(0,2000),
      evidence: row.text.slice(0,240)
    };
    // La posizione dell'unità GG identifica l'ordine delle colonne anche
    // quando l'intestazione aziendale non è stata riconosciuta:
    // G4: quantità · GG · tariffa · totale; Securpol: tariffa · quantità · GG · totale.
    const printedUnitMatch = row.text.match(/\b(ORE|ORE\s+LAVORATE|GG|GIORNI?|MESE|HH)\b/i);
    const printedUnit = printedUnitMatch?.[1]?.toUpperCase() || null;
    const printedRate = row.text.match(/(\d{1,3}(?:\.\d{3})*,\d{2,5})\s*%/);
    if (printedRate && amounts.length >= 3) {
      item.base = amounts[0].raw;
      item.rate = printedRate[1] + "%";
    } else if (printedUnit && amounts.length >= 3 &&
      amounts[0].index < printedUnitMatch.index && printedUnitMatch.index < amounts[1].index) {
      item.quantity = amounts[0].raw;
      item.base = amounts[1].raw;
      item.unit = printedUnit;
    } else if (printedUnit && amounts.length >= 3 &&
      amounts[1].index < printedUnitMatch.index) {
      item.base = amounts[0].raw;
      item.quantity = amounts[1].raw;
      item.unit = printedUnit;
    } else if (/^G4\s+VIGILANZA/i.test(profile.company || "") && amounts.length >= 3) {
      item.quantity = amounts[0].raw;
      item.base = amounts[1].raw;
      if (printedUnit) item.unit = printedUnit;
    }
    // Imponibili e IRPEF lorda sono basi/valori fiscali informativi, non trattenute nette.
    if (/\birpef\s+lorda\b|\bimponibile\s+(?:irpef|magg\s*\/\s*ind)\b/i.test(label)) {
      item.tax_base = last;
      payrollItems.push(item);
      continue;
    }
    // Le detrazioni fiscali restano separate dalle ritenute effettive.
    // Sgravi e defiscalizzazioni sono agevolazioni, non trattenute da sommare.
    if (/\bdetrazion|sgravio|defiscalizz/i.test(label)) {
      item.tax_deduction = last;
      payrollItems.push(item);
      continue;
    }
    // L'arrotondamento viene conservato senza sommarlo alle trattenute.
    if (/\barrotond/i.test(label)) {
      item.adjustment = last;
      payrollItems.push(item);
      continue;
    }
    // I buoni pasto sono un valore separato, non una trattenuta personale.
    if (/\bbuon[oi]\s+pasto\b/i.test(label) || String(row.code).replace(/^0+/, "") === "7995") item.benefit = Math.abs(last);
    else if (deduction.test(label)) item.withholding = last;
    else if (competence.test(label)) item.competence = last;
    else continue;
    payrollItems.push(item);
  }
  const summaryRules = [
    { label: "TOTALE LORDO", regex: /TOTALE\s+LORDO/i, pick: "first", kind: "competence", span: 300, stop: /IMP\.\s*T\.S\./i },
    { label: "TOTALE CONTRIBUTI SOCIALI", regex: /TOTALE\s+CONTRIBUTI\s+SOCIALI/i, pick: "last", kind: "withholding", span: 300, stop: /IMP\.\s*T\.S\./i },
    { label: "NETTO BUSTA", regex: /NETTO\s+BUSTA(?:\s+ATTUALE)?/i, pick: "last", kind: "competence", span: 120, stop: /FERIE\s+A\.P\./i },
    { label: "TOTALE COMPETENZE", regex: /TOTALE\s+COMPETENZE/i, pick: "first", kind: "competence", span: 70 },
    { label: "ARROTONDAMENTO", regex: /\bARROTONDAMENTO\b/i, pick: "first", kind: "adjustment", span: 70 },
    { label: "TOTALE TRATTENUTE IRPEF T.S.", regex: /TOTALE\s+TRATTENUTE\s+IRPEF\s+T\.?\s*S\.?/i, pick: "last", kind: "withholding", span: 100, stop: /IMP\.\s*T\.S\.\s*ARR/i },
    { label: "TOTALE TRATTENUTE IRPEF", regex: /TOTALE\s+TRATTENUTE\s+IRPEF(?!\s+T\.?\s*S\.?)\b/i, pick: "last", kind: "withholding", span: 120, stop: /ACCONTO|TOTALE\s+TRATTENUTE(?!\s+IRPEF)/i },
    { label: "TOTALE TRATTENUTE", regex: /TOTALE\s+TRATTENUTE(?!\s+IRPEF)\b/i, pick: "last", kind: "withholding", span: 120, stop: /ARROTONDAMENTO|IRPEF\s+ERARIO|NETTO/i },
    { label: "NETTO DEL MESE", regex: /NETTO\s+DEL\s+MESE/i, pick: "first", kind: "competence", span: 70 }
  ];
  for (const rule of summaryRules) {
    const m = rule.regex.exec(flat);
    if (!m) continue;
    let tail = flat.slice(m.index + m[0].length, m.index + m[0].length + rule.span);
    if (rule.stop) { const stop = rule.stop.exec(tail); if (stop) tail = tail.slice(0, stop.index); }
    const amounts = [...tail.matchAll(moneyRx)].map(x => money(x[0])).filter(x => x !== null);
    const value = rule.pick === "first" ? amounts[0] : amounts[amounts.length - 1];
    if (value !== undefined) payrollItems.push({ code: "", label: rule.label, withholding: rule.kind === "withholding" ? value : null, competence: rule.kind === "competence" ? value : null, adjustment: rule.kind === "adjustment" ? value : null, evidence: (m[0] + " " + tail).slice(0,180) });
  }
  // Preferisce i totali ufficiali ricavati dalla stessa riga PDF (coordinate PDF.js)
  // quando il testo appiattito separa etichetta e importo o li concatena ad altre voci.
  const geometricSummaryLabels = [
    { label: "TOTALE LORDO", pattern: /\bTOTALE\s+LORDO\b/i, kind: "competence" },
    { label: "TOTALE COMPETENZE", pattern: /\bTOTALE\s+COMPETENZE\b/i, kind: "competence" },
    { label: "TOTALE CONTRIBUTI SOCIALI", pattern: /\bTOTALE\s+CONTRIBUTI\s+SOCIALI\b/i, kind: "withholding" },
    { label: "TOTALE TRATTENUTE", pattern: /\bTOTALE\s+TRATTENUTE\b(?!\s+IRPEF)/i, kind: "withholding" },
    { label: "NETTO BUSTA", pattern: /\bNETTO\s+BUSTA(?:\s+ATTUALE)?\b/i, kind: "competence" },
    { label: "NETTO DEL MESE", pattern: /\bNETTO\s+DEL\s+MESE\b/i, kind: "competence" }
  ];
  const geometricSummaries = [];
  const summaryMoneyRx = /(?<![\w/])(?:\d{1,3}(?:\.\d{3})*|\d+),\d{2,5}(?!\w)/g;
  for (const page of Array.isArray(pdfPages) ? pdfPages : []) {
    if ([90, 270].includes(((Number(page.rotate) || 0) % 360 + 360) % 360)) continue;
    const rows = [];
    for (const item of (page.items || [])) {
      const value = cleanText(item?.str);
      if (!value) continue;
      const x = Number(item.transform?.[4] || 0), y = Number(item.transform?.[5] || 0);
      let row = rows.find(candidate => Math.abs(candidate.y - y) < 2.8);
      if (!row) { row = { y, items: [] }; rows.push(row); }
      row.items.push({ x, value });
    }
    for (const row of rows) {
      row.items.sort((a,b)=>a.x-b.x);
      row.text = row.items.map(item=>item.value).join(" ").replace(/\s+/g," ").trim();
      const found = [];
      for (const rule of geometricSummaryLabels) {
        const match = rule.pattern.exec(row.text);
        if (!match) continue;
        let offset = 0, labelX = null;
        for (const item of row.items) {
          const itemStart = offset, itemEnd = offset + item.value.length;
          if (labelX === null && match.index < itemEnd && match.index + match[0].length > itemStart) labelX = item.x;
          offset = itemEnd + 1;
        }
        if (labelX !== null) found.push({rule,labelX,matchEnd:match.index+match[0].length});
      }
      if (!found.length) continue;
      found.sort((a,b)=>a.labelX-b.labelX);
      for (let i=0;i<found.length;i++) {
        const entry=found[i], rightBoundary=found[i+1]?.labelX ?? Infinity;
        // First inspect the same visual row: many Zucchetti exports place
        // the summary amount beside its label, not underneath it.
        const sameRowTail = row.text.slice(entry.matchEnd);
        const sameRowAmounts = [...sameRowTail.matchAll(summaryMoneyRx)]
          .map(found => ({ value: money(found[0]), x: entry.labelX }))
          .filter(found => found.value !== null);
        let chosen = sameRowAmounts.length === 1 ? sameRowAmounts[0] : null;
        // If the amount is printed on the following baseline, associate it by
        // column and proximity. Keep the match unique: ambiguity stays missing.
        const below = rows.filter(candidate => candidate.y < row.y - 1.5 && row.y - candidate.y <= 36)
          .sort((a,b) => Math.abs((row.y-a.y)-8) - Math.abs((row.y-b.y)-8));
        if (!chosen) for (const candidate of below) {
          const amounts = [];
          for (const item of candidate.items) {
            if (item.x < entry.labelX - 8 || item.x >= rightBoundary - 1) continue;
            for (const found of item.value.matchAll(summaryMoneyRx)) {
              const value = money(found[0]);
              if (value !== null) amounts.push({ value, x: item.x });
            }
          }
          if (amounts.length === 1) { chosen = amounts[0]; break; }
          if (amounts.length > 1) break;
        }
        if (!chosen) continue;
        geometricSummaries.push({
          code:"",label:entry.rule.label,
          withholding:entry.rule.kind==="withholding"?chosen.value:null,
          competence:entry.rule.kind==="competence"?chosen.value:null,
          evidence:row.text+" → "+chosen.value.toFixed(2)
        });
      }
    }
  }
  if (geometricSummaries.length) {
    const byLabel=new Map();
    for (const item of geometricSummaries) if (!byLabel.has(item.label)) byLabel.set(item.label,item);
    const geometricLabels=new Set(byLabel.keys());
    for (let i=payrollItems.length-1;i>=0;i--) if (geometricLabels.has(payrollItems[i].label)) payrollItems.splice(i,1);
    payrollItems.push(...byLabel.values());
  }
  const seen = new Set();
  const unique = payrollItems.filter(item=>{const key=[item.code,item.label,item.withholding,item.competence].join("|");if(seen.has(key))return false;seen.add(key);return true;});
  const localTaxes = unique
    .filter(item => /addiz|add\.?\s*(?:com|reg|prov)|provinc|IRPEF|IMPOSTA\s+LOCALE|sgravio|defiscalizz/i.test(item.label || ""))
    .map(item => ({
      code: item.code || "",
      label: item.label,
      amount: item.tax_deduction ?? item.withholding ?? item.tax_base ?? item.competence ?? null,
      kind: /sgravio|defiscalizz/i.test(item.label) ? "agevolazione_fiscale" : /regionale/i.test(item.label) ? "regionale" : /comunale/i.test(item.label) ? "comunale" : /provinc/i.test(item.label) ? "provinciale" : /irpef/i.test(item.label) ? "irpef" : "altra",
      period: /\bA\.?P\.?\b/i.test(item.label) ? "anno precedente" : /acconto/i.test(item.label) ? "acconto" : /saldo/i.test(item.label) ? "saldo" : "non specificato",
      evidence: item.evidence || ""
    }));
  // Completa i totali quando il PDF separa etichetta e importo su righe adiacenti.
  // Accetta solo una cifra monetaria non ambigua sulla stessa riga o nelle due righe successive.
  const summaryLabelRules = [
    { key: "grossCompetence", pattern: /\b(?:TOTALE\s+COMPETENZE(?:\s+DEL\s+MESE)?|TOTALE\s+LORDO(?:\s+DEL\s+MESE)?)\b/i, field: "competence", label: "TOTALE COMPETENZE" },
    { key: "totalWithholding", pattern: /\bTOTALE\s+TRATTENUTE\b(?!\s*(?:IRPEF|FISCALI|PREVIDENZIALI))/i, field: "withholding", label: "TOTALE TRATTENUTE" },
    { key: "netPay", pattern: /\b(?:NETTO\s+(?:DEL\s+MESE|BUSTA(?:\s+ATTUALE)?|A\s+PAGARE)|TOTALE\s+NETTO)\b/i, field: "competence", label: "NETTO DEL MESE" },
    // Zucchetti può stampare l'arrotondamento come "ARROTONDAMENTO NETTO DEL MESE",
    // con importo e netto effettivo sulle due righe successive.
    { key: "rounding", pattern: /\bARROTONDAMENTO(?:\s+NETTO)?(?:\s+DEL\s+MESE)?\b/i, field: "adjustment", label: "ARROTONDAMENTO" }
  ];
  const roundingForNet = unique.find(item => /^ARROTONDAMENTO$/i.test(item.label))?.adjustment ?? null;
  const amountFromSummaryRows = (startIndex, matchEnd, key) => {
    for (let offset = 0; offset <= 2; offset++) {
      const rowText = String(lines[startIndex + offset] || "");
      const candidateText = offset === 0 ? rowText.slice(matchEnd) : rowText;
      const amounts = [...candidateText.matchAll(moneyRx)].map(found => money(found[0])).filter(value => value !== null);
      if (amounts.length === 1) {
        // Nei cedolini Zucchetti l'arrotondamento può precedere il netto,
        // anche sulla stessa riga dell'etichetta NETTO DEL MESE.
        if (key === "netPay" && (
          roundingForNet !== null && amounts[0] === roundingForNet ||
          /\bARROTONDAMENTO\b/i.test(String(lines[startIndex] || "")) && offset === 1
        )) continue;
        return amounts[0];
      }
      if (amounts.length > 1 || /\b(?:TOTALE|NETTO|COMPETENZE|TRATTENUTE)\b/i.test(rowText) && offset > 0) break;
    }
    return null;
  };
  const extractedSummary = {};
  for (let i = 0; i < lines.length; i++) {
    for (const rule of summaryLabelRules) {
      if (extractedSummary[rule.key] !== undefined) continue;
      const match = rule.pattern.exec(lines[i]);
      if (!match) continue;
      const amountValue = amountFromSummaryRows(i, match.index + match[0].length, rule.key);
      if (amountValue !== null) extractedSummary[rule.key] = amountValue;
    }
  }
  const summary = {
    grossCompetence: extractedSummary.grossCompetence ?? unique.find(item => /^(?:TOTALE COMPETENZE|TOTALE LORDO)$/i.test(item.label))?.competence ?? null,
    totalWithholding: extractedSummary.totalWithholding ?? unique.find(item => /^TOTALE TRATTENUTE$/i.test(item.label))?.withholding ?? null,
    netPay: extractedSummary.netPay ?? unique.find(item => /^(?:NETTO DEL MESE|NETTO BUSTA(?: ATTUALE)?)$/i.test(item.label))?.competence ?? null,
    rounding: extractedSummary.rounding ?? unique.find(item => /^ARROTONDAMENTO$/i.test(item.label))?.adjustment ?? null
  };
  return { values, evidence, profile, summary, leave, attendance, local_taxes: localTaxes, payroll_items: unique, warnings: unique.length ? [] : ["Non sono state riconosciute voci economiche strutturate: il documento potrebbe richiedere OCR o un layout non ancora supportato."] };
}
export async function readLocalDocument(file, kind, status) {
  if (!(file instanceof Blob) || !file.size) throw new Error("Documento vuoto o non valido.");
  const extracted = await extractDocumentText(file,status,kind);
  status && (status.textContent = "Testo estratto localmente: riconoscimento dei campi…");
  if (kind === "s") {
    let shifts = parseShifts(extracted.text);
    let extractionMode = "geometria PDF";
    // Confronta sempre anche l'ordine originale PDF.js: la ricostruzione
    // geometrica può produrre alcuni turni ma perdere riposi o postazioni.
    // Preferiamo il risultato che contiene più giornate complete, evitando
    // di fermarci a un'importazione parziale.
    if (extracted.rawText) {
      const rawShifts = parseShifts(extracted.rawText);
      if (rawShifts.length > shifts.length) {
        shifts = rawShifts;
        extractionMode = "ordine originale PDF";
      }
    }
    shifts = classifyGpgRestDays(shifts);
    if (!shifts.length) throw new Error("Non ho riconosciuto turni completi con data, orario e postazione. Nessun dato è stato modificato.");
    return { shifts, warnings: [], source: extracted.source + " · " + extractionMode, pageCount: extracted.pages, ...(extracted.ocrLayoutPages ? { ocrLayoutPages: extracted.ocrLayoutPages } : {}), ...(extracted.pdfTextLayoutPages ? { pdfTextLayoutPages: extracted.pdfTextLayoutPages } : {}) };
  }
  const payroll = parsePayroll(extracted.text, extracted.pdfPages || [], extracted.text);
  if (!payroll.payroll_items.length && !Object.keys(payroll.values).length) {
    throw new Error("Non ho riconosciuto voci retributive nel cedolino. Nessun dato è stato modificato.");
  }
  return { ...payroll, source: extracted.source, pageCount: extracted.pages, ...(extracted.ocrLayoutPages ? { ocrLayoutPages: extracted.ocrLayoutPages } : {}), ...(extracted.pdfTextLayoutPages ? { pdfTextLayoutPages: extracted.pdfTextLayoutPages } : {}) };
}
export const __test = { importWithFallback, findAvailableAsset, normalizeTesseractModule, createTesseractWorkerWithFallback, createOcrLayoutPage, hasUsablePdfText, textItemsToLines, findPeriod, parseShifts, parsePayroll, normalizeTime, parsePayrollLeaveFromPdfPages, parsePayrollAttendanceFromText };
