import { requireConfiguredLocalApiAccess } from "@/lib/local-prototype-guard";

export const runtime = "nodejs";

function validId(value) {
  return /^[0-9a-f-]{36}$/i.test(value);
}

async function forward(request, id, method) {
  const blocked = requireConfiguredLocalApiAccess();
  if (blocked) return blocked;
  const apiBase = process.env.API_BASE_URL;
  const apiToken = process.env.API_TOKEN;
  if (!apiBase || !apiToken) {
    return Response.json({ error: "Servizio documenti non configurato sul server" }, { status: 503 });
  }
  if (!validId(id)) return Response.json({ error: "Identificativo documento non valido" }, { status: 400 });
  try {
    const headers = { Authorization: "Bearer " + apiToken };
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

export async function GET(request, { params }) {
  const { id } = await params;
  return forward(request, id, "GET");
}

export async function PATCH(request, { params }) {
  const { id } = await params;
  return forward(request, id, "PATCH");
}
