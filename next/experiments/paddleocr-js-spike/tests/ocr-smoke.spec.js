import { test, expect } from "@playwright/test";

function makeOnePagePdf() {
  const stream = "BT /F1 48 Tf 50 150 Td (TURNI GPG 12345) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 300] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\\nstream\\n${stream}\\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  ];
  let pdf = "%PDF-1.4\\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\\n${objects[i]}\\nendobj\\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\\n0 ${objects.length + 1}\\n0000000000 65535 f \\n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \\n`;
  }
  pdf += `trailer\\n<< /Size ${objects.length + 1} /Root 1 0 R >>\\nstartxref\\n${xrefOffset}\\n%%EOF`;
  return Buffer.from(pdf, "ascii");
}

async function expectBrowserToRecognize(page, upload) {
  const browserErrors = [];
  page.on("pageerror", error => browserErrors.push("PAGE: " + error.message));
  page.on("console", message => {
    if (message.type() === "error") browserErrors.push("CONSOLE: " + message.text());
  });
  page.on("requestfailed", request => browserErrors.push("REQUEST: " + request.url() + " — " + request.failure()?.errorText));
  await page.goto("http://127.0.0.1:5173");
  await page.locator("#file").setInputFiles(upload);
  try {
    await expect(page.locator("#run")).toBeEnabled({ timeout: 30_000 });
  } catch {
    throw new Error("Pulsante OCR rimasto disabilitato. Stato: " +
      await page.locator("#status").textContent() + "\\n" + browserErrors.join("\\n"));
  }
  await page.locator("#run").click();
  await expect(page.locator("#status")).toContainText("Completato", { timeout: 280_000 });
  const recognized = await page.locator("#output").textContent();
  expect(recognized).toMatch(/TURNI/i);
  expect(recognized).toMatch(/12345/);
}

test("runs real in-browser OCR on synthetic text image", async ({ page }) => {
  const pngBase64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1400;
    canvas.height = 320;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#111";
    ctx.font = "bold 100px Arial";
    ctx.textBaseline = "middle";
    ctx.fillText("TURNI GPG 12345", 60, 160);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await expectBrowserToRecognize(page, {
    name: "synthetic-ocr.png",
    mimeType: "image/png",
    buffer: Buffer.from(pngBase64, "base64")
  });
});

test("renders a PDF page and runs real in-browser OCR", async ({ page }) => {
  await expectBrowserToRecognize(page, {
    name: "synthetic-ocr.pdf",
    mimeType: "application/pdf",
    buffer: makeOnePagePdf()
  });
});
