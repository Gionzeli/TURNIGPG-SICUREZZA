import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { recognizePdfPages } from "./ocr.js";

export async function extractPdfText(buffer, { ocrEnabled = true, ocrLanguage = "ita+eng" } = {}) {
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false
  });
  const pdf = await task.promise;
  const pages = [];
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const items = content.items
        .filter(item => typeof item.str === "string" && item.str.trim())
        .map(item => ({
          text: item.str,
          x: Number(item.transform?.[4] ?? 0),
          y: Number(item.transform?.[5] ?? 0),
          width: Number(item.width ?? 0),
          height: Number(item.height ?? 0)
        }));
      pages.push({
        pageNumber,
        text: items.map(item => item.text).join(" ").replace(/\s+/g, " ").trim(),
        items,
        source: "pdf-text",
        ocrConfidence: null
      });
      page.cleanup();
    }
    if (ocrEnabled) {
      try {
        await recognizePdfPages(pdf, pages, { language: ocrLanguage });
      } catch (error) {
        for (const page of pages) {
          if (page.text.length < 20) page.ocrError = "OCR non disponibile: " + error.message;
        }
      }
    }
  } finally {
    await pdf.destroy();
  }
  return pages;
}
