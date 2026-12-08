import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

const fileInput = document.querySelector("#file");
const runButton = document.querySelector("#run");
const status = document.querySelector("#status");
const output = document.querySelector("#output");
const MAX_FILE_BYTES = 30 * 1024 * 1024;
let selectedFile = null;
let enginePromise = null;

fileInput.addEventListener("change", () => {
  selectedFile = fileInput.files?.[0] ?? null;
  runButton.disabled = !selectedFile;
  output.textContent = "";
  status.textContent = selectedFile ? `Pronto: ${selectedFile.name}` : "Seleziona un documento.";
});

async function getEngine() {
  if (!enginePromise) {
    // Load the large OCR engine only after the user starts recognition.
    // This keeps the initial page bundle lighter on mobile connections.
    enginePromise = import("@paddleocr/paddleocr-js")
      .then(({ PaddleOCR }) => PaddleOCR.create({
        // Explicit tiny names select the 49-language PP-OCRv6_tiny pair,
        // including Italian. Use a package-owned worker to keep OCR off UI thread.
        textDetectionModelName: "PP-OCRv6_tiny_det",
        textRecognitionModelName: "PP-OCRv6_tiny_rec",
        worker: true,
        ortOptions: {
          backend: "wasm",
          wasmPaths: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.3/dist/",
          numThreads: 1,
          simd: true
        }
      }))
      .catch((error) => {
        enginePromise = null;
        throw error;
      });
  }
  return enginePromise;
}

async function renderPdfPage(pdf, pageNumber, scale = 1.6) {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas non disponibile in questo browser.");
  await page.render({ canvasContext: context, viewport }).promise;
  return canvas;
}

async function runOcr() {
  if (!selectedFile) return;
  runButton.disabled = true;
  output.textContent = "";
  const pageImages = [];
  let pdfDocument = null;
  try {
    if (selectedFile.size > MAX_FILE_BYTES) {
      throw new Error("Per questa prova il documento deve essere inferiore a 30 MB.");
    }

    const isPdf = selectedFile.type === "application/pdf" || selectedFile.name.toLowerCase().endsWith(".pdf");
    if (isPdf) {
      status.textContent = "Apertura PDF nel browser…";
      const bytes = await selectedFile.arrayBuffer();
      pdfDocument = await pdfjsLib.getDocument({ data: bytes }).promise;
      if (pdfDocument.numPages > 6) {
        throw new Error("Per questa prova sono consentite al massimo 6 pagine.");
      }
      for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
        status.textContent = `Preparazione pagina ${pageNumber}/${pdfDocument.numPages}…`;
        pageImages.push(await renderPdfPage(pdfDocument, pageNumber));
      }
    } else if (selectedFile.type.startsWith("image/")) {
      pageImages.push(selectedFile);
    } else {
      throw new Error("Formato non supportato: scegli un PDF o un'immagine.");
    }

    status.textContent = "Caricamento motore OCR e modelli multilingue…";
    const engine = await getEngine();
    const recognized = [];
    let completedPages = 0;
    for (let index = 0; index < pageImages.length; index += 1) {
      status.textContent = `Riconoscimento pagina ${index + 1}/${pageImages.length}…`;
      try {
        const [result] = await engine.predict(pageImages[index]);
        const lines = (result?.items ?? []).map((item) => ({
          text: item.text,
          confidence: item.score,
          box: item.poly
        }));
        const confidenceValues = lines
          .map((line) => line.confidence)
          .filter((value) => Number.isFinite(value));
        const averageConfidence = confidenceValues.length
          ? confidenceValues.reduce((sum, value) => sum + value, 0) / confidenceValues.length
          : null;
        recognized.push({
          page: index + 1,
          status: "ok",
          lineCount: lines.length,
          averageConfidence,
          lines
        });
        completedPages += 1;
      } catch (error) {
        // A damaged or unusually complex page must not discard other pages.
        recognized.push({
          page: index + 1,
          status: "errore",
          error: error?.message ?? String(error),
          lineCount: 0,
          lines: []
        });
      }
    }
    output.textContent = JSON.stringify(recognized, null, 2);
    status.textContent = `Completato: ${completedPages}/${pageImages.length} pagine elaborate. Controlla il testo: questa prova non salva né conferma dati.`;
  } catch (error) {
    status.textContent = `Errore nella prova: ${error?.message ?? String(error)}`;
  } finally {
    if (pdfDocument) await pdfDocument.destroy().catch(() => {});
    for (const canvas of pageImages) {
      if (canvas instanceof HTMLCanvasElement) {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
    runButton.disabled = !selectedFile;
  }
}

runButton.addEventListener("click", runOcr);
