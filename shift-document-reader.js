import { classifyGpgRestDays } from "./src/core/payroll/gpg-rest-cycle.mjs";
import { normalizePdfTextItems, normalizeOcrWords, addNormalizedOcrCoordinates } from "./src/core/privacy/ocr-layout.mjs";
// Lettore documentale locale per Turni GPG: PDF.js + Tesseract.js, senza API o upload dei documenti.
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
const cleanText = value => String(value || "").replace(/\u00a0/g, " ").replace(/[\t ]+/g, " ").trim();
function textItemsToLines(items, pageRotation = 0, orientationOverride = "auto") {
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
  // Alcuni PDF ricevuti via email hanno testo verticale ma rotazione pagina dichiarata 0.
  // Il lettore prova esplicitamente entrambe le direzioni oltre al rilevamento automatico.
  const vertical = orientationOverride === "vertical" ? true
    : orientationOverride === "horizontal" ? false
    : pageIsRotated || verticalItems.length > source.length / 2 || verticalGeometryEvidence;
  const rows = [];
  for (const item of source) {
    const value = cleanText(item.str);
    const x = Number(item.transform?.[4] || 0), y = Number(item.transform?.[5] || 0);
    const axis = vertical ? x : y;
    // Nei PDF Securpol ruotati PDF.js può restituire data, giorno e testo della stessa fascia con baseline X leggermente diverse.
    // Mantiene separate anche colonne di servizio ravvicinate: nei PDF Securpol
    // una seconda postazione può trovarsi a circa 9 pt dalla colonna della data.
    const rowTolerance = vertical ? 4 : 2.4;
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
        const line = row.items.sort((a,b)=>b.y-a.y).map(item=>item.value).join(" ").replace(/\s+/g," ").trim();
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
    return {
      text: String(result.data?.text || ""),
      words: Array.isArray(result.data?.words) ? result.data.words : [],
      imageWidth: Number(result.data?.imageWidth || result.data?.width || source?.width || source?.naturalWidth || 0),
      imageHeight: Number(result.data?.imageHeight || result.data?.height || source?.height || source?.naturalHeight || 0)
    };
  } finally {
    await worker.terminate();
  }
}
async function recognizeImage(source, status) {
  return (await recognizeImageDetailed(source, status)).text;
}
// Gli screenshot verticali spesso contengono una tabella orizzontale molto piccola
// nella parte alta della schermata. Ingrandiamo l'intera immagine (senza ritagliarla)
// così l'OCR vede meglio i caratteri e le coordinate restano riferite alla pagina intera.
function upscalePortraitImageForOcr(source) {
  const width = Number(source?.naturalWidth || source?.videoWidth || source?.width || 0);
  const height = Number(source?.naturalHeight || source?.videoHeight || source?.height || 0);
  if (!width || !height || height <= width * 1.08) return null;
  const scale = Math.min(2.5, 2800 / Math.max(width, height));
  if (scale <= 1.05) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d", { alpha: false });
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
// Per le immagini dei turni prova prima l'orientamento originale. Solo se non
// emergono almeno due turni completi tenta le rotazioni; il PDF segue il suo
// percorso storico e non viene coinvolto da questa funzione.
function rotateImageForOcr(source, degrees) {
  const width = Number(source?.naturalWidth || source?.videoWidth || source?.width || 0);
  const height = Number(source?.naturalHeight || source?.videoHeight || source?.height || 0);
  if (!width || !height) throw new Error("Dimensioni immagine non disponibili per la rotazione OCR.");
  const quarterTurn = degrees === 90 || degrees === 270;
  const canvas = document.createElement("canvas");
  canvas.width = quarterTurn ? height : width;
  canvas.height = quarterTurn ? width : height;
  const context = canvas.getContext("2d", { alpha: false });
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(degrees * Math.PI / 180);
  context.drawImage(source, -width / 2, -height / 2, width, height);
  return canvas;
}
function scoreRecognizedShiftText(text) {
  const shifts = parseShiftCandidates(String(text || ""));
  const complete = shifts.filter(item => item.type === "turno" && item.date &&
    item.start_time && item.end_time && item.post).length;
  return { complete, total: shifts.length };
}
async function resolveShiftOcrImageSource(source) {
  const width = Number(source?.naturalWidth || source?.videoWidth || source?.width || 0);
  const height = Number(source?.naturalHeight || source?.videoHeight || source?.height || 0);
  if (width > 0 && height > 0) return { image: source, cleanup() {} };
  if (!(source instanceof Blob)) throw new Error("Impossibile leggere le dimensioni dello screenshot caricato.");
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(source);
    try {
      if (!bitmap.width || !bitmap.height) {
        throw new Error("Impossibile determinare le dimensioni dello screenshot caricato.");
      }
      // Tesseract.js 5 legge in modo affidabile HTMLImageElement e canvas,
      // ma non tutte le build/browser Android gestiscono ImageBitmap.
      // Normalizziamo quindi lo screenshot in un canvas prima dell'OCR.
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("Impossibile preparare lo screenshot per la lettura OCR.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return {
        image: canvas,
        cleanup() { canvas.width = 0; canvas.height = 0; }
      };
    } finally {
      bitmap.close?.();
    }
  }
  const objectUrl = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = objectUrl;
    if (typeof image.decode === "function") await image.decode();
    else await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Impossibile decodificare lo screenshot caricato."));
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Impossibile determinare le dimensioni dello screenshot caricato.");
    return { image, cleanup() { URL.revokeObjectURL(objectUrl); } };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}
