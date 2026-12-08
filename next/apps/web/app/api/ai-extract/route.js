import { extractCandidatesWithAI } from "../../../../api/src/ai-document-extractor.js";
import { redactAiText } from "../../../../api/src/ai-text-redaction.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 5;
const requestsByAddress = new Map();

function limited(address, now = Date.now()) {
  for (const [key, value] of requestsByAddress) {
    if (now - value.startedAt >= WINDOW_MS) requestsByAddress.delete(key);
  }
  const prior = requestsByAddress.get(address);
  if (!prior || now - prior.startedAt >= WINDOW_MS) {
    requestsByAddress.set(address, { startedAt: now, count: 1 });
    return false;
  }
  prior.count += 1;
  return prior.count > MAX_REQUESTS_PER_WINDOW;
}

export async function POST(request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Origine della richiesta non consentita." }, { status: 403 });
  }

  const length = Number(request.headers.get("content-length") || 0);
  if (length > 70_000) {
    return Response.json({ error: "Testo troppo grande per l'analisi AI." }, { status: 413 });
  }

  const address = (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
  if (limited(address)) {
    return Response.json({ error: "Limite temporaneo di richieste AI raggiunto. Riprova più tardi." }, {
      status: 429, headers: { "Retry-After": "900" }
    });
  }

  if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL) {
    return Response.json({ error: "Analisi AI non configurata sul servizio." }, { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Richiesta JSON non valida." }, { status: 400 });
  }

  if (body?.consent !== true) {
    return Response.json({ error: "Consenso AI esplicito richiesto." }, { status: 400 });
  }
  if (!Array.isArray(body.pages) || body.pages.length < 1 || body.pages.length > 6) {
    return Response.json({ error: "Sono consentite da 1 a 6 pagine di testo." }, { status: 400 });
  }
  if (!body.pages.every(page =>
    Number.isInteger(page?.pageNumber) && page.pageNumber >= 1 &&
    typeof page.text === "string" && page.text.length <= 12_000
  )) {
    return Response.json({ error: "Testo pagina non valido." }, { status: 400 });
  }
  const identifiers = Array.isArray(body.identifiers)
    ? body.identifiers.filter(value => typeof value === "string").slice(0, 4)
    : [];
  if (body.pages.reduce((total, page) => total + page.text.length, 0) > 48_000) {
    return Response.json({ error: "Il testo complessivo supera il limite consentito." }, { status: 413 });
  }
  const pages = body.pages.map(page => ({
    pageNumber: page.pageNumber,
    text: redactAiText(page.text, identifiers)
  }));

  try {
    const candidates = await extractCandidatesWithAI(pages, {
      apiKey: process.env.OPENAI_API_KEY,
      model: process.env.OPENAI_MODEL
    });
    return Response.json({ candidates }, {
      headers: { "Cache-Control": "private, no-store" }
    });
  } catch (error) {
    return Response.json({
      error: error?.message?.startsWith("AI cloud HTTP")
        ? "Il servizio AI non ha completato la richiesta."
        : "Analisi AI non riuscita. I dati locali non sono stati modificati."
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
