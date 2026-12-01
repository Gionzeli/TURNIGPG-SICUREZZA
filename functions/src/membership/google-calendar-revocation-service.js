import { randomUUID } from "node:crypto";

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const OPAQUE = /^[A-Za-z0-9_-]{16,128}$/;
const SECRET_REF = /^google-calendar\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/[A-Za-z0-9_-]{16,128}$/;

/**
 * Coordinates the owner-authorized Calendar disconnect sequence.
 * The connection metadata adapter must perform an account/connection/secretRef
 * compare-and-set and mark the connection non-active.
 */
export function createGoogleCalendarRevocationService({
  leaseService, backend, authorizeConnection, markConnectionRevoking,
  createOperationId = () => randomUUID().replace(/-/g, "")
}) {
  if (!leaseService || typeof leaseService.disable !== "function" ||
      typeof leaseService.assertRevocationPending !== "function" ||
      !backend || typeof backend.revokeSecret !== "function" ||
      typeof authorizeConnection !== "function" ||
      typeof markConnectionRevoking !== "function") {
    throw new TypeError("Google Calendar revocation dependencies are required.");
  }

  return Object.freeze({
    async revoke({accountId, connectionId, actorId, secretRef}) {
      const match = SECRET_REF.exec(secretRef ?? "");
      if (!ID.test(accountId ?? "") || !ID.test(connectionId ?? "") ||
          !ID.test(actorId ?? "") || !match ||
          match[1] !== accountId || match[2] !== connectionId) {
        throw new Error("Google Calendar revocation scope is invalid.");
      }
      const authorized = await authorizeConnection({accountId, connectionId, actorId});
      if (authorized !== true) {
        const error = new Error("Google Calendar connection revocation is not authorized.");
        error.code = "permission-denied";
        throw error;
      }

      // Close the refresh race first. Metadata is then changed to non-active
      // before any credential pointer can be tombstoned or destroyed.
      await leaseService.disable({accountId, connectionId});
      await markConnectionRevoking({accountId, connectionId, secretRef, actorId});
      const gate = await leaseService.assertRevocationPending({accountId, connectionId});
      if (gate.leaseActive) {
        return Object.freeze({status:"revocation_pending", reason:"active_lease"});
      }

      const operationId = createOperationId();
      if (typeof operationId !== "string" || !OPAQUE.test(operationId)) {
        throw new Error("Google Calendar revocation operation identity unavailable.");
      }
      const result = await backend.revokeSecret({secretRef, operationId});
      return Object.freeze({status:result?.status === "revoked" ? "revoked" : "revocation_pending"});
    }
  });
}
