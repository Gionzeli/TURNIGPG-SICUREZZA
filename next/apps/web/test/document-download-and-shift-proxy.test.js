import test from "node:test";
import assert from "node:assert/strict";
import { GET as downloadPdf } from "../app/api/documents/[id]/pdf/route.js";
import { POST as calculateShifts } from "../app/api/documents/[id]/calculate-shifts/route.js";

const documentId = "123e4567-e89b-12d3-a456-426614174000";

test("PDF download proxy requires an authenticated session", async () => {
  const previous = process.env.API_BASE_URL;
  process.env.API_BASE_URL = "http://localhost:4000";
  try {
    const response = await downloadPdf(new Request("http://localhost/api/documents/" + documentId + "/pdf"), { params: Promise.resolve({ id: documentId }) });
    assert.equal(response.status, 401);
  } finally {
    if (previous === undefined) delete process.env.API_BASE_URL;
    else process.env.API_BASE_URL = previous;
  }
});

test("PDF download proxy preserves PDF bytes and safe download headers", async t => {
  const previous = process.env.API_BASE_URL;
  process.env.API_BASE_URL = "http://localhost:4000";
  const bytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
  let captured;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    captured = { url: String(url), options };
    return new Response(bytes, { status: 200, headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="cedolino.pdf"',
      "Content-Length": String(bytes.length)
    }});
  });
  try {
    const request = new Request("http://localhost/api/documents/" + documentId + "/pdf", {
      headers: { cookie: "turni_session=session-secret" }
    });
    const response = await downloadPdf(request, { params: Promise.resolve({ id: documentId }) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/pdf");
    assert.equal(response.headers.get("content-disposition"), 'attachment; filename="cedolino.pdf"');
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
    assert.equal(captured.url, "http://localhost:4000/api/documents/" + documentId + "/pdf");
    assert.equal(captured.options.headers.Cookie, "turni_session=session-secret");
    assert.equal(captured.options.cache, "no-store");
  } finally {
    if (previous === undefined) delete process.env.API_BASE_URL;
    else process.env.API_BASE_URL = previous;
  }
});

test("shift calculation proxy forwards the authenticated same-origin request", async t => {
  const previous = process.env.API_BASE_URL;
  process.env.API_BASE_URL = "http://localhost:4000";
  let captured;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    captured = { url: String(url), options };
    return Response.json({ totals: { totalHours: 8 } });
  });
  try {
    const request = new Request("http://localhost/api/documents/" + documentId + "/calculate-shifts", {
      method: "POST",
      headers: {
        cookie: "turni_session=session-secret",
        origin: "http://localhost:3000",
        "content-type": "application/json"
      },
      body: "{}"
    });
    const response = await calculateShifts(request, { params: Promise.resolve({ id: documentId }) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { totals: { totalHours: 8 } });
    assert.equal(captured.url, "http://localhost:4000/api/documents/" + documentId + "/calculate-shifts");
    assert.equal(captured.options.method, "POST");
    assert.equal(captured.options.headers.Cookie, "turni_session=session-secret");
    assert.equal(captured.options.headers.Origin, "http://localhost:3000");
    assert.deepEqual(JSON.parse(captured.options.body), {});
  } finally {
    if (previous === undefined) delete process.env.API_BASE_URL;
    else process.env.API_BASE_URL = previous;
  }
});
