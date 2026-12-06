import { createCanvas } from "@napi-rs/canvas";
import { createWorker } from "tesseract.js";

export async function recognizePdfPages(pdf, pages, { language = "ita+eng", scale = 2 } = {}) {
  // Any selectable native text is retained: OCR must not overwrite valid short lines.
  const targets = pages.filter(page => !String(page.text ?? "").trim());
  if (!targets.length) return pages;

  const worker = await createWorker(language);
  try {
    for (const result of targets) {
      const page = await pdf.getPage(result.pageNumber);
      const viewport = page.getViewport({ scale });
      const width = Math.ceil(viewport.width);
      const height = Math.ceil(viewport.height);
      const canvas = createCanvas(width, height);
      const context = canvas.getContext("2d");
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      const image = canvas.toBuffer("image/png");
      const { data } = await worker.recognize(image);
      result.text = String(data.text ?? "").replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim();
      result.items = [];
      result.source = "ocr";
      result.ocrConfidence = Number.isFinite(data.confidence) ? data.confidence / 100 : null;
      page.cleanup();
    }
  } finally {
    await worker.terminate();
  }
  return pages;
}
