import { buildImageOnlyPdf, renderPdfPageToMaskedJpeg } from "./image-only-pdf.mjs";

const PDFJS_VERSION = "4.10.38";
export function validatePrivacyTargetCoverage(targetsByPage, masksByPage, threshold = 1.0, expectedPageCount = null) {
  if (!Array.isArray(targetsByPage) || !Array.isArray(masksByPage) || !Number.isFinite(threshold) || threshold <= 0 || threshold > 1) return false;
  if (!Number.isInteger(expectedPageCount) || expectedPageCount < 1 || targetsByPage.length !== expectedPageCount) return false;
  const byPage = new Map();
  for (const entry of masksByPage) { const n=Number(entry?.pageNumber); if(!Number.isInteger(n)||n<1||!Array.isArray(entry?.masks)||byPage.has(n)) return false; byPage.set(n,entry.masks); }
  const seen = new Set();
  for (const entry of targetsByPage) {
    const n=Number(entry?.pageNumber); if(!Number.isInteger(n)||n<1||!Array.isArray(entry?.targets)||seen.has(n)) return false; seen.add(n);
    for (const target of entry.targets) {
      const t=[target?.x0,target?.y0,target?.x1,target?.y1].map(Number);
      if(!t.every(Number.isFinite)||t[0]<0||t[1]<0||t[2]>1||t[3]>1||t[2]<=t[0]||t[3]<=t[1]) return false;
      const area=(t[2]-t[0])*(t[3]-t[1]);
      const covered=(byPage.get(n)||[]).some(mask=>{
        const m=[mask?.x0,mask?.y0,mask?.x1,mask?.y1].map(Number);
        if(!m.every(Number.isFinite)||m[0]<0||m[1]<0||m[2]>1||m[3]>1||m[2]<=m[0]||m[3]<=m[1]) return false;
        const overlap=Math.max(0,Math.min(t[2],m[2])-Math.max(t[0],m[0]))*Math.max(0,Math.min(t[3],m[3])-Math.max(t[1],m[1]));
        return overlap/area>=threshold;
      });
      if(!covered) return false;
    }
  }
  for (let pageNumber = 1; pageNumber <= expectedPageCount; pageNumber++) if (!seen.has(pageNumber)) return false;
  return true;
}

/**
 * Reopens the generated PDF with PDF.js and rejects active content, attachments,
 * document metadata, annotations, or any extractable text. This is a structural
 * check only: it cannot prove that the rendered pixels contain no personal data.
 */
export async function verifyImageOnlyPdfDocument(pdfDocument, expectedPageCount) {
  if (!pdfDocument || !Number.isInteger(expectedPageCount) || expectedPageCount < 1 ||
      typeof pdfDocument.getMetadata !== "function" ||
      typeof pdfDocument.getPage !== "function") {
    throw new TypeError("Verifica strutturale PDF non disponibile.");
  }
  if (pdfDocument.numPages !== expectedPageCount) {
    throw new Error("Numero di pagine diverso da quello atteso nella copia oscurata.");
  }
  // PDF.js 4.x non espone getAttachments/getJavaScript in tutte le build.
  // L'output è prodotto dal nostro serializer minimale (Catalog/Pages/Page/Contents/Image);
  // quando le API opzionali sono disponibili le usiamo comunque come controllo aggiuntivo.
  const [metadata, attachments, javaScript] = await Promise.all([
    pdfDocument.getMetadata(),
    typeof pdfDocument.getAttachments === "function" ? pdfDocument.getAttachments() : null,
    typeof pdfDocument.getJavaScript === "function" ? pdfDocument.getJavaScript() : null
  ]);
  if (metadata?.metadata) throw new Error("La copia PDF contiene metadati XMP.");
  const info = metadata?.info || {};
  const personalMetadataKeys = ["Title", "Author", "Subject", "Keywords", "Creator", "Producer", "CreationDate", "ModDate", "Trapped"];
  if (personalMetadataKeys.some(key => info[key] !== undefined && info[key] !== null && String(info[key]).trim() !== "")) {
    throw new Error("La copia PDF contiene campi di metadati documento.");
  }
  if (attachments && Object.keys(attachments).length) throw new Error("La copia PDF contiene allegati incorporati.");
  if (javaScript && (Array.isArray(javaScript) ? javaScript.length : true)) throw new Error("La copia PDF contiene JavaScript.");
  for (let pageNumber = 1; pageNumber <= expectedPageCount; pageNumber++) {
    const page = await pdfDocument.getPage(pageNumber);
    try {
      const [textContent, annotations] = await Promise.all([
        page.getTextContent(), page.getAnnotations({ intent: "display" })
      ]);
      if (textContent.items.length) throw new Error("La copia PDF contiene testo estraibile nella pagina " + pageNumber + ".");
      if (annotations.length) throw new Error("La copia PDF contiene annotazioni nella pagina " + pageNumber + ".");
    } finally {
      page.cleanup?.();
    }
  }
  return {
    pageCount: expectedPageCount,
    extractableTextItems: 0,
    annotations: 0,
    attachments: 0,
    javaScript: false,
    documentMetadata: false,
    structuralCheck: "passed",
    pixelPrivacyAudit: "required",
    safeToShare: false
  };
}

