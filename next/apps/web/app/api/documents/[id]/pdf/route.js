export const runtime = "nodejs";

const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(request, { params }) {
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "Identificativo documento non valido" }, { status: 400 });
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return Response.json({ error: "Servizio documenti non configurato sul server" }, { status: 503 });
  const cookie = request.headers.get("cookie");
  if (!cookie) return Response.json({ error: "Sessione richiesta" }, { status: 401 });

  try {
    const headers = { Cookie: cookie };
    const upstream = await fetch(new URL("/api/documents/" + encodeURIComponent(id) + "/pdf", apiBase), {
      method: "GET", headers, cache: "no-store"
    });
    const responseHeaders = new Headers({ "Cache-Control": "private, no-store" });
    for (const name of ["content-type", "content-disposition", "content-length"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: responseHeaders
    });
  } catch {
    return Response.json({ error: "Servizio documenti non raggiungibile" }, { status: 502 });
  }
}
