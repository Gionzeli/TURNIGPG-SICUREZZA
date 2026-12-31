// Decodifica immagini HEIC/HEIF in JPEG in memoria, prima dell'OCR esistente.
// Il file originale non viene modificato né caricato su servizi esterni.
let decoderPromise;
async function loadDecoder() {
  if (typeof window !== "undefined" && typeof window.heic2any === "function") return window.heic2any;
  if (!decoderPromise) decoderPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js";
    script.async = true;
    script.onload = () => typeof window.heic2any === "function"
      ? resolve(window.heic2any)
      : reject(new Error("Libreria HEIC caricata ma non disponibile."));
    script.onerror = () => reject(new Error("Impossibile caricare il decoder HEIC."));
    document.head.appendChild(script);
  }).catch(error => {
    decoderPromise = null;
    throw error;
  });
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
