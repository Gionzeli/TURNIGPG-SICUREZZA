// Controllo locale del formato e della dimensione prima dell'invio diretto a Gemini.
const MAX_BYTES = 12 * 1024 * 1024;
export async function prepareGeminiInput(file, status) {
  if (!(file instanceof Blob) || !file.size) throw new Error("Documento vuoto o non valido.");
  const name = String(file.name || "").toLowerCase();
  let mime = String(file.type || "").toLowerCase();
  if (mime === "application/pdf" || name.endsWith(".pdf")) mime = "application/pdf";
  else if (mime === "image/jpeg" || mime === "image/png" || mime === "image/webp") {}
  else if (/\.jpe?g$/.test(name)) mime = "image/jpeg";
  else if (/\.png$/.test(name)) mime = "image/png";
  else if (/\.webp$/.test(name)) mime = "image/webp";
  else throw new Error("Formato non supportato: usa PDF, JPG, PNG o WEBP.");
  if (file.size > MAX_BYTES) throw new Error("Documento troppo grande per l'invio Gemini gratuito: limite locale 12 MB.");
  if (status) status.textContent = "File pronto: invio diretto a Gemini…";
  const original = new Blob([file], { type: mime });
  return { pages: [original], directGemini: true, mimeType: mime, sizeBytes: original.size };
}
