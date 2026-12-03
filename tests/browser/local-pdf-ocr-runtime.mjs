function makeSyntheticPdf() {
  const stream = "BT /F1 18 Tf 50 100 Td (PDF TEXT EXTRACTION OK) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, "0") + " 00000 n \n";
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}
async function run() {
  if (!window.pdfjsLib || !window.Tesseract?.createWorker) throw new Error("Runtime PDF.js/Tesseract non caricato.");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.js";
  const pdf = await pdfjsLib.getDocument({ data: makeSyntheticPdf(), useWorkerFetch: false, isEvalSupported: false }).promise;
  const page = await pdf.getPage(1);
  const extracted = (await page.getTextContent()).items.map(item => item.str).join(" ");
  if (!extracted.includes("PDF TEXT EXTRACTION OK")) throw new Error("PDF.js non ha estratto il testo sintetico: " + extracted);
  const canvas = document.createElement("canvas");
  canvas.width = 700; canvas.height = 140;
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff"; context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000"; context.font = "bold 54px Arial"; context.fillText("LOCAL OCR OK", 18, 92);
  const worker = await Tesseract.createWorker(["eng"], 1, {
    workerPath: "/vendor/tesseract/worker.min.js",
    corePath: "/vendor/tesseract/core/",
    langPath: "/vendor/tesseract/lang/",
    logger: () => {}
  });
  try {
    const result = await worker.recognize(canvas);
    const recognized = String(result?.data?.text || "").toUpperCase().replace(/[^A-Z]/g, "");
    if (!recognized.includes("LOCALOCR") && !recognized.includes("LOCALOCROK")) {
      throw new Error("Tesseract non ha riconosciuto il testo sintetico: " + result?.data?.text);
    }
  } finally {
    await worker.terminate();
  }
  // Inject a deterministic local Paddle adapter for this browser fixture.
  // Tesseract was exercised independently above; the production app invokes it
  // as a separate corroboration pass when the payslip parser needs it.
  let paddleCalls = 0;
  window.LocalPaddleOCR = {
    createOffline: async () => ({
      predict: async () => {
        paddleCalls++;
        return [{ items: [{ text: "LOCAL OCR OK", score: 0.99, poly: [[18, 40], [300, 40], [300, 95], [18, 95]] }] }];
      }
    })
  };
  await import("../../local-reader.js");
  const paddleText = await window.LocalDocAI.ocrPayslipImages([canvas]);
  const paddleNormalized = String(paddleText).toUpperCase().replace(/[^A-Z]/g, "");
  if (!paddleNormalized.includes("LOCALOCROK") || paddleCalls !== 1) {
    throw new Error("L'adapter PaddleOCR non ha restituito il testo sintetico o non è stato invocato: " + paddleText);
  }
  document.querySelector("#result").dataset.result = "pass";
  document.querySelector("#result").textContent = "PASS — PDF.js, Tesseract e adapter PaddleOCR busta paga locali funzionano.";
}
run().catch(error => {
  const output = document.querySelector("#result");
  output.dataset.result = "fail";
  output.textContent = error?.stack || String(error);
});
