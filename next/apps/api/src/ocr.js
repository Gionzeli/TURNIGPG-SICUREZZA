import { createCanvas } from "@napi-rs/canvas";
import { createWorker } from "tesseract.js";

export function shouldRunOcrOnPage(text) {
  const value = String(text ?? "").trim();
  if (!value) return true;
  const lines = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  // Short fragments are likely scanned pages; a few complete numeric rows are not.
  const numericRows = lines.filter(line => /\d[.,]?\d*/.test(line)).length;
  const hintsOfMissingTable = /tabella|timbratur|giustificativ|non selezionabil/i.test(value);
  return value.length < 100 || (value.length < 160 && lines.length < 5 && (numericRows < 2 || hintsOfMissingTable));
}

export async function recognizePdfPages(pdf, pages, { language = "ita+eng", scale = 2 } = {}) {
  const targets = pages.filter(page => shouldRunOcrOnPage(page.text));
  if (!targets.length) return pages;

  let worker;
  try {
    worker = await createWorker(language);
    for (const result of targets) {
      let page;
      try {
        page = await pdf.getPage(result.pageNumber);
        const viewport = page.getViewport({ scale });
        const width = Math.ceil(viewport.width);
        const height = Math.ceil(viewport.height);
        const canvas = createCanvas(width, height);
        const context = canvas.getContext("2d");
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const image = canvas.toBuffer("image/png");
        const { data } = await worker.recognize(image);
        const ocrText = String(data.text ?? "").replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim();
        const nativeText = String(result.text ?? "").trim();
        if (ocrText.length > nativeText.length) {
          result.text = ocrText;
          result.source = nativeText ? "pdf-text+ocr" : "ocr";
          result.ocrConfidence = Number.isFinite(data.confidence) ? data.confidence / 100 : null;
        } else if (nativeText) {
          result.source = "pdf-text";
        }
        result.ocrAttempted = true;
      } catch (error) {
        result.ocrError = "OCR pagina " + result.pageNumber + " non riuscito: " + error.message;
      } finally {
        page?.cleanup();
      }
    }
  } finally {
    await worker?.terminate();
  }
  return pages;
}
