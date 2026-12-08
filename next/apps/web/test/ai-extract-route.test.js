import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/ai-extract/route.js";

const originalFetch = globalThis.fetch;
const originalKey = process.env.OPENAI_API_KEY;
const originalModel = process.env.OPENAI_MODEL;

test.after(() => {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalKey;
  if (originalModel === undefined) delete process.env.OPENAI_MODEL;
  else process.env.OPENAI_MODEL = originalModel;
});

test("AI endpoint refuses requests without explicit document consent", async () => {
  process.env.OPENAI_API_KEY = "test-key";
  process.env.OPENAI_MODEL = "test-model";
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("must not call provider"); };
  const request = new Request("https://turnigpg.example/api/ai-extract", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://turnigpg.example" },
    body: JSON.stringify({ consent: false, pages: [{ pageNumber: 1, text: "Paga base 1.468,88" }] })
  });
  const response = await POST(request);
  assert.equal(response.status, 400);
  assert.equal(called, false);
});

test("AI endpoint sends only minimized page text and returns grounded suggestions", async () => {
  process.env.OPENAI_API_KEY = "test-key";
  process.env.OPENAI_MODEL = "test-model";
  let sentText = "";
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    sentText = body.messages[1].content;
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({ items: [
        { kind: "payroll", fieldKey: "base_pay", pageNumber: 1, value: "1.468,88", sourceExcerpt: "Paga base 1.468,88" }
      ] }) } }] })
    };
  };
  const request = new Request("https://turnigpg.example/api/ai-extract", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://turnigpg.example" },
    body: JSON.stringify({
      consent: true,
      identifiers: ["Mario Rossi", "Securpol"],
      pages: [{ pageNumber: 1, text: "Mario Rossi · SECURPOL · Paga base 1.468,88 · CF RSSMRA80A01H501U" }]
    })
  });
  const response = await POST(request);
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.candidates.length, 1);
  assert.equal(payload.candidates[0].candidateValue, "1.468,88");
  assert.doesNotMatch(sentText, /Mario Rossi|SECURPOL|RSSMRA80A01H501U/i);
  assert.match(sentText, /Paga base 1.468,88/);
});

test("AI endpoint rejects cross-origin requests", async () => {
  const request = new Request("https://turnigpg.example/api/ai-extract", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://attacker.example" },
    body: JSON.stringify({})
  });
  const response = await POST(request);
  assert.equal(response.status, 403);
});
