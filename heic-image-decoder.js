// Decodifica immagini HEIC/HEIF in JPEG in memoria, prima dell'OCR esistente.
// Il file originale non viene modificato né caricato su servizi esterni.
let decoderPromise;
async function loadDecoder() {
  if (!decoderPromise) decoderPromise = import("https://cdn.jsdelivr.net/npm/heic2any@0.0.4/+esm")
    .then(module => module.default || module);
  return decoderPromise;
}
export async function decodeHeicImage(file, status) {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("Immagine HEIC/HEIF non valida.");
  }
  status && (status.textContent = "Conversione locale immagine HEIC/HEIF…");
  try {
    const convert = await loadDecoder();
    const converted = await convert({ blob: file, toType: "image/jpeg", quality: 0.92 });
    const blob = Array.isArray(converted) ? converted[0] : converted;
    if (!(blob instanceof Blob) || !blob.size) {
      throw new Error("Il decoder non ha prodotto un'immagine leggibile.");
    }
    return new File([blob], String(file.name || "immagine").replace(/\.(heic|heif)$/i, ".jpg"), {
      type: "image/jpeg",
      lastModified: Number(file.lastModified) || Date.now()
    });
  } catch (error) {
    throw new Error("Non riesco a convertire questa immagine HEIC/HEIF sul dispositivo. Prova a esportarla in JPG. Dettaglio: " + (error?.message || "decoder non disponibile"));
  }
}
