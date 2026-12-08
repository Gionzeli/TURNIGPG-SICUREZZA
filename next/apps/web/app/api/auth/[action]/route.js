export const runtime = "nodejs";

const ACTIONS = new Set(["login", "logout", "logout-all", "me"]);
async function forward(request, action, method) {
  if (!ACTIONS.has(action) || (method === "GET" && action !== "me") || (method === "POST" && action === "me")) {
    return Response.json({ error: "Operazione non valida" }, { status: 404 });
  }
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return Response.json({ error: "Servizio autenticazione non configurato" }, { status: 503 });
  const headers = {};
  const cookie = request.headers.get("cookie");
  const origin = request.headers.get("origin");
  if (cookie) headers.Cookie = cookie;
  if (origin) headers.Origin = origin;
  const options = { method, headers, cache: "no-store" };
  if (method === "POST") {
    headers["Content-Type"] = "application/json";
    options.body = await request.text();
  }
  try {
    const upstream = await fetch(new URL("/api/auth/" + action, apiBase), options);
    if (upstream.status === 204) {
      const responseHeaders = new Headers();
      const setCookie = upstream.headers.get("set-cookie");
      if (setCookie) responseHeaders.set("Set-Cookie", setCookie);
      return new Response(null, { status: 204, headers: responseHeaders });
    }
    const body = await upstream.json().catch(() => ({ error: "Risposta non valida dal servizio autenticazione" }));
    const responseHeaders = new Headers({ "Cache-Control": "no-store" });
    const setCookie = upstream.headers.get("set-cookie");
    if (setCookie) responseHeaders.set("Set-Cookie", setCookie);
    return Response.json(body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return Response.json({ error: "Servizio autenticazione non raggiungibile" }, { status: 502 });
  }
}

export async function GET(request, { params }) {
  const { action } = await params;
  return forward(request, action, "GET");
}
export async function POST(request, { params }) {
  const { action } = await params;
  return forward(request, action, "POST");
}
