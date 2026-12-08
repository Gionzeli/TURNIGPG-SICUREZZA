export async function forwardDocumentAction(request, action) {
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) {
    return Response.json({ error: "Servizio documenti non configurato sul server" }, { status: 503 });
  }
  const cookie = request.headers.get("cookie");
  if (!cookie) return Response.json({ error: "Sessione richiesta" }, { status: 401 });

  try {
    const headers = { Cookie: cookie };
    const origin = request.headers.get("origin");
    if (origin) headers.Origin = origin;
    headers["Content-Type"] = "application/json";
    const upstream = await fetch(new URL("/api/documents/" + action, apiBase), {
      method: "POST",
      headers,
      body: await request.text(),
      cache: "no-store"
    });
    const body = await upstream.json().catch(() => ({ error: "Risposta non valida dal servizio documenti" }));
    return Response.json(body, {
      status: upstream.status,
      headers: { "Cache-Control": "no-store" }
    });
  } catch {
    return Response.json({ error: "Servizio documenti non raggiungibile" }, { status: 502 });
  }
}
