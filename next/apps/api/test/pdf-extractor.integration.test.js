import test from "node:test";
import assert from "node:assert/strict";
import PDFDocument from "pdfkit";
import { extractPdfText } from "../src/pdf-extractor.js";

async function makeTextPdf(text) {
  const document = new PDFDocument({ size: "A4", margin: 48 });
  const chunks = [];
  document.on("data", chunk => chunks.push(chunk));
  const finished = new Promise((resolve, reject) => {
    document.on("end", resolve);
    document.on("error", reject);
  });
  document.fontSize(12).text(text);
  document.end();
  await finished;
  return Buffer.concat(chunks);
}

test("extracts native text from a generated PDF and preserves page evidence", async () => {
  const pdf = await makeTextPdf("Paga base 1.468,88\nNetto da pagare 1.250,00");
  const pages = await extractPdfText(pdf, { ocrEnabled: false });
  assert.equal(pages.length, 1);
  assert.match(pages[0].text, /Paga base 1\.468,88/);
  assert.match(pages[0].text, /Netto da pagare 1\.250,00/);
  assert.ok(pages[0].text.indexOf("Paga base") < pages[0].text.indexOf("Netto da pagare"));
  assert.equal(pages[0].pageNumber, 1);
  assert.equal(pages[0].source, "pdf-text");
  assert.ok(pages[0].items.length > 0);
});

test("handles a valid PDF page without selectable text without inventing content", async () => {
  const pdf = await makeTextPdf("");
  const pages = await extractPdfText(pdf, { ocrEnabled: false });
  assert.equal(pages.length, 1);
  assert.equal(pages[0].text, "");
  assert.equal(pages[0].source, "pdf-text");
});
