import { requireConfiguredLocalApiAccess } from "@/lib/local-prototype-guard";

export const runtime = "nodejs";

const UUID = /^[0-9a-f-]{36}$/i;

export async function PATCH(request, { params }) {
  const blocked = requireConfiguredLocalApiAccess();
  if (blocked) return blocked;
  const { id, candidateId } = await params;
  if (!UUID.test(id) || !UUID.test(candidateId)) {
    return Response.json({ error: "Identificativo non valido" }, { status: 400 });
  }
  const apiBase = process.env.API_BASE_URL;
  const apiToken = process.env.API_TOKEN;
  if (!apiBase || !apiToken) {
    return Response.json({ error: "Servizio documenti non configurato sul server" }, { status: 503 });
  }
  try {
    const payload = await request.json();
    const upstream = await fetch(new URL(
      "/api/documents/" + encodeURIComponent(id) + "/candidates/" + encodeURIComponent(candidateId),
      apiBase
    ), {
      method: "PATCH",
      headers: {
        Authorization: "Bearer " + apiToken,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      cache: "no-store"
    });
    const body = await upstream.json().catch(() => ({ error: "Risposta non valida dal servizio documenti" }));
    return Response.json(body, { status: upstream.status });
  } catch {
    return Response.json({ error: "Servizio documenti non raggiungibile" }, { status: 502 });
  }
}
