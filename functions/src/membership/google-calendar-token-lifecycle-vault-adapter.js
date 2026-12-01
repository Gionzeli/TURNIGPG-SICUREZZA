const MAX_TOKEN = 16_384;
const REF_RE = /^google-calendar\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{16,128}$/;

function validMaterial(value) {
  return value && typeof value === "object" &&
    typeof value.accessToken === "string" && value.accessToken.length >= 16 &&
    value.accessToken.length <= MAX_TOKEN &&
    (value.refreshToken == null || (typeof value.refreshToken === "string" &&
      value.refreshToken.length >= 16 && value.refreshToken.length <= MAX_TOKEN)) &&
    Number.isSafeInteger(value.expiresAt) && value.expiresAt > 0;
}
function validVersion(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

/**
 * Calendar-only token lifecycle adapter. The backend performs the atomic
 * version-pointer CAS and validates the Calendar lease in the same Firestore
 * transaction; no token material is written to Firestore.
 */
export function createGoogleCalendarTokenLifecycleVaultAdapter({backend}) {
  if (!backend || typeof backend.readSecret !== "function" ||
      typeof backend.replaceSecret !== "function") {
    throw new TypeError("Google Calendar secure lifecycle backend is required.");
  }

  return Object.freeze({
    async loadSecret({secretRef}) {
      if (typeof secretRef !== "string" || !REF_RE.test(secretRef)) {
        throw new Error("Google Calendar credential unavailable.");
      }
      let record;
      try { record = await backend.readSecret({secretRef}); }
      catch { throw new Error("Google Calendar credential unavailable."); }
      if (!record || record.payload?.provider !== "google_calendar_api" ||
          !validMaterial(record.payload) || !validVersion(record.version)) {
        throw new Error("Google Calendar credential unavailable.");
      }
      return Object.freeze({
        accessToken:record.payload.accessToken,
        refreshToken:record.payload.refreshToken,
        expiresAt:record.payload.expiresAt,
        scopes:Array.isArray(record.payload.scopes) ? record.payload.scopes.slice(0,20) : undefined,
        version:record.version
      });
    },

    async storeSecret({secretRef,secretMaterial,expectedVersion,leaseProof,operationId}) {
      if (typeof secretRef !== "string" || !REF_RE.test(secretRef) ||
          !validVersion(expectedVersion) || !validMaterial(secretMaterial) ||
          !leaseProof || typeof leaseProof !== "object" ||
          typeof leaseProof.ownerId !== "string" ||
          !/^[A-Za-z0-9_-]{16,128}$/.test(leaseProof.ownerId) ||
          !Number.isSafeInteger(leaseProof.fencingToken) || leaseProof.fencingToken < 1 ||
          (secretMaterial.scopes !== undefined &&
            (!Array.isArray(secretMaterial.scopes) || secretMaterial.scopes.length > 20 ||
             !secretMaterial.scopes.every(scope => typeof scope === "string" && scope.length <= 256))) ||
          (operationId !== undefined &&
            (typeof operationId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(operationId)))) {
        throw new Error("Google Calendar credential vault rejected the request.");
      }
      const payload = {
        provider:"google_calendar_api",
        accessToken:secretMaterial.accessToken,
        refreshToken:secretMaterial.refreshToken,
        expiresAt:secretMaterial.expiresAt,
        ...(secretMaterial.scopes ? {scopes:[...new Set(secretMaterial.scopes)]} : {})
      };
      try {
        const result = await backend.replaceSecret({
          secretRef,payload,expectedVersion,leaseProof,operationId
        });
        if (!result || !validVersion(result.version) || result.version === expectedVersion) {
          throw new Error("invalid version result");
        }
        return Object.freeze({version:result.version});
      } catch (error) {
        if (error?.code === "conflict") {
          const conflict = new Error("Google Calendar credential version conflict.");
          conflict.code = "conflict";
          throw conflict;
        }
        throw new Error("Google Calendar credential persistence failed.");
      }
    }
  });
}
