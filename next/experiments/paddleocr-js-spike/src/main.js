import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

const fileInput = document.querySelector("#file");
const runButton = document.querySelector("#run");
const status = document.querySelector("#status");
const output = document.querySelector("#output");
const copyButton = document.querySelector("#copy");
const downloadButton = document.querySelector("#download");
const MAX_FILE_BYTES = 30 * 1024 * 1024;
let selectedFile = null;
let enginePromise = null;

fileInput.addEventListener("change", () => {
  selectedFile = fileInput.files?.[0] ?? null;
  runButton.disabled = !selectedFile;
  output.textContent = "";
  copyButton.disabled = true;
  downloadButton.disabled = true;
  status.textContent = selectedFile ? `Pronto: ${selectedFile.name}` : "Seleziona un documento.";
});

async function getLocalModelAsset(modelName) {
  const modelUrl = new URL(`${import.meta.env.BASE_URL}models/${modelName}.tar`, window.location.origin).href;
  const cacheKey = new Request(modelUrl);
  let response = null;

  try {
    const cache = await caches.open("turnigpg-ocr-models-v1");
    response = await cache.match(cacheKey);
    if (!response) {
      status.textContent = `Scaricamento modello ${modelName} (una tantum)…`;
      response = await fetch(modelUrl, { cache: "no-cache" });
      if (!response.ok) throw new Error(`Modello ${modelName}: HTTP ${response.status}`);
      await cache.put(cacheKey, response.clone()).catch(() => {});
    }
  } catch {
    if (!response?.ok) {
      response = await fetch(modelUrl);
      if (!response.ok) {
        throw new Error(`Impossibile scaricare il modello locale ${modelName} (HTTP ${response.status}). Controlla rete e riprova.`);
      }
    }
  }

  return URL.createObjectURL(await response.blob());
}

async function getEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      const [detAssetUrl, recAssetUrl] = await Promise.all([
        getLocalModelAsset("PP-OCRv6_tiny_det"),
        getLocalModelAsset("PP-OCRv6_tiny_rec")
      ]);
      try {
        const { PaddleOCR } = await import("@paddleocr/paddleocr-js");
        return await PaddleOCR.create({
          textDetectionModelName: "PP-OCRv6_tiny_det",
          textDetectionModelAsset: { url: detAssetUrl },
          textRecognitionModelName: "PP-OCRv6_tiny_rec",
          textRecognitionModelAsset: { url: recAssetUrl },
          worker: true,
          ortOptions: {
            backend: "wasm",
            wasmPaths: new URL(`${import.meta.env.BASE_URL}ort/`, window.location.origin).href,
            numThreads: 1,
            simd: true
          }
        });
      } finally {
        URL.revokeObjectURL(detAssetUrl);
        URL.revokeObjectURL(recAssetUrl);
      }
    })().catch((error) => {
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

    status.textContent = "Avvio motore OCR locale e modelli…";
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
    copyButton.disabled = !output.textContent;
    downloadButton.disabled = !output.textContent;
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


async function copyExtractedText() {
  const textToCopy = output.textContent.trim();
  if (!textToCopy) {
    status.textContent = "Non c'è ancora testo da copiare. Esegui prima il riconoscimento.";
    return;
  }
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(textToCopy);
    } else {
      const temporary = document.createElement("textarea");
      temporary.value = textToCopy;
      temporary.setAttribute("readonly", "");
      temporary.style.position = "fixed";
      temporary.style.opacity = "0";
      document.body.appendChild(temporary);
      temporary.select();
      temporary.setSelectionRange(0, temporary.value.length);
      const copied = document.execCommand("copy");
      temporary.remove();
      if (!copied) throw new Error("Copia non consentita dal browser");
    }
    status.textContent = "Testo copiato! Torna in ChatGPT e tieni premuto nel messaggio per incollarlo.";
  } catch (error) {
    status.textContent = "Copia non riuscita. Tieni premuto sul testo estratto, seleziona tutto e scegli Copia.";
  }
}

copyButton.addEventListener("click", copyExtractedText);


function downloadExtractedText() {
  const textToSave = output.textContent.trim();
  if (!textToSave) {
    status.textContent = "Non c'è ancora testo da salvare. Esegui prima il riconoscimento.";
    return;
  }
  const baseName = (selectedFile?.name ?? "risultato-ocr").replace(/\\.[^.]+$/, "").replace(/[^a-z0-9_-]+/gi, "-");
  const blob = new Blob([textToSave], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${baseName || "risultato-ocr"}-testo-estratto.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status.textContent = "File TXT scaricato. Ora allegalo a questa chat con il pulsante +.";
}

downloadButton.addEventListener("click", downloadExtractedText);
