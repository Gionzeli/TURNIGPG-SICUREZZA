import { requireConfiguredLocalApiAccess } from "@/lib/local-prototype-guard";

export const runtime = "nodejs";

export async function POST(request) {
  const blocked = requireConfiguredLocalApiAccess();
  if (blocked) return blocked;
  const apiBase = process.env.API_BASE_URL;
  const apiToken = process.env.API_TOKEN;
  if (!apiBase || !apiToken) {
    return Response.json({ error: "API_BASE_URL o API_TOKEN non configurati sul server web" }, { status: 503 });
  }
  try {
    const incoming = await request.formData();
    const outgoing = new FormData();
    for (const [key, value] of incoming.entries()) outgoing.append(key, value);
    const upstream = await fetch(new URL("/api/documents", apiBase), {
      method: "POST",
      headers: { Authorization: "Bearer " + apiToken },
      body: outgoing,
      cache: "no-store"
    });
    const body = await upstream.json().catch(() => ({ error: "Risposta non valida dal servizio documenti" }));
    return Response.json(body, { status: upstream.status });
  } catch {
    return Response.json({ error: "Servizio documenti non raggiungibile" }, { status: 502 });
  }
}
