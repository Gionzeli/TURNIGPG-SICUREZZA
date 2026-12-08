import test from "node:test";
import assert from "node:assert/strict";
import { extractPdfText } from "../src/pdf-extractor.js";
import PDFDocument from "pdfkit";

test("rejects malformed PDF data instead of returning invented text", async () => {
  await assert.rejects(() => extractPdfText(Buffer.from("%PDF-not-a-real-document")));
});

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

test("extracts selectable PDF text without starting an OCR engine", async () => {
  const pdf = await makePdf([
    "RIEPILOGO PRESENZE E RETRIBUZIONE DEL MESE",
    "Ore ordinarie 160,00",
    "Ore straordinarie 12,00",
    "Totale competenze e trattenute"
  ]);
  const pages = await extractPdfText(pdf);
  assert.equal(pages.length, 1);
  assert.equal(pages[0].source, "pdf-text");
  assert.match(pages[0].text, /Ore ordinarie 160,00/);
  assert.equal(pages[0].ocrConfidence, null);
});
