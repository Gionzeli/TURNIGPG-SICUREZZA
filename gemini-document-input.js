// Gate di sicurezza: Gemini non deve ricevere documenti originali finché
// la copia PDF realmente oscurata e verificata non è disponibile.
const LOCAL_REDACTION_VERIFIED = false;
export async function prepareGeminiInput(file, status) {
  if (!LOCAL_REDACTION_VERIFIED) {
    if (status) status.textContent = "Invio Gemini bloccato: oscuramento locale dei dati personali non ancora verificato.";
    throw new Error("Protezione privacy non attiva: il documento originale non viene inviato a Gemini. Attendere l'implementazione e la verifica dell'oscuramento locale.");
  }
  throw new Error("Percorso di invio non configurato: usare esclusivamente la copia redatta e verificata.");
}
