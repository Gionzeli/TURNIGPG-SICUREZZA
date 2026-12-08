import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

export async function extractPdfText(buffer) {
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
      try {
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
      } finally {
        page.cleanup();
      }
    }
  } finally {
    await pdf.destroy();
  }
  return pages;
}
