import { buildImageOnlyPdf, renderPdfPageToMaskedJpeg } from "./image-only-pdf.mjs";

const PDFJS_VERSION = "4.10.38";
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
  file, confirmedPageNumbers = [], masksByPage = [], scale = 1.7, quality = 0.92
} = {}) {
  if (!(file instanceof Blob) || (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name || ""))) {
    throw new TypeError("È richiesto un documento PDF locale.");
  }
  if (file.size > 25 * 1024 * 1024) throw new RangeError("PDF troppo grande: limite di 25 MB.");
  if (!Array.isArray(confirmedPageNumbers) || !Array.isArray(masksByPage)) {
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
    return {
      bytes:output.bytes,pageCount:output.pageCount,maskCount:totalMasks,
      pagesRasterized:pages.length,allPagesReviewed:true,
      metadataStatus:"jpeg-metadata-markers-checked",
      textLayer:false,safeToShare:false,shareAuthorized:false,
      reviewRequired:true
    };
  } finally {
    try { await pdf.destroy(); } catch {}
  }
}
