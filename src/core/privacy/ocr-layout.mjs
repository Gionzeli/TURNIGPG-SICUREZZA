/**
 * Normalizza le parole restituite da Tesseract.js senza alterare il testo OCR.
 * Le coordinate sono espresse nel sistema pixel dell'immagine passata a Tesseract.
 * Non identifica PII e non autorizza da solo alcuna redazione o invio remoto.
 */
export function normalizeOcrWords(words, imageWidth, imageHeight) {
  const width = Number(imageWidth);
  const height = Number(imageHeight);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new TypeError("Dimensioni immagine OCR non valide.");
  }
  if (!Array.isArray(words)) return [];
  return words.flatMap((word) => {
    const text = String(word?.text ?? "").trim();
    const confidence = Number(word?.confidence);
    const box = word?.bbox || {};
    const x0 = Number(box.x0), y0 = Number(box.y0);
    const x1 = Number(box.x1), y1 = Number(box.y1);
    if (!text || ![x0,y0,x1,y1].every(Number.isFinite)) return [];
    if (x1 <= x0 || y1 <= y0) return [];
    if (x0 < 0 || y0 < 0 || x1 > width || y1 > height) return [];
    return [{
      text,
      confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(100, confidence)) : null,
      bbox: { x0, y0, x1, y1 }
    }];
  });
}

/**
 * Controllo strutturale minimo: non certifica che tutte le parole siano state
 * riconosciute né che le aree sensibili siano state individuate.
 */
export function validateOcrLayout(layout, imageWidth, imageHeight) {
  const width = Number(imageWidth), height = Number(imageHeight);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) return false;
  if (!Array.isArray(layout) || layout.length === 0) return false;
  return layout.every((item) => {
    const b = item?.bbox;
    return typeof item?.text === "string" && item.text.length > 0 &&
      b && [b.x0,b.y0,b.x1,b.y1].every(Number.isFinite) &&
      b.x0 >= 0 && b.y0 >= 0 && b.x1 > b.x0 && b.y1 > b.y0 &&
      b.x1 <= width && b.y1 <= height;
  });
}

/**
 * Proietta un rettangolo in pixel nel sistema normalizzato della pagina (0..1).
 * Mantiene anche le coordinate originali: la proiezione non sostituisce la
 * geometria sorgente e non è una redazione.
 */
export function normalizeOcrBox(box, imageWidth, imageHeight) {
  const width = Number(imageWidth), height = Number(imageHeight);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) return null;
  const x0=Number(box?.x0), y0=Number(box?.y0), x1=Number(box?.x1), y1=Number(box?.y1);
  if (![x0,y0,x1,y1].every(Number.isFinite) || x0<0 || y0<0 || x1<=x0 || y1<=y0 || x1>width || y1>height) return null;
  return { x0:x0/width, y0:y0/height, x1:x1/width, y1:y1/height };
}

/** Aggiunge coordinate normalizzate alle parole OCR senza alterare bbox in pixel. */
export function addNormalizedOcrCoordinates(words, imageWidth, imageHeight) {
  if (!Array.isArray(words)) return [];
  return words.flatMap(word => {
    const normalized = normalizeOcrBox(word?.bbox, imageWidth, imageHeight);
    return normalized ? [{ ...word, normalized }] : [];
  });
}
