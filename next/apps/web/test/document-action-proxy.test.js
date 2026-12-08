import test from "node:test";
import assert from "node:assert/strict";
import { forwardDocumentAction } from "../app/api/documents/forward-action.js";

test("document action proxy rejects requests without a session cookie", async () => {
  const previous = process.env.API_BASE_URL;
  process.env.API_BASE_URL = "http://localhost:4000";
  const request = new Request("http://localhost/api/documents/compare", { method: "POST", body: "{}" });
  try {
    const response = await forwardDocumentAction(request, "compare");
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Sessione richiesta" });
  } finally {
    if (previous === undefined) delete process.env.API_BASE_URL;
    else process.env.API_BASE_URL = previous;
  }
});

test("document action proxy forwards session, origin and JSON without caching", async t => {
  const previous = process.env.API_BASE_URL;
  process.env.API_BASE_URL = "http://localhost:4000";
  let captured;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    captured = { url: String(url), options };
    return Response.json({ report: { status: "matched" } }, { status: 200 });
  });
  const request = new Request("http://localhost/api/documents/compare", {
    method: "POST",
    headers: {
      cookie: "turni_session=session-secret",
      origin: "http://localhost:3000",
      "content-type": "application/json"
    },
    body: JSON.stringify({ shiftDocumentId: "shift-id", payslipDocumentId: "payslip-id" })
  });
  try {
    const response = await forwardDocumentAction(request, "compare");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { report: { status: "matched" } });
    assert.equal(captured.url, "http://localhost:4000/api/documents/compare");
    assert.equal(captured.options.method, "POST");
    assert.equal(captured.options.headers.Cookie, "turni_session=session-secret");
    assert.equal(captured.options.headers.Origin, "http://localhost:3000");
    assert.equal(captured.options.headers["Content-Type"], "application/json");
    assert.equal(captured.options.cache, "no-store");
    assert.deepEqual(JSON.parse(captured.options.body), { shiftDocumentId: "shift-id", payslipDocumentId: "payslip-id" });
  } finally {
    if (previous === undefined) delete process.env.API_BASE_URL;
    else process.env.API_BASE_URL = previous;
  }
});
