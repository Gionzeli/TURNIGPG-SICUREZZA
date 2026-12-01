import { verifyIdentity } from "../auth/verify-identity.js";

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const PROVIDER = "google_calendar_api";

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function bearer(request) {
  const header = request?.rawRequest?.headers?.authorization;
  const match = typeof header === "string" ? /^Bearer ([^\\s]+)$/i.exec(header) : null;
  if (!match) fail("unauthenticated", "Bearer ID token required.");
  return match[1];
}

function exactData(request, allowed) {
  const data = request?.data;
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      Object.keys(data).some(key => !allowed.includes(key))) {
    fail("invalid-argument", "Callable data contains unsupported fields.");
  }
  return data;
}

/**
 * Authenticated callable boundary for the Calendar OAuth flow.
 * Canonical account membership is checked before either operation. The
 * persistence adapter is server-only and must vault grant.secretMaterial
 * before returning a non-sensitive connection result.
 */
export function createGoogleCalendarOAuthCallableHandlers({
  verifyToken, authorizeActor, oauthStartService, oauthGrantService,
  persistVerifiedGrant
}) {
  if (typeof verifyToken !== "function" ||
      typeof authorizeActor !== "function" ||
      typeof oauthStartService?.begin !== "function" ||
      typeof oauthGrantService?.exchangeAuthorization !== "function" ||
      typeof persistVerifiedGrant !== "function") {
    throw new TypeError("Google Calendar OAuth callable dependencies are required.");
  }

  async function authenticatedActor(request, accountId) {
    if (typeof accountId !== "string" || !ID.test(accountId)) {
      fail("invalid-argument", "A valid accountId is required.");
    }
    let identity;
    try {
      identity = await verifyIdentity(bearer(request), verifyToken);
    } catch {
      fail("unauthenticated", "Identity verification failed.");
    }
    // Must resolve the active canonical membership from trusted server data.
    const principal = await authorizeActor({ accountId, actorUid: identity.uid });
    if (!principal || principal.uid !== identity.uid ||
        principal.accountId !== accountId || principal.status !== "active") {
      fail("permission-denied", "Active canonical membership is required.");
    }
    return Object.freeze({ uid: identity.uid, principal });
  }

  return Object.freeze({
    async start(request) {
      const data = exactData(request, ["accountId"]);
      const actor = await authenticatedActor(request, data.accountId);
      const result = await oauthStartService.begin({
        accountId: data.accountId, actorUid: actor.uid
      });
      if (!result || result.provider !== PROVIDER ||
          typeof result.authorizationUrl !== "string" ||
          !Number.isSafeInteger(result.expiresAt)) {
        fail("unavailable", "Google Calendar authorization could not be started.");
      }
      return Object.freeze({
        provider: PROVIDER,
        authorizationUrl: result.authorizationUrl,
        expiresAt: result.expiresAt
      });
    },

    async complete(request) {
      const data = exactData(request, ["accountId", "state", "code"]);
      const actor = await authenticatedActor(request, data.accountId);
      if (typeof data.state !== "string" || data.state.length < 40 ||
          data.state.length > 128 || typeof data.code !== "string" ||
          data.code.length < 1 || data.code.length > 4096) {
        fail("invalid-argument", "Google Calendar callback parameters are invalid.");
      }

      const grant = await oauthGrantService.exchangeAuthorization({
        accountId: data.accountId,
        actorUid: actor.uid,
        provider: PROVIDER,
        authorizationPayload: { state: data.state, code: data.code }
      });
      if (!grant || grant.provider !== PROVIDER ||
          grant.calendarVerified !== true ||
          typeof grant.calendarAddress !== "string" ||
          !grant.secretMaterial || typeof grant.secretMaterial !== "object") {
        fail("permission-denied", "Google Calendar identity verification failed.");
      }

      // Never return the grant or token material to the caller.
      const persisted = await persistVerifiedGrant({
        accountId: data.accountId,
        actorUid: actor.uid,
        principal: actor.principal,
        grant
      });
      if (!persisted || typeof persisted.connectionId !== "string" ||
          !ID.test(persisted.connectionId) ||
          persisted.status !== "active") {
        fail("unavailable", "Google Calendar connection could not be completed.");
      }
      return Object.freeze({
        provider: PROVIDER,
        status: "active",
        connectionId: persisted.connectionId,
        calendarAddress: grant.calendarAddress
      });
    }
  });
}
