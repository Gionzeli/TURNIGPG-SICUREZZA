export const runtime = "nodejs";

export async function POST(request) {
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return Response.json({ error: "API_BASE_URL non configurato sul server web" }, { status: 503 });
  const cookie = request.headers.get("cookie");
  const origin = request.headers.get("origin");
  if (!cookie) return Response.json({ error: "Sessione richiesta" }, { status: 401 });
  try {
    const incoming = await request.formData();
    const outgoing = new FormData();
    for (const [key, value] of incoming.entries()) outgoing.append(key, value);
    const headers = { Cookie: cookie };
    if (origin) headers.Origin = origin;
    const upstream = await fetch(new URL("/api/documents", apiBase), {
      method: "POST", headers, body: outgoing, cache: "no-store"
    });
    const body = await upstream.json().catch(() => ({ error: "Risposta non valida dal servizio documenti" }));
    return Response.json(body, { status: upstream.status });
  } catch {
    return Response.json({ error: "Servizio documenti non raggiungibile" }, { status: 502 });
  }
}
