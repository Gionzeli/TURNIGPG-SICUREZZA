import test from "node:test";
import assert from "node:assert/strict";
import { extractPdfText } from "../src/pdf-extractor.js";

test("rejects malformed PDF data instead of returning invented text", async () => {
  await assert.rejects(() => extractPdfText(Buffer.from("%PDF-not-a-real-document")));
});

import PDFDocument from "pdfkit";

async function makePdf(lines) {
  const pdf = new PDFDocument({ size: "A4", margin: 48 });
  const chunks = [];
  pdf.on("data", chunk => chunks.push(chunk));
  const finished = new Promise((resolve, reject) => {
    pdf.on("end", resolve);
    pdf.on("error", reject);
  });
  for (const line of lines) {
    pdf.fontSize(12).text(line);
    pdf.moveDown(0.5);
  }
  pdf.end();
  await finished;
  return Buffer.concat(chunks);
}

test("PDF extraction invokes OCR for sparse selectable text and stores its result", async () => {
  const pdf = await makePdf(["Paga base 1.468,88"]);
  let calls = 0;
  const pages = await extractPdfText(pdf, {
    ocrRecognizer: async (_document, targets, options) => {
      calls += 1;
      assert.equal(options.language, "ita+eng");
      assert.equal(targets.length, 1);
      targets[0].text += "\nOre straordinarie 40,50";
      targets[0].source = "pdf-text+ocr";
      targets[0].ocrConfidence = 0.94;
      targets[0].ocrAttempted = true;
    }
  });

  assert.equal(calls, 1);
  assert.match(pages[0].text, /Ore straordinarie 40,50/);
  assert.equal(pages[0].source, "pdf-text+ocr");
  assert.equal(pages[0].ocrConfidence, 0.94);
  assert.equal(pages[0].ocrAttempted, true);
});

test("PDF extraction skips OCR when the native text layer is substantial", async () => {
  const pdf = await makePdf([
    "RIEPILOGO PRESENZE E RETRIBUZIONE DEL MESE",
    "Ore ordinarie 160,00",
    "Ore straordinarie 12,00",
    "Totale competenze e trattenute"
  ]);
  let calls = 0;
  const pages = await extractPdfText(pdf, {
    ocrRecognizer: async () => { calls += 1; }
  });

  assert.equal(calls, 0);
  assert.equal(pages[0].source, "pdf-text");
  assert.match(pages[0].text, /Ore ordinarie 160,00/);
});