/**
 * Re-renders every page of the serialized PDF and samples the interior of every
 * requested mask. This proves that the opaque masks survived PDF serialization;
 * it does not detect unlisted personal data elsewhere on the page.
 */
export async function verifyRedactionMaskPixels(pdfDocument, masksByPage, expectedPageCount, scale = 1.7) {
  if (!pdfDocument || typeof pdfDocument.getPage !== "function" ||
      !Array.isArray(masksByPage) || !Number.isInteger(expectedPageCount) ||
      expectedPageCount < 1 || typeof document === "undefined") {
    throw new TypeError("Verifica pixel delle maschere non disponibile.");
  }
  const masks = new Map();
  for (const entry of masksByPage) {
    const pageNumber = Number(entry?.pageNumber);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > expectedPageCount ||
        masks.has(pageNumber) || !Array.isArray(entry?.masks)) {
      throw new TypeError("Maschere non valide per la verifica pixel.");
    }
    masks.set(pageNumber, entry.masks);
  }
  let masksChecked = 0, pixelsChecked = 0;
  for (let pageNumber = 1; pageNumber <= expectedPageCount; pageNumber++) {
    const page = await pdfDocument.getPage(pageNumber);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas non disponibile per la verifica pixel.");
    try {
      await page.render({ canvasContext: context, viewport }).promise;
      for (const mask of masks.get(pageNumber) || []) {
        const values = [mask?.x0, mask?.y0, mask?.x1, mask?.y1].map(Number);
        if (!values.every(Number.isFinite) || values[0] < 0 || values[1] < 0 ||
            values[2] > 1 || values[3] > 1 || values[2] <= values[0] || values[3] <= values[1]) {
          throw new Error("Maschera con coordinate non valide nella pagina " + pageNumber + ".");
        }
        const x0 = Math.ceil(values[0] * canvas.width), y0 = Math.ceil(values[1] * canvas.height);
        const x1 = Math.floor(values[2] * canvas.width), y1 = Math.floor(values[3] * canvas.height);
        if (x1 - x0 < 3 || y1 - y0 < 3) throw new Error("Maschera troppo piccola per la verifica pixel nella pagina " + pageNumber + ".");
        // Inspect every pixel, in one scanline at a time to keep memory bounded.
        // JPEG edge bleed is tolerated only up to the documented near-black threshold.
        for (let y = y0; y < y1; y++) {
          const row = context.getImageData(x0, y, x1 - x0, 1).data;
          for (let offset = 0; offset < row.length; offset += 4) {
            if (row[offset] > 40 || row[offset + 1] > 40 || row[offset + 2] > 40) {
              throw new Error("Maschera non nera in un pixel del PDF finale: pagina " + pageNumber + ".");
            }
            pixelsChecked++;
          }
        }
        masksChecked++;
      }
    } finally {
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup?.();
    }
  }
  if (masksChecked < 1 || pixelsChecked < 1) throw new Error("Nessuna maschera verificata nei pixel del PDF finale.");
  return { pagesRendered: expectedPageCount, masksChecked, pixelsChecked, pixelMaskAudit: "full-mask-pixels-passed", fullPagePrivacyAudit: "manual-review-required" };
}

const PDFJS_CDN = "https://cdn.jsdelivr.net/npm/pdfjs-dist@" + PDFJS_VERSION + "/build/";
let pdfjsPromise;
async function loadPdfJs() {
  if (!pdfjsPromise) pdfjsPromise = import(PDFJS_CDN + "pdf.min.mjs").then(pdf => {
    pdf.GlobalWorkerOptions.workerSrc = PDFJS_CDN + "pdf.worker.min.mjs";
    return pdf;
  });
  return pdfjsPromise;
}

function scaleMask(mask, width, height) {
  const values=[mask?.x0,mask?.y0,mask?.x1,mask?.y1,width,height].map(Number);
  if(!values.every(Number.isFinite))throw new TypeError("Maschera manuale non valida.");
  const [x0,y0,x1,y1,w,h]=values;
  if(w<=0||h<=0||x0<0||y0<0||x1>1||y1>1||x1<=x0||y1<=y0) {
    throw new RangeError("Maschera manuale fuori dai limiti normalizzati della pagina.");
  }
  return {x0:x0*w,y0:y0*h,x1:x1*w,y1:y1*h};
}

