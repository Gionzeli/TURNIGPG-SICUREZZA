export const runtime = "nodejs";

const UUID = /^[0-9a-f-]{36}$/i;
async function forward(request, id, method) {
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return Response.json({ error: "Servizio documenti non configurato sul server" }, { status: 503 });
  if (!UUID.test(id)) return Response.json({ error: "Identificativo documento non valido" }, { status: 400 });
  const cookie = request.headers.get("cookie");
  if (!cookie) return Response.json({ error: "Sessione richiesta" }, { status: 401 });
  try {
    const headers = { Cookie: cookie };
    const origin = request.headers.get("origin");
    if (origin) headers.Origin = origin;
    const options = { method, headers, cache: "no-store" };
    if (method === "PATCH") {
      headers["Content-Type"] = "application/json";
      options.body = await request.text();
    }
    const upstream = await fetch(new URL("/api/documents/" + encodeURIComponent(id), apiBase), options);
    const body = await upstream.json().catch(() => ({ error: "Risposta non valida dal servizio documenti" }));
    return Response.json(body, { status: upstream.status });
  } catch {
    return Response.json({ error: "Servizio documenti non raggiungibile" }, { status: 502 });
  }
}
export async function GET(request, { params }) { const { id } = await params; return forward(request, id, "GET"); }
export async function PATCH(request, { params }) { const { id } = await params; return forward(request, id, "PATCH"); }
export async function DELETE(request, { params }) { const { id } = await params; return forward(request, id, "DELETE"); }
