const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
const GRAPH_API = "https://graph.microsoft.com/v1.0/me";
const MAX_RESPONSE_CHARS = 16 * 1024 * 1024;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ID = /^[A-Za-z0-9_-]{1,256}$/;
const SCOPE_ID = /^[A-Za-z0-9_-]{1,128}$/;

function fail(message) {
  const error = new Error(message);
  error.code = "unavailable";
  throw error;
}
function safeCursor(provider, cursor) {
  if (cursor == null || cursor === "") return null;
  if (typeof cursor !== "string" || cursor.length > 4096) fail("Mailbox cursor is invalid.");
  if (provider === "gmail_api") {
    if (!/^[\\x21-\\x7E]{1,2048}$/.test(cursor)) fail("Gmail cursor is invalid.");
    return cursor;
  }
  let url;
  try { url = new URL(cursor); } catch { fail("Microsoft Graph cursor is invalid."); }
  if (url.protocol !== "https:" || url.hostname !== "graph.microsoft.com" ||
      url.username || url.password || url.hash ||
      !(url.pathname === "/v1.0/me/messages" || url.pathname.startsWith("/v1.0/me/messages/"))) fail("Microsoft Graph cursor is outside the approved API.");
  return url.href;
}
async function readJson(response) {
  if (!response?.ok || typeof response.text !== "function" ||
      !/application\/json/i.test(response.headers?.get?.("content-type") ?? "")) {
    fail("Mailbox provider returned an invalid response.");
  }
  const text = await response.text();
  if (typeof text !== "string" || text.length > MAX_RESPONSE_CHARS) fail("Mailbox provider response exceeded its limit.");
  let data;
  try { data = JSON.parse(text); } catch { fail("Mailbox provider response could not be parsed."); }
  if (!data || typeof data !== "object" || Array.isArray(data)) fail("Mailbox provider response is malformed.");
  return data;
}
function decodeBase64Url(value) {
  if (typeof value !== "string" || value.length > Math.ceil(MAX_ATTACHMENT_BYTES * 4 / 3) + 8 ||
      !/^[A-Za-z0-9+/_-]*={0,2}$/.test(value)) fail("PDF attachment encoding is invalid.");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Buffer.from(normalized, "base64");
  const canonical = bytes.toString("base64").replace(/=+$/, "");
  if (canonical !== normalized.replace(/=+$/, "") || bytes.length < 8 || bytes.length > MAX_ATTACHMENT_BYTES ||
      bytes.subarray(0, 5).toString("ascii") !== "%PDF-") fail("PDF attachment is invalid or oversized.");
  return bytes;
}
function headerMap(headers) {
  const result = {};
  if (!Array.isArray(headers)) return result;
  for (const header of headers) {
    if (typeof header?.name !== "string" || typeof header?.value !== "string") continue;
    const key = header.name.toLowerCase();
    if (key.length <= 100 && header.value.length <= 8192 && !Object.hasOwn(result, key)) result[key] = header.value;
  }
  return result;
}
function parseAddress(value) {
  if (typeof value !== "string" || value.length > 1024) return null;
  const bracket = /<([^<>\s]+@[^<>\s]+)>/.exec(value);
  const candidate = (bracket?.[1] ?? value).trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate) ? candidate : null;
}
function safeFilename(value) {
  if (typeof value !== "string") return "schedule.pdf";
  const cleaned = value.replace(/[\\/\x00-\x1f\x7f]/g, "_").slice(0, 180);
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : "schedule.pdf";
}
function receivedAt(value) {
  const timestamp = Date.parse(value);
  if (!Number.isSafeInteger(timestamp) || timestamp < 1) fail("Mailbox message timestamp is invalid.");
  return timestamp;
}
function gmailParts(payload, out = []) {
  if (!payload || typeof payload !== "object") return out;
  if (typeof payload.filename === "string" && payload.filename.toLowerCase().endsWith(".pdf")) {
    out.push(payload);
  }
  for (const part of Array.isArray(payload.parts) ? payload.parts : []) gmailParts(part, out);
  return out;
}
function graphHeaders(headers) {
  return headerMap((Array.isArray(headers) ? headers : []).map(h => ({ name: h.name, value: h.value })));
}

/**
 * Read-only Gmail API and Microsoft Graph adapters. The injected token resolver
 * must return a fresh server-side access token; tokens and message bodies are
 * never returned in worker summaries. Only PDF file attachments are emitted.
 */
