/**
 * Consulente del lavoro Gemini — fase 2, modulo indipendente.
 * Solo quesiti testuali. Nessun accesso a PDF, turni, cedolini, storage o lettori.
 * API key passata dal chiamante e mantenuta in memoria dal chiamante.
 */
export const CONSULTANT_SCOPE = Object.freeze({
  contract: "CCNL Vigilanza privata e Servizi di sicurezza (HV17)",
  sectors: ["GPG", "vigilanza privata", "servizi di sicurezza", "portierato"],
  documents: false,
  effectiveDatePolicy: "Dichiara sempre la decorrenza e la versione della fonte; se non verificabile, segnala il limite."
});

const SYSTEM_INSTRUCTION = `Sei un consulente informativo del lavoro italiano, specializzato esclusivamente in GPG, vigilanza privata, servizi di sicurezza e portierato, con riferimento primario al CCNL HV17.
Rispondi in italiano, in modo chiaro e pratico. Distingui sempre: (1) norma/CCNL e articolo o fonte, (2) decorrenza/periodo di validità, (3) interpretazione e calcolo esemplificativo, (4) cosa va verificato nel caso concreto.
Non inventare articoli, tabelle, aliquote, importi, sentenze o fonti. Se non hai una fonte verificabile o la domanda dipende da accordi territoriali/aziendali, dichiaralo e indica esattamente cosa manca. Non presentare una risposta generica come parere legale definitivo.
Rifiuta richieste fuori da lavoro/CCNL/diritti e obblighi nei settori indicati, e reindirizza al perimetro.
Se l'utente incolla dati personali, invita a rimuoverli; non chiedere codice fiscale, IBAN, matricola o documenti.
Questo è un assistente informativo: non sostituisce consulente del lavoro, sindacato o legale.
Non chiedere né accettare file PDF o immagini, non estrarre cedolini o turni, non leggere né modificare registri dell'app, e non calcolare/registrare risultati nei lettori operativi.`;

export function buildConsultantContents(question, history = []) {
  const q = String(question ?? "").trim();
  if (q.length < 3) throw new Error("Scrivi una domanda di almeno 3 caratteri.");
  if (q.length > 12000) throw new Error("Domanda troppo lunga (massimo 12.000 caratteri).");
  const turns = Array.isArray(history) ? history.slice(-8).filter(x =>
    x && ["user", "model"].includes(x.role) && typeof x.text === "string"
  ).map(x => ({ role: x.role, parts: [{ text: x.text.slice(0, 4000) }] })) : [];
  turns.push({ role: "user", parts: [{ text: q }] });
  return turns;
}

export async function askLaborConsultant({ apiKey, question, history = [], model = "gemini-2.5-flash", fetchImpl = globalThis.fetch } = {}) {
  const key = String(apiKey ?? "").trim();
  if (!key || !/^[A-Za-z0-9_\-]{20,}$/.test(key)) throw new Error("Inserisci una API key Gemini valida; non viene salvata dal modulo.");
  if (typeof fetchImpl !== "function") throw new Error("Fetch non disponibile in questo browser.");
  if (!/^gemini-[a-z0-9.-]+$/.test(model)) throw new Error("Modello Gemini non valido.");
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent";
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents: buildConsultantContents(question, history),
      generationConfig: { temperature: 0.2, maxOutputTokens: 1800 },
      tools: [{ googleSearch: {} }]
    })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload?.error?.message || "Errore chiamata Gemini (" + response.status + ").";
    throw new Error(String(message).slice(0, 400));
  }
  const answer = (payload?.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("\n").trim();
  if (!answer) throw new Error("Gemini non ha restituito una risposta testuale.");
  const grounding = payload?.candidates?.[0]?.groundingMetadata || {};
  const sources = (grounding.groundingChunks || []).map(x => x?.web).filter(x => x?.uri).map(x => ({
    title: String(x.title || x.uri).slice(0, 180), uri: String(x.uri), domain: String(x.domain || "")
  })).slice(0, 12);
  const searchQueries = (grounding.webSearchQueries || []).map(x => String(x).slice(0, 180)).slice(0, 8);
  return { answer, model, sources, searchQueries, grounded: sources.length > 0,
    disclaimer: sources.length ? "Risposta informativa con fonti di ricerca: controlla sempre decorrenza e applicabilità al caso concreto." : "Attenzione: Gemini non ha restituito fonti verificabili per questa risposta. Non considerarla una conclusione contrattuale certa." };
}

export function consultantPrivacyNotice() {
  return "La domanda testuale viene inviata a Google Gemini tramite API. Non allegare PDF, cedolini, turni o dati identificativi. La chiave API è fornita dal chiamante e questo modulo non la salva. Verifica le condizioni e la gestione dei dati del servizio Google prima dell'uso.";
}