/**
 * Builds a local, image-only PDF from a document whose every page was explicitly
 * reviewed. Manual masks are normalized page fractions returned by the visual
 * review UI. The result remains non-shareable until a separate privacy audit.
 */
export async function buildReviewedImageOnlyPdf({
  file, confirmedPageNumbers = [], masksByPage = [], privacyTargetsByPage = [], scale = 1.7, quality = 0.92
} = {}) {
  if (!(file instanceof Blob) || (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name || ""))) {
    throw new TypeError("È richiesto un documento PDF locale.");
  }
  if (file.size > 25 * 1024 * 1024) throw new RangeError("PDF troppo grande: limite di 25 MB.");
  if (!Array.isArray(confirmedPageNumbers) || !Array.isArray(masksByPage) || !Array.isArray(privacyTargetsByPage)) {
    throw new TypeError("Conferme pagina o maschere manuali non valide.");
  }
  const confirmed = new Set(confirmedPageNumbers.map(Number));
  const maskMap = new Map();
  for (const entry of masksByPage) {
    const pageNumber = Number(entry?.pageNumber);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || maskMap.has(pageNumber) || !Array.isArray(entry?.masks)) {
      throw new TypeError("Elenco maschere per pagina non valido.");
    }
    maskMap.set(pageNumber, entry.masks);
  }
  const totalRequestedMasks = [...maskMap.values()].reduce((total, masks) => total + masks.length, 0);
  if (totalRequestedMasks < 1) {
    throw new Error("Aggiungi e controlla almeno un'area da oscurare prima di creare la copia.");
  }
  const pdfjs = await loadPdfJs();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    const pageCount = Number(pdf.numPages);
    if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > 20) {
      throw new RangeError("Il PDF deve contenere da 1 a 20 pagine.");
    }
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      if (!confirmed.has(pageNumber)) {
        throw new Error("Conferma visiva mancante per la pagina " + pageNumber + ".");
      }
    }
    if ([...confirmed].some(number => !Number.isInteger(number) || number < 1 || number > pageCount)) {
      throw new RangeError("La revisione contiene numeri di pagina non validi.");
    }
  if (!validatePrivacyTargetCoverage(privacyTargetsByPage, masksByPage, 1.0, pageCount)) {
    throw new Error("Copertura privacy insufficiente: ogni candidato automatico deve essere coperto da una maschera manuale per il 100%.");
  }
    const pages = [];
    let totalMasks = 0;
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale });
      const width = Math.ceil(viewport.width), height = Math.ceil(viewport.height);
      const normalizedMasks = maskMap.get(pageNumber) || [];
      const pixelMasks = normalizedMasks.map(mask => scaleMask(mask,width,height));
      const rendered = await renderPdfPageToMaskedJpeg(page,pixelMasks,{
        scale,quality,allowEmptyMasks:true
      });
      totalMasks += rendered.maskCount;
      const baseViewport = page.getViewport({scale:1});
      pages.push({
        jpegBytes:rendered.jpegBytes,width:rendered.width,height:rendered.height,
        pageWidthPoints:baseViewport.width,pageHeightPoints:baseViewport.height
      });
    }
    const output = buildImageOnlyPdf(pages);
    // PDF.js transfers its input buffer to the worker. Verify a copy so the
    // original output bytes remain available to the caller for Blob/download.
    const verificationBytes = output.bytes instanceof Uint8Array
      ? output.bytes.slice()
      : new Uint8Array(output.bytes).slice();
    const verificationDocument = await pdfjs.getDocument({ data: verificationBytes }).promise;
    let structuralVerification;
    try {
      structuralVerification = await verifyImageOnlyPdfDocument(verificationDocument, pageCount);
      structuralVerification.pixelMaskVerification = await verifyRedactionMaskPixels(
        verificationDocument, masksByPage, pageCount, scale
      );
    } finally {
      try { await verificationDocument.destroy(); } catch {}
    }
    return {
      bytes:output.bytes,pageCount:output.pageCount,maskCount:totalMasks,
      pagesRasterized:pages.length,allPagesReviewed:true,
      metadataStatus:"jpeg-and-pdf-structure-checked",
      structuralVerification,
      textLayer:false,safeToShare:false,shareAuthorized:false,
      reviewRequired:true
    };
  } finally {
    try { await pdf.destroy(); } catch {}
  }
}
