import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { recognizePdfPages, shouldRunOcrOnPage } from "./ocr.js";

export async function extractPdfText(buffer, { ocrEnabled = true, ocrLanguage = "ita+eng", ocrRecognizer = recognizePdfPages } = {}) {
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    standardFontDataUrl: new URL("../../../node_modules/pdfjs-dist/standard_fonts/", import.meta.url).href,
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
      // PDF content streams may not be emitted in visual reading order.
      // Sort top-to-bottom, then left-to-right before reconstructing rows.
      const orderedItems = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
      const lines = [];
      let currentLine = [];
      let previousY = null;
      for (const item of orderedItems) {
        if (previousY !== null && Math.abs(item.y - previousY) > 3) {
          if (currentLine.length) lines.push(currentLine.join(" "));
          currentLine = [];
        }
        currentLine.push(item.text);
        previousY = item.y;
      }
      if (currentLine.length) lines.push(currentLine.join(" "));
      pages.push({
        pageNumber,
        text: lines.join("\n").replace(/[ \t]+/g, " ").trim(),
        items,
        source: "pdf-text",
        ocrConfidence: null
      });
      page.cleanup();
    }
    if (ocrEnabled && pages.some(page => shouldRunOcrOnPage(page.text))) {
      try {
        await ocrRecognizer(pdf, pages, { language: ocrLanguage });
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