export function createMailboxProviderAdapters({ getAccessToken, fetchImpl = fetch }) {
  if (typeof getAccessToken !== "function" || typeof fetchImpl !== "function") {
    throw new TypeError("Mailbox token resolver and HTTP transport are required.");
  }

  async function request(url, token) {
    let response;
    try {
      response = await fetchImpl(url, {
        method: "GET",
        headers: { authorization: `Bearer ${token}`, accept: "application/json" },
        redirect: "error"
      });
    } catch { fail("Mailbox provider request failed."); }
    return readJson(response);
  }

  function validateScope({ accountId, connectionId, limit }) {
    if (!SCOPE_ID.test(accountId ?? "") || !SCOPE_ID.test(connectionId ?? "") ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 50) fail("invalid-argument", "Mailbox provider scope or page limit is invalid.");
  }

  async function gmail({ accountId, connectionId, connection, cursor, limit }) {
    validateScope({ accountId, connectionId, limit });
    const token = await getAccessToken({ accountId, connectionId, provider: "gmail_api" });
    if (typeof token !== "string" || token.length < 16 || token.length > 16384) fail("Gmail access token is unavailable.");
    const pageToken = safeCursor("gmail_api", cursor);
    const listUrl = new URL(`${GMAIL_API}/messages`);
    listUrl.searchParams.set("q", "has:attachment filename:pdf");
    listUrl.searchParams.set("maxResults", String(Math.min(limit, 50)));
    if (pageToken) listUrl.searchParams.set("pageToken", pageToken);
    const listed = await request(listUrl.href, token);
    if (!Array.isArray(listed.messages ?? []) || (listed.messages ?? []).length > 50) fail("Gmail message list is malformed.");
    const messages = [];
    for (const item of listed.messages ?? []) {
      if (!item || typeof item.id !== "string" || !ID.test(item.id)) fail("Gmail message identifier is invalid.");
      const detail = await request(`${GMAIL_API}/messages/${encodeURIComponent(item.id)}?format=full`, token);
      const headers = headerMap(detail.payload?.headers);
      const from = parseAddress(headers.from);
      const timestamp = Number(detail.internalDate);
      if (!from || !Number.isSafeInteger(timestamp) || timestamp < 1 ||
          typeof detail.id !== "string" || detail.id !== item.id) fail("Gmail message metadata is invalid.");
      const attachments = [];
      const pdfParts = gmailParts(detail.payload);
      if (pdfParts.length > 10) fail("Gmail message contains too many PDF attachments.");
      for (const part of pdfParts) {
        let encoded = part.body?.data;
        if (!encoded && typeof part.body?.attachmentId === "string") {
          const attachment = await request(
            `${GMAIL_API}/messages/${encodeURIComponent(item.id)}/attachments/${encodeURIComponent(part.body.attachmentId)}`, token
          );
          encoded = attachment.data;
        }
        if (typeof encoded !== "string") continue;
        const bytes = decodeBase64Url(encoded);
        attachments.push({ filename: safeFilename(part.filename), contentType: "application/pdf", bytes });
      }
      if (attachments.length) messages.push({
        message: { messageId: headers["message-id"]?.slice(0, 255) || item.id, providerMessageId: item.id,
          from, receivedAt: timestamp, headers }, attachments
      });
    }
    return { messages, nextCursor: typeof listed.nextPageToken === "string" ? safeCursor("gmail_api", listed.nextPageToken) : "" };
  }

  async function graph({ accountId, connectionId, connection, cursor, limit }) {
    validateScope({ accountId, connectionId, limit });
    const token = await getAccessToken({ accountId, connectionId, provider: "microsoft_graph" });
    if (typeof token !== "string" || token.length < 16 || token.length > 16384) fail("Microsoft access token is unavailable.");
    const next = safeCursor("microsoft_graph", cursor);
    const listUrl = next ?? (() => {
      const url = new URL(`${GRAPH_API}/messages`);
      url.searchParams.set("$top", String(Math.min(limit, 50)));
      url.searchParams.set("$select", "id,internetMessageId,from,receivedDateTime,hasAttachments,internetMessageHeaders");
      url.searchParams.set("$filter", "hasAttachments eq true");
      url.searchParams.set("$orderby", "receivedDateTime asc");
      return url.href;
    })();
    const listed = await request(listUrl, token);
    if (!Array.isArray(listed.value) || listed.value.length > 50) fail("Microsoft Graph message list is malformed.");
    const messages = [];
    for (const item of listed.value) {
      if (!item || typeof item.id !== "string" || item.id.length > 512 || !item.id ||
          item.hasAttachments !== true) continue;
      const from = parseAddress(item.from?.emailAddress?.address);
      if (!from) continue;
      const timestamp = receivedAt(item.receivedDateTime);
      const headers = graphHeaders(item.internetMessageHeaders);
      const attachmentUrl = `${GRAPH_API}/messages/${encodeURIComponent(item.id)}/attachments?$top=10&$select=id,name,contentType,contentBytes`;
      const attachmentData = await request(attachmentUrl, token);
      if (!Array.isArray(attachmentData.value) || attachmentData.value.length > 10 || attachmentData["@odata.nextLink"]) fail("Microsoft attachment list is malformed or incomplete.");
      const attachments = [];
      for (const attachment of attachmentData.value) {
        if (attachment?.["@odata.type"] !== "#microsoft.graph.fileAttachment" ||
            typeof attachment.name !== "string" || !attachment.name.toLowerCase().endsWith(".pdf") ||
            typeof attachment.contentBytes !== "string") continue;
        const bytes = decodeBase64Url(attachment.contentBytes);
        attachments.push({ filename: safeFilename(attachment.name), contentType: "application/pdf", bytes });
      }
      if (attachments.length) messages.push({
        message: { messageId: typeof item.internetMessageId === "string" && item.internetMessageId.length <= 255
          ? item.internetMessageId : item.id, providerMessageId: item.id, from, receivedAt: timestamp, headers },
        attachments
      });
    }
    const nextLink = listed["@odata.nextLink"] ?? "";
    return { messages, nextCursor: nextLink ? safeCursor("microsoft_graph", nextLink) : "" };
  }

  return Object.freeze({
    gmail_api: Object.freeze({ fetchMessages: gmail }),
    microsoft_graph: Object.freeze({ fetchMessages: graph })
  });
}
