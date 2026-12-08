import { PaddleOCR } from "@paddleocr/paddleocr-js";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

const fileInput = document.querySelector("#file");
const runButton = document.querySelector("#run");
const status = document.querySelector("#status");
const output = document.querySelector("#output");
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
    enginePromise = PaddleOCR.create({
      lang: "it",
      ocrVersion: "PP-OCRv6",
      textDetectionModelName: "PP-OCRv6_tiny_det",
      textRecognitionModelName: "PP-OCRv6_tiny_rec",
      ortOptions: { backend: "wasm", numThreads: 1, simd: true }
    }).catch((error) => {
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
  await page.render({ canvasContext: context, viewport }).promise;
  return canvas;
}

async function runOcr() {
  if (!selectedFile) return;
  runButton.disabled = true;
  output.textContent = "";
  try {
    status.textContent = "Caricamento motore OCR e modello italiano…";
    const engine = await getEngine();
    const isPdf = selectedFile.type === "application/pdf" || selectedFile.name.toLowerCase().endsWith(".pdf");
    const pageImages = [];
    if (isPdf) {
      status.textContent = "Apertura PDF nel browser…";
      const bytes = await selectedFile.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
      if (pdf.numPages > 6) throw new Error("Per questa prova sono consentite al massimo 6 pagine.");
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        status.textContent = `Preparazione pagina ${pageNumber}/${pdf.numPages}…`;
        pageImages.push(await renderPdfPage(pdf, pageNumber));
      }
    } else {
      pageImages.push(selectedFile);
    }

    const recognized = [];
    for (let index = 0; index < pageImages.length; index += 1) {
      status.textContent = `Riconoscimento OCR pagina ${index + 1}/${pageImages.length}…`;
      const [result] = await engine.predict(pageImages[index]);
      const lines = (result?.items ?? []).map((item) => ({
        text: item.text,
        confidence: item.score,
        box: item.poly
      }));
      recognized.push({ page: index + 1, lines });
    }
    output.textContent = JSON.stringify(recognized, null, 2);
    status.textContent = "Completato. Controlla il testo: questa prova non salva né conferma dati.";
  } catch (error) {
    status.textContent = `Errore nella prova: ${error?.message ?? String(error)}`;
  } finally {
    runButton.disabled = !selectedFile;
  }
}

runButton.addEventListener("click", runOcr);
