import test from "node:test";
import assert from "node:assert/strict";
import { createMailboxProviderAdapters } from "../src/membership/mailbox-provider-adapters.js";

const pdf = Buffer.from("%PDF-1.4\n").toString("base64");
function response(data) {
  return { ok: true, headers: { get: name => name.toLowerCase() === "content-type" ? "application/json" : null },
    text: async () => JSON.stringify(data) };
}

test("Gmail adapter normalizes verified message metadata and PDF bytes", async () => {
  const calls = [];
  const adapters = createMailboxProviderAdapters({
    getAccessToken: async input => { assert.equal(input.provider, "gmail_api"); return "synthetic_access_token_123456"; },
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      if (String(url).includes("/messages?")) return response({ messages: [{ id: "gmail-message-1" }], nextPageToken: "next_page_123" });
      return response({ id: "gmail-message-1", internalDate: "1790000000000",
        payload: { headers: [{ name: "From", value: "Turni <turni@example.test>" },
          { name: "Message-ID", value: "<synthetic-1@example.test>" }],
          parts: [{ filename: "turni.pdf", mimeType: "application/pdf", body: { data: pdf } }] } });
    }
  });
  const result = await adapters.gmail_api.fetchMessages({
    accountId: "account-1", connectionId: "mailbox-1",
    connection: {}, cursor: null, limit: 50
  });
  assert.equal(result.messages.length, 1);
  assert.equal(result.messages[0].message.from, "turni@example.test");
  assert.equal(result.messages[0].message.messageId, "<synthetic-1@example.test>");
  assert.equal(result.messages[0].attachments[0].filename, "turni.pdf");
  assert.equal(result.messages[0].attachments[0].bytes.toString("ascii"), "%PDF-1.4\n");
  assert.equal(result.nextCursor, "next_page_123");
  assert.ok(calls.every(call => call.options.redirect === "error"));
  assert.ok(calls.every(call => call.options.headers.authorization === "Bearer synthetic_access_token_123456"));
});

test("Microsoft Graph adapter reads only PDF file attachments", async () => {
  const calls = [];
  const adapters = createMailboxProviderAdapters({
    getAccessToken: async input => { assert.equal(input.provider, "microsoft_graph"); return "synthetic_access_token_123456"; },
    fetchImpl: async url => {
      calls.push(String(url));
      if (String(url).includes("/attachments?")) return response({ value: [
        { "@odata.type": "#microsoft.graph.fileAttachment", name: "turni.pdf",
          contentType: "application/pdf", contentBytes: pdf },
        { "@odata.type": "#microsoft.graph.itemAttachment", name: "other.pdf",
          contentType: "application/pdf", contentBytes: pdf },
        { "@odata.type": "#microsoft.graph.fileAttachment", name: "notes.txt",
          contentType: "text/plain", contentBytes: pdf }
      ] });
      return response({ value: [{ id: "graph-message-1", internetMessageId: "<graph-1@example.test>",
        from: { emailAddress: { address: "turni@example.test" } },
        receivedDateTime: "2026-10-01T10:00:00Z", hasAttachments: true,
        internetMessageHeaders: [{ name: "Authentication-Results", value: "dmarc=pass" }] }],
        "@odata.nextLink": "https://graph.microsoft.com/v1.0/me/messages?$skiptoken=next" });
    }
  });
  const result = await adapters.microsoft_graph.fetchMessages({
    accountId: "account-1", connectionId: "mailbox-1", connection: {}, cursor: null, limit: 50
  });
  assert.equal(result.messages.length, 1);
  assert.equal(result.messages[0].message.from, "turni@example.test");
  assert.equal(result.messages[0].attachments.length, 1);
  assert.equal(result.messages[0].attachments[0].bytes.toString("ascii"), "%PDF-1.4\n");
  assert.equal(result.nextCursor, "https://graph.microsoft.com/v1.0/me/messages?$skiptoken=next");
  assert.equal(calls.length, 2);
});

test("Graph pagination rejects non-provider URLs before network access", async () => {
  let calls = 0;
  const adapters = createMailboxProviderAdapters({
    getAccessToken: async () => "synthetic_access_token_123456",
    fetchImpl: async () => { calls++; return response({ value: [] }); }
  });
  for (const cursor of [
    "https://attacker.example/steal",
    "https://graph.microsoft.com:444/v1.0/me/messages?$skiptoken=x",
    "https://graph.microsoft.com/v1.0/me/users?$skiptoken=x",
    "https://graph.microsoft.com/v1.0/me/messages/../users"
  ]) {
    await assert.rejects(adapters.microsoft_graph.fetchMessages({
      accountId: "account-1", connectionId: "mailbox-1", connection: {}, cursor, limit: 50
    }), { code: "unavailable" });
  }
  assert.equal(calls, 0);
});

test("invalid or oversized PDF payloads are rejected", async () => {
  const adapters = createMailboxProviderAdapters({
    getAccessToken: async () => "synthetic_access_token_123456",
    fetchImpl: async url => String(url).includes("/messages?")
      ? response({ messages: [{ id: "gmail-message-1" }] })
      : response({ id: "gmail-message-1", internalDate: "1790000000000",
        payload: { headers: [{ name: "From", value: "turni@example.test" }],
          parts: [{ filename: "bad.pdf", body: { data: Buffer.from("not a pdf").toString("base64") } }] } })
  });
  await assert.rejects(adapters.gmail_api.fetchMessages({
    accountId: "account-1", connectionId: "mailbox-1", connection: {}, cursor: null, limit: 50
  }), { code: "unavailable" });
});
