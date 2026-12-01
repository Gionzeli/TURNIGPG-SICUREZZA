import { randomUUID } from "node:crypto";

const PROVIDER = "google_calendar_api";
const MAX_TOKEN = 16_000;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const SECRET_ID = /^[A-Za-z0-9_-]{16,128}$/;

function absent(error) {
  const code = error?.code ?? error?.status ?? error?.statusCode;
  return code === "not-found" || code === "NOT_FOUND" || code === "404" || code === 404 || code === 5 || code === "5";
}

/**
 * Calendar-only credential vault boundary.
 * The injected backend must implement protected Secret Manager storage and
 * deletion; this adapter deliberately cannot address mailbox/ secrets.
 */
export function createGoogleCalendarCredentialVault({
  backend, now = () => Date.now(), createId = () => randomUUID()
}) {
  if (!backend || typeof backend.putSecret !== "function" || typeof backend.deleteSecret !== "function") {
    throw new TypeError("Google Calendar secure secret backend is required.");
  }

  return Object.freeze({
    async storeSecret({ accountId, connectionId, provider, secretMaterial }) {
      if (!ID.test(accountId ?? "") || !ID.test(connectionId ?? "") || provider !== PROVIDER ||
          !secretMaterial || typeof secretMaterial !== "object" || Array.isArray(secretMaterial) ||
          typeof secretMaterial.accessToken !== "string" ||
          secretMaterial.accessToken.length < 16 || secretMaterial.accessToken.length > MAX_TOKEN ||
          (secretMaterial.refreshToken != null &&
            (typeof secretMaterial.refreshToken !== "string" ||
             secretMaterial.refreshToken.length < 16 || secretMaterial.refreshToken.length > MAX_TOKEN))) {
        throw new Error("Google Calendar credential vault rejected the request.");
      }

      const secretId = createId();
      if (typeof secretId !== "string" || !SECRET_ID.test(secretId)) {
        throw new Error("Google Calendar credential vault unavailable.");
      }
      const secretRef = `google-calendar/${accountId}/${connectionId}/${secretId}`;
      const timestamp = now();
      if (!Number.isSafeInteger(timestamp) || timestamp < 1) {
        throw new Error("Google Calendar credential vault unavailable.");
      }
      const payload = Object.freeze({
        provider: PROVIDER,
        accessToken: secretMaterial.accessToken,
        ...(secretMaterial.refreshToken ? { refreshToken: secretMaterial.refreshToken } : {}),
        ...(Number.isSafeInteger(secretMaterial.expiresAt) && secretMaterial.expiresAt > timestamp
          ? { expiresAt: secretMaterial.expiresAt } : {}),
        ...(Array.isArray(secretMaterial.scopes) && secretMaterial.scopes.length <= 20 &&
          secretMaterial.scopes.every(scope => typeof scope === "string" && scope.length <= 256)
          ? { scopes: [...new Set(secretMaterial.scopes)] } : {}),
        createdAt: timestamp
      });
      try {
        await backend.putSecret({
          secretRef, payload,
          labels: { provider: PROVIDER, accountId, connectionId, purpose: "calendar-oauth" }
        });
      } catch {
        throw new Error("Google Calendar credential vault unavailable.");
      }
      return secretRef;
    },

    async revokeSecret({ secretRef, accountId, connectionId }) {
      const prefix = `google-calendar/${accountId}/${connectionId}/`;
      if (!ID.test(accountId ?? "") || !ID.test(connectionId ?? "") ||
          typeof secretRef !== "string" || !secretRef.startsWith(prefix) ||
          !SECRET_ID.test(secretRef.slice(prefix.length))) {
        throw new Error("Google Calendar credential vault rejected the request.");
      }
      try {
        await backend.deleteSecret({ secretRef });
      } catch (error) {
        if (absent(error)) return;
        throw new Error("Google Calendar credential vault revocation failed.");
      }
    }
  });
}