async function recognizeShiftImageWithOrientation(source, status) {
  const resolved = await resolveShiftOcrImageSource(source);
  try {
    return await recognizeShiftImageWithOrientationCore(resolved.image, status);
  } finally {
    resolved.cleanup();
  }
}
async function recognizeShiftImageWithOrientationCore(source, status) {
  // Prima prova l'ingrandimento solo sui veri screenshot verticali: il contenuto
  // spesso occupa una fascia ridotta della schermata. Non ritagliare evita di
  // perdere intestazione/periodo e mantiene le coordinate normalizzabili.
  const enlarged = upscalePortraitImageForOcr(source);
  let best = null, bestScore = { complete: -1, total: -1 };
  if (enlarged) {
    status && (status.textContent = "OCR turni: miglioramento immagine verticale…");
    try {
      const candidate = await recognizeImageDetailed(enlarged, status);
      const score = scoreRecognizedShiftText(candidate.text);
      if (score.complete >= 2) {
        return { ...candidate, ocrCanvas: enlarged, orientationDegrees: 0 };
      }
      best = { ...candidate, ocrCanvas: enlarged, orientationDegrees: 0 };
      bestScore = score;
    } catch (error) {
      enlarged.width = 0;
      enlarged.height = 0;
      throw error;
    }
  }
  const original = await recognizeImageDetailed(source, status);
  const originalScore = scoreRecognizedShiftText(original.text);
  if (originalScore.complete >= 2) {
    if (best?.ocrCanvas) { best.ocrCanvas.width = 0; best.ocrCanvas.height = 0; }
    return original;
  }
  if (originalScore.complete > bestScore.complete ||
      (originalScore.complete === bestScore.complete && originalScore.total > bestScore.total)) {
    if (best?.ocrCanvas) { best.ocrCanvas.width = 0; best.ocrCanvas.height = 0; }
    best = original;
    bestScore = originalScore;
  }
  if (!best) { best = original; bestScore = originalScore; }
  for (const degrees of [90, 270]) {
    status && (status.textContent = "OCR turni: controllo automatico orientamento " + degrees + "°…");
    const rotated = rotateImageForOcr(source, degrees);
    try {
      const candidate = await recognizeImageDetailed(rotated, status);
      const score = scoreRecognizedShiftText(candidate.text);
      if (score.complete > bestScore.complete ||
          (score.complete === bestScore.complete && score.total > bestScore.total)) {
        if (best.ocrCanvas) { best.ocrCanvas.width = 0; best.ocrCanvas.height = 0; }
        best = { ...candidate, ocrCanvas: rotated, orientationDegrees: degrees };
        bestScore = score;
      } else {
        rotated.width = 0;
        rotated.height = 0;
      }
    } catch (error) {
      rotated.width = 0;
      rotated.height = 0;
      if (best.ocrCanvas) { best.ocrCanvas.width = 0; best.ocrCanvas.height = 0; }
      throw error;
    }
  }
  return best;
}
function expandClippedPdfPageBoxes(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let source = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    source += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  let changed = 0;
  const repaired = source.replace(/(\d+\s+\d+\s+obj\b)([\s\S]*?)endobj/g, (whole, head, body) => {
    if (!/\/Type\s*\/Page\b/.test(body)) return whole;
    const media = body.match(/\/MediaBox\s*\[([^\]]+)\]/);
    const crop = body.match(/\/CropBox\s*\[([^\]]+)\]/);
    if (!media || !crop) return whole;
    const values = value => value.trim().split(/[\s,]+/).map(Number);
    const m = values(media[1]), c = values(crop[1]);
    if (m.length !== 4 || c.length !== 4 || [...m, ...c].some(value => !Number.isFinite(value))) return whole;
    const mediaArea = Math.abs((m[2] - m[0]) * (m[3] - m[1]));
    const cropArea = Math.abs((c[2] - c[0]) * (c[3] - c[1]));
    // Ripara solo ritagli anomali che nascondono oltre il 10% della pagina.
    // Il PDF originale resta invariato: la correzione avviene solo sui byte letti in memoria.
    if (!mediaArea || cropArea / mediaArea >= 0.9) return whole;
    changed++;
    return head + body.replace(crop[0], "/CropBox[" + media[1].trim() + "]") + "endobj";
  });
  if (!changed) return bytes;
  const output = new Uint8Array(repaired.length);
  for (let i = 0; i < repaired.length; i++) output[i] = repaired.charCodeAt(i) & 255;
  return output;
}
async function extractDocumentText(file, status, kind) {
  const name = String(file.name || "").toLowerCase();
  const isPdf = file.type === "application/pdf" || name.endsWith(".pdf");
  if (!isPdf) {
    const isHeic = /\.(heic|heif)$/i.test(name) || /image\/(heic|heif|heic-sequence|heif-sequence)/i.test(file.type || "");
    if (!isHeic && !/^image\/(jpeg|png|webp)$/i.test(file.type || "") && !/\.(jpe?g|png|webp)$/i.test(name)) {
      throw new Error("Formato non supportato: scegli un PDF, JPG, PNG, WEBP, HEIC o HEIF.");
    }
    // La conversione riguarda esclusivamente immagini HEIC/HEIF. Il ramo PDF sottostante
    // resta invariato e continua a usare la scansione PDF già presente.
    const imageSource = isHeic ? await (await import("./heic-image-decoder.js")).decodeHeicImage(file, status) : file;
    const detailed = kind === "s"
      ? await recognizeShiftImageWithOrientation(imageSource, status)
      : await recognizeImageDetailed(imageSource, status);
    const text = detailed.text;
    if (text.trim().length < 8) throw new Error("Non riesco a leggere il testo dell'immagine. Prova con una scansione più nitida.");
    const words = detailed.imageWidth > 0 && detailed.imageHeight > 0
      ? normalizeOcrWords(detailed.words, detailed.imageWidth, detailed.imageHeight) : [];
    const layout = words.length ? {
      pageNumber: 1, coordinateSpace: "rendered-image-pixels",
      normalizedCoordinateSpace: "page-fraction-0-to-1",
      imageWidth: detailed.imageWidth, imageHeight: detailed.imageHeight,
      words: addNormalizedOcrCoordinates(words, detailed.imageWidth, detailed.imageHeight)
    } : null;
    if (detailed.ocrCanvas) { detailed.ocrCanvas.width = 0; detailed.ocrCanvas.height = 0; }
    return { text, pages: 1, source: "OCR locale", ...(layout ? { ocrLayoutPages: [layout] } : {}) };
  }
  if (file.size > 25 * 1024 * 1024) throw new Error("PDF troppo grande: limite di 25 MB.");
  status && (status.textContent = "Apertura PDF sul dispositivo…");
  const pdfjs = await loadPdfJs();
  const originalBytes = new Uint8Array(await file.arrayBuffer());
  const readableBytes = expandClippedPdfPageBoxes(originalBytes);
  const pdf = await pdfjs.getDocument({ data: readableBytes }).promise;
  if (!pdf.numPages) throw new Error("Il PDF non contiene pagine.");
  if (pdf.numPages > 20) throw new Error("Il PDF contiene più di 20 pagine. Dividilo in documenti più piccoli.");
  const textPages = [];
  const horizontalTextPages = [];
  const verticalTextPages = [];
  const rawTextPages = [];
  const pdfTextLayoutPages = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    status && (status.textContent = "Lettura locale PDF: pagina " + pageNumber + " di " + pdf.numPages + "…");
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    rawTextPages.push((content.items || []).map(item => cleanText(item.str)).filter(Boolean).join("\n"));
    textPages.push(textItemsToLines(content.items, page.rotate).join("\n"));
    horizontalTextPages.push(textItemsToLines(content.items, page.rotate, "horizontal").join("\n"));
    verticalTextPages.push(textItemsToLines(content.items, page.rotate, "vertical").join("\n"));
    const geometryViewport = page.getViewport({ scale: 1.7 });
    const textLayout = normalizePdfTextItems(content.items || [], geometryViewport, pageNumber);
    if (textLayout) pdfTextLayoutPages.push(textLayout);
  }
  let text = textPages.join("\n\n");
  const orientationCandidates = [horizontalTextPages.join("\n\n"), verticalTextPages.join("\n\n")];
  const shiftReadScore = candidate => [countCompleteShiftRecords(candidate), parseShifts(candidate).length];
  for (const candidate of orientationCandidates) {
    const score = shiftReadScore(candidate), current = shiftReadScore(text);
    if (score[0] > current[0] || (score[0] === current[0] && score[1] > current[1])) text = candidate;
  }
  const nativeRawText = rawTextPages.join("\n\n");
  const nativeTextLooksUseful = text.replace(/\s/g,"").length >= 35 &&
    /(?:\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|PROGRAMMA|ORDINE DI SERVIZIO|MESE RETRIBUITO|ORE CCNL|CODICE CNEL)/i.test(text);
  const nativeShiftScore = shiftReadScore(text);
  // Per i PDF dei turni, intestazioni o date isolate non bastano: se il testo
  // non contiene almeno due turni completi, confrontiamo anche il risultato OCR.
  if (nativeTextLooksUseful && (kind !== "s" || nativeShiftScore[0] >= 2)) {
    return { text, rawText: nativeRawText, pages: pdf.numPages, source: "PDF testuale", ...(pdfTextLayoutPages.length ? { pdfTextLayoutPages } : {}) };
  }
  status && (status.textContent = nativeTextLooksUseful
    ? "Testo PDF incompleto: verifica OCR italiano sul dispositivo…"
    : "PDF scansionato: avvio OCR italiano sul dispositivo…");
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
      const words = normalizeOcrWords(detailed.words, canvas.width, canvas.height);
      if (words.length) ocrLayoutPages.push({
        pageNumber, coordinateSpace: "rendered-image-pixels",
        normalizedCoordinateSpace: "page-fraction-0-to-1",
        imageWidth: canvas.width, imageHeight: canvas.height,
        viewport: { width: viewport.width, height: viewport.height, scale: viewport.scale },
        rotation: page.rotate || 0,
        words: addNormalizedOcrCoordinates(words, canvas.width, canvas.height)
      });
    } catch (error) {
      if (kind !== "s" || nativeShiftScore[0] === 0) {
        throw new Error("OCR non disponibile: controlla la connessione e riprova. Nessun turno è stato importato.", { cause: error });
      }
      status && (status.textContent = "OCR non disponibile: uso il testo PDF già verificato…");
      break;
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  const ocrText = ocrPages.join("\n\n");
  if (!ocrText.replace(/\s/g,"").length && kind === "s" && nativeShiftScore[0] > 0) {
    return { text, rawText: nativeRawText, pages: pdf.numPages, source: "PDF testuale · OCR non disponibile", ...(pdfTextLayoutPages.length ? { pdfTextLayoutPages } : {}) };
  }
  if (ocrText.replace(/\s/g,"").length < 20) {
    if (kind === "s" && nativeShiftScore[0] > 0) {
      return { text, rawText: nativeRawText, pages: pdf.numPages, source: "PDF testuale · OCR non disponibile", ...(pdfTextLayoutPages.length ? { pdfTextLayoutPages } : {}) };
    }
    throw new Error("OCR completato ma non è stato riconosciuto testo sufficiente. Usa una scansione più nitida.");
  }
  if (kind === "s") {
    const ocrShiftScore = shiftReadScore(ocrText);
    if (nativeShiftScore[0] > ocrShiftScore[0] ||
      (nativeShiftScore[0] === ocrShiftScore[0] && nativeShiftScore[1] > ocrShiftScore[1])) {
      return { text, rawText: nativeRawText, pages: pdf.numPages, source: "PDF testuale · OCR confrontato", ...(pdfTextLayoutPages.length ? { pdfTextLayoutPages } : {}) };
    }
  }
  return { text: ocrText, rawText: nativeRawText, pages: pdf.numPages, source: nativeTextLooksUseful ? "PDF testuale + OCR locale" : "OCR locale", ...(ocrLayoutPages.length ? { ocrLayoutPages } : {}), ...(pdfTextLayoutPages.length ? { pdfTextLayoutPages } : {}) };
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
function countCompleteShiftRecords(text) {
  return parseShifts(text).filter(item =>
    item.type === "turno" && item.date && item.start_time && item.end_time && item.post
  ).length;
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
    // Le causali sono ordinate dalla più specifica alla più generica:
    // conserva la distinzione tra permessi e congedi, senza attribuire importi.
    const absenceRules = [
      { re: /(?:LEGGE\s*104|L\.?\s*104|PERMESS[OI]\s+104|ART\.?\s*33|104\s+ORE)/i, type: "permesso_104" },
      { re: /PERMESS[OI]?\s+SINDACAL[EI].*NON\s+RETRIBUIT[OI]|NON\s+RETRIBUIT[OI].*PERMESS[OI]?\s+SINDACAL[EI]/i, type: "permesso_sindacale_non_retribuito" },
      { re: /PERMESS[OI]?\s+SINDACAL[EI].*RETRIBUIT[OI]|RETRIBUIT[OI].*PERMESS[OI]?\s+SINDACAL[EI]/i, type: "permesso_sindacale_retribuito" },
      { re: /ASSEMBLEA\s+SINDACAL[EI]/i, type: "assemblea_sindacale" },
      { re: /PERMESS[OI]?\s+SINDACAL[EI]/i, type: "permesso_sindacale_da_verificare" },
      { re: /CONGEDO\s+(?:PER\s+)?GRAVI\s+MOTIVI\s+FAMILIARI|ART\.?\s*4\s*(?:L\.?\s*)?53(?:\/2000)?/i, type: "congedo_gravi_motivi_familiari" },
      { re: /CONGEDO\s+FAMILIARE/i, type: "congedo_familiare_da_verificare" },
      { re: /PERMESS[OI]?\s+(?:PER\s+)?(?:LUTTO|GRAVE\s+INFERMIT[AÀ])/i, type: "permesso_lutto_grave_infermita" },
      { re: /CONGEDO\s+PARENTALE/i, type: "congedo_parentale" },
      { re: /CONGEDO\s+STRAORDINARIO|ART\.?\s*42(?:\s+D\.?LGS\.?\s*151(?:\/2001)?)?/i, type: "congedo_straordinario_151" },
      { re: /MATERNIT[AÀ]|PATERNIT[AÀ]|CONGEDO\s+OBBLIGATORIO/i, type: "maternita_paternita" },
      { re: /MALATTIA\s+(?:DEL\s+)?FIGLIO/i, type: "malattia_figlio" },
      { re: /INFORTUNIO|INAIL/i, type: "infortunio" },
      { re: /\bMALATTIA\b/i, type: "malattia" },
      { re: /\bFERIE\b/i, type: "ferie" },
      { re: /\bPERMESS(?:O|I)\b/i, type: "permesso" }
    ];
    const absence = absenceRules.find(rule => rule.re.test(rest));
    if (absence) {
      const explicitRange = rest.match(/(\d{1,2})[.:,](\d{2})\s*[-–]\s*(\d{1,2})[.:,](\d{2})/);
      const explicitHours = rest.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*ORE\b/i);
      let hours = 0, startTime = "", endTime = "", durationUnit = "days-unquantified";
      if (explicitRange) {
        startTime = normalizeTime(explicitRange[0].split(/[-–]/)[0]);
        endTime = normalizeTime(explicitRange[0].split(/[-–]/)[1]);
        if (startTime && endTime && startTime !== endTime) {
          const a = Number(startTime.slice(0,2))*60 + Number(startTime.slice(3));
          const b = Number(endTime.slice(0,2))*60 + Number(endTime.slice(3));
          hours = Math.round(((b > a ? b-a : 1440-a+b)/60)*100)/100;
          durationUnit = "hours";
        }
      } else if (explicitHours) {
        hours = Number(explicitHours[1].replace(",","."));
        durationUnit = "hours";
      }
      result.push({ date: targetDate, type: absence.type, post: "", start_time: startTime, end_time: endTime, hours, absenceLabel: rest.slice(0,180), sourceCausale: rest.slice(0,180), durationUnit });
      continue;
    }
    if (/\bsmonto\b/i.test(rest) && !/\d{1,2}[.:,]\d{2}/.test(rest)) {
      result.push({ date: targetDate, type: "smonto", rest_role: "smonto", cycle_basis: "explicit_pdf", sourceCausale: rest.slice(0,180), post: "", start_time: "", end_time: "", hours: 0 });
      continue;
    }
    if (/\b(riposo|rip\.?)\b/i.test(rest) && !/\d{1,2}[.:,]\d{2}/.test(rest)) {
      result.push({ date: targetDate, type: /compensativo|recupero/i.test(rest) ? "riposo_compensativo" : "riposo", sourceCausale: rest.slice(0,180), post: "", start_time: "", end_time: "", hours: 0 });
      continue;
    }
    const times = [...rest.matchAll(/(\d{1,2}[.:,]\d{2})\s*(?:[-–—]\s*|\s+)?(\d{1,2}[.:,]\d{2})/g)];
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
      const workedRestType = /(?:RIPOSO\s+COMPENSATIVO(?:\s+LAVORATO)?|COMPENSATIVO\s+LAVORATO)/i.test(rest) ? "riposo_compensativo_lavorato" : /(?:TURNO\s+(?:DI\s+)?RIPOSO|RIPOSO\s+LAVORATO)/i.test(rest) ? "riposo_lavorato" : "turno";
      const sourceCausaleMatch = rest.match(/(?:RIPOSO\s+COMPENSATIVO(?:\s+LAVORATO)?|COMPENSATIVO\s+LAVORATO|TURNO\s+(?:DI\s+)?RIPOSO|RIPOSO\s+LAVORATO)/i);
      // Preserve only explicit service qualifications from the source PDF.
      // "Vigilanza fissa" paired with ronda/pattuglia is not treated as a fixed post.
      const fixedPostMatch = rest.match(/\b(?:VIGILANZA\s+FISSA|PIANTONAMENTO\s+FISSO|SALA\s+CONTA|CENTRALE\s+OPERATIVA)\b/i);
      const fixedPostExplicit = !!fixedPostMatch && !/\b(?:RONDA|PATTUGLIA|ISPETTIVA)\b/i.test(rest);
      const roadServiceMatch = rest.match(/\b(?:ZONA\s+STRADALE|TRASPORTO(?:\s+E)?\s+SCORTA\s+VALORI|TRASPORTO\s+VALORI)\b/i);
      const bankAntiRobberyMatch = rest.match(/\bPIANTONAMENTO\s+BANCARIO\s+ANTIRAPINA\b/i);
      result.push({
        date: targetDate, type: workedRestType, sourceCausale: sourceCausaleMatch?.[0] || "",
        post: post.slice(0,120), start_time: start, end_time: end, hours,
        ...(fixedPostExplicit ? { is_piantonato: true, service_type_evidence: fixedPostMatch[0] } : {}),
        ...(roadServiceMatch ? { is_road_transport: true, service_type_evidence: roadServiceMatch[0] } : {}),
        ...(bankAntiRobberyMatch ? { is_bank_anti_robbery: true, service_type_evidence: bankAntiRobberyMatch[0] } : {})
      });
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
function parseShiftCandidates(primaryText, fallbackText = "") {
  const primary = parseShifts(primaryText);
  if (!fallbackText || fallbackText === primaryText) return primary;
  const fallback = parseShifts(fallbackText);
  const score = shifts => [
    shifts.length,
    shifts.filter(item => item.type === "turno").length,
    shifts.filter(item => item.type === "turno" && item.post && item.start_time && item.end_time).length
  ];
  const a = score(primary), b = score(fallback);
  for (let i = 0; i < a.length; i++) {
    if (b[i] > a[i]) return fallback;
    if (b[i] < a[i]) return primary;
  }
  return primary;
}
function money(value) {
  const s = String(value || "").replace(/\s/g,"");
  if (!s) return null;
  const normalized = s.includes(",") ? s.replace(/\./g,"").replace(",",".") : s;
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n*100)/100 : null;
}
function parsePayroll(text) {
  const lines = String(text || "").split(/\r?\n/).map(cleanText).filter(Boolean);
  const raw = lines.join("\n"), flat = raw.replace(/\s+/g," ");
  const profile = {};
  const cnel = flat.match(/(?:Codice\s+)?CNEL\s+([A-Z0-9]+)/i); if (cnel) profile.cnel = cnel[1].toUpperCase();  const role = flat.match(/\b(PORTIERE\s+PRIVATO|GUARDIA\s+PART\.?\s*GIUR\.?|GUARDIA\s+PARTICOLARE\s+GIURATA|GPG|OPERATORE\s+FIDUCIARIO)(?=\s|$|[.,])/i); if (role) profile.role = role[1].toUpperCase();
  const level = flat.match(/\b[A-F]\s+([1-7])\s+\d{2,3},\d{2}\b/i) || flat.match(/\bLIVELLO\s+([1-7])\b/i); if (level) profile.level = level[1];
  const section = flat.match(/\b(VIGILANZA\s+PRIVATA|SERVIZI\s+FIDUCIARI|SERVIZI\s+DI\s+SICUREZZA)\b/i); if (section) profile.section = section[1];
  const values = {}, evidence = {};
  const amount = "(\\d{1,3}(?:\\.\\d{3})*,\\d{2,5}|\\d+,\\d{2,5})";
  const setValue = (key, regex) => { const m = flat.match(regex); if (m) { const n = money(m[1]); if (n !== null) { values[key]=n; evidence[key]=m[0].slice(0,180); } } };
  setValue("paga_base", new RegExp("\\bPAGA\\s+BASE\\s*[:€]?\\s*" + amount,"i"));
  setValue("scatti", new RegExp("\\bSCATTI(?:\\s+(?:DI\\s+)?ANZ(?:IANITA)?)?\\s*[:€]?\\s*" + amount,"i"));
  setValue("ore_mensili", /ORE\s+CCNL[\s\S]{0,220}?\b((?:1\d{2}|2[0-4]\d),\d{2})\b/i);
  const payrollItems = [];
  const moneyRx = /(?<![\w/])(?:\d{1,3}(?:\.\d{3})*|\d+),\d{2,5}(?!\w)/g;

  const baseHeader = lines.findIndex(line => /PAGA\s+BASE/i.test(line) && /SCATTI/i.test(line));
  if (baseHeader >= 0) {
    const nearby = lines.slice(baseHeader + 1, baseHeader + 5).join(" ");
    const baseAmounts = [...nearby.matchAll(moneyRx)].map(x => x[0]);
    if (baseAmounts.length >= 2) {
      values.paga_base = money(baseAmounts[0]);
      values.scatti = money(baseAmounts[1]);
      evidence.paga_base = "Paga base · " + baseAmounts[0];
      evidence.scatti = "Scatti · " + baseAmounts[1];
    }
  }
  const deduction = /tratten|rata\s+add(?:iz|\.)|addiz(?:ionale)?\.?|add\.\s*(?:com|reg)|irpef|contribut|\bFIS\b|cessione|sindacal|imposta|pignor|prestito|ritenut|acconto/i;
  const competence = /lavoro\s+ordinario|retribuzione|ferie|permess|rol\b|lav\.?\s*(?:domen|straor|not|fest)|straor|straord|domen|fest|magg|notturn|nott\.?|ind(?:ennit|\.?\s*lav)|quattordicesima|tredicesima|riposo|premio|somma|increm|assog|trasfert|reperibil|rimborso|sesto\s+giorno|malattia/i;
  for (const line of lines) {
    const row = line.match(/^\s*(?:\*\s*){0,2}((?:[A-Z]{1,3}\d{1,6})|(?:\d{1,6}))\s+(.+)$/i);    if (!row) continue;
    const amounts = [...row[2].matchAll(moneyRx)].map(m=>({value:money(m[0]),raw:m[0],index:m.index}));
    if (!amounts.length) continue;
    const label = cleanText(row[2].slice(0,amounts[0].index)).slice(0,120);
    if (!label || /^(?:IMP\.|IMPONIBILE)/i.test(label) || /DATI\s+STATISTICI/i.test(label)) continue;
    const last = amounts[amounts.length-1].value;
    if (last === null) continue;
    const item = { code: row[1], label, withholding: null, competence: null, evidence: line.slice(0,240) };
    // IRPEF lorda è un importo di calcolo nella colonna base, non una trattenuta netta.
    if (/\birpef\s+lorda\b/i.test(label)) {
      item.tax_base = last;
      payrollItems.push(item);
      continue;
    }
    if (deduction.test(label)) item.withholding = last;
    else if (competence.test(label)) item.competence = last;
    else continue;
    payrollItems.push(item);
  }
  const summaryRules = [
    { label: "TOTALE LORDO", regex: /TOTALE\s+LORDO/i, pick: "first", kind: "competence", span: 300, stop: /IMP\.\s*T\.S\./i },
    { label: "TOTALE CONTRIBUTI SOCIALI", regex: /TOTALE\s+CONTRIBUTI\s+SOCIALI/i, pick: "last", kind: "withholding", span: 300, stop: /IMP\.\s*T\.S\./i },
    { label: "NETTO BUSTA", regex: /NETTO\s+BUSTA(?:\s+ATTUALE)?/i, pick: "last", kind: "competence", span: 120, stop: /FERIE\s+A\.P\./i },
    { label: "TOTALE COMPETENZE", regex: /TOTALE\s+COMPETENZE/i, pick: "first", kind: "competence", span: 70 },
    { label: "TOTALE TRATTENUTE", regex: /TOTALE\s+TRATTENUTE/i, pick: "first", kind: "withholding", span: 70 },
    { label: "NETTO DEL MESE", regex: /NETTO\s+DEL\s+MESE/i, pick: "first", kind: "competence", span: 70 }
  ];
  for (const rule of summaryRules) {
    const m = rule.regex.exec(flat);
    if (!m) continue;
    let tail = flat.slice(m.index + m[0].length, m.index + m[0].length + rule.span);
    if (rule.stop) { const stop = rule.stop.exec(tail); if (stop) tail = tail.slice(0, stop.index); }
    const amounts = [...tail.matchAll(moneyRx)].map(x => money(x[0])).filter(x => x !== null);
    const value = rule.pick === "first" ? amounts[0] : amounts[amounts.length - 1];
    if (value !== undefined) payrollItems.push({ code: "", label: rule.label, withholding: rule.kind === "withholding" ? value : null, competence: rule.kind === "competence" ? value : null, evidence: (m[0] + " " + tail).slice(0,180) });
  }
  const seen = new Set();
  const unique = payrollItems.filter(item=>{const key=[item.code,item.label,item.withholding,item.competence].join("|");if(seen.has(key))return false;seen.add(key);return true;});
  return { values, evidence, profile, leave: null, payroll_items: unique, warnings: unique.length ? [] : ["Non sono state riconosciute voci economiche strutturate: il documento potrebbe richiedere OCR o un layout non ancora supportato."] };
}
export async function readLocalDocument(file, kind, status) {
  if (!(file instanceof Blob) || !file.size) throw new Error("Documento vuoto o non valido.");
  const extracted = await extractDocumentText(file,status,kind);
  status && (status.textContent = "Testo estratto localmente: riconoscimento dei campi…");
  if (kind === "s") {
    const shifts = classifyGpgRestDays(parseShiftCandidates(extracted.text, extracted.rawText || ""));
    if (!shifts.length) throw new Error("Non ho riconosciuto turni completi con data, orario e postazione. Nessun dato è stato modificato.");
    return { shifts, warnings: [], source: extracted.source, pageCount: extracted.pages, ...(extracted.ocrLayoutPages ? { ocrLayoutPages: extracted.ocrLayoutPages } : {}), ...(extracted.pdfTextLayoutPages ? { pdfTextLayoutPages: extracted.pdfTextLayoutPages } : {}) };
  }
  const payroll = parsePayroll(extracted.text);
  if (!payroll.payroll_items.length && !Object.keys(payroll.values).length) {
    throw new Error("Non ho riconosciuto voci retributive nel cedolino. Nessun dato è stato modificato.");
  }
  return { ...payroll, source: extracted.source, pageCount: extracted.pages, ...(extracted.ocrLayoutPages ? { ocrLayoutPages: extracted.ocrLayoutPages } : {}), ...(extracted.pdfTextLayoutPages ? { pdfTextLayoutPages: extracted.pdfTextLayoutPages } : {}) };
}
export const __test = { importWithFallback, findAvailableAsset, normalizeTesseractModule, createTesseractWorkerWithFallback, textItemsToLines, findPeriod, parseShifts, parseShiftCandidates, parsePayroll, normalizeTime, classifyGpgRestDays, expandClippedPdfPageBoxes, countCompleteShiftRecords };
