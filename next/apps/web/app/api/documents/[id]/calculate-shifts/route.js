export const runtime = "nodejs";

const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(request, { params }) {
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "Identificativo documento non valido" }, { status: 400 });
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return Response.json({ error: "Servizio documenti non configurato sul server" }, { status: 503 });
  const cookie = request.headers.get("cookie");
  if (!cookie) return Response.json({ error: "Sessione richiesta" }, { status: 401 });

  try {
    const headers = { Cookie: cookie, "Content-Type": "application/json" };
    const origin = request.headers.get("origin");
    if (origin) headers.Origin = origin;
    const upstream = await fetch(new URL("/api/documents/" + encodeURIComponent(id) + "/calculate-shifts", apiBase), {
      method: "POST",
      headers,
      body: await request.text(),
      cache: "no-store"
    });
    const body = await upstream.json().catch(() => ({ error: "Risposta non valida dal servizio documenti" }));
    return Response.json(body, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Servizio documenti non raggiungibile" }, { status: 502 });
  }
}
