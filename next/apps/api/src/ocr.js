import { createCanvas } from "@napi-rs/canvas";
import { createWorker } from "tesseract.js";

export function shouldRunOcrOnPage(text) {
  const value = String(text ?? "").trim();
  if (!value) return true;
  const lines = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  // A page may contain a selectable header while its important table is only an image.
  return value.length < 80 || lines.length < 3;
}

export async function recognizePdfPages(pdf, pages, { language = "ita+eng", scale = 2 } = {}) {
  const targets = pages.filter(page => shouldRunOcrOnPage(page.text));
  if (!targets.length) return pages;

  const worker = await createWorker(language);
  try {
    for (const result of targets) {
      const page = await pdf.getPage(result.pageNumber);
      try {
        const viewport = page.getViewport({ scale });
        const width = Math.ceil(viewport.width);
        const height = Math.ceil(viewport.height);
        const canvas = createCanvas(width, height);
        const context = canvas.getContext("2d");
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const image = canvas.toBuffer("image/png");
        const { data } = await worker.recognize(image);
        const ocrText = String(data.text ?? "").replace(/[ \\t]+/g, " ").replace(/\\n{2,}/g, "\\n").trim();
        const nativeText = String(result.text ?? "").trim();
        // Prefer a materially fuller OCR reading, but never replace a longer native text layer.
        if (ocrText.length > nativeText.length) {
          result.text = ocrText;
          result.source = nativeText ? "pdf-text+ocr" : "ocr";
          result.ocrConfidence = Number.isFinite(data.confidence) ? data.confidence / 100 : null;
        } else if (nativeText) {
          result.source = "pdf-text";
        }
        result.ocrAttempted = true;
      } finally {
        page.cleanup();
      }
    }
  } finally {
    await worker.terminate();
  }
  return pages;
}
