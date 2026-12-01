import { resolveCanonicalMembership } from "./membership-policy.js";

const ID = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Resolves a Calendar OAuth actor exclusively from Admin-SDK account and
 * membership records. The returned status is an explicit authorization
 * boundary field; it is not inferred from client-supplied claims.
 */
export function createGoogleCalendarCanonicalActorAuthorizer({firestore,now=()=>Date.now()}) {
  if (!firestore || typeof firestore.doc !== "function" ||
      typeof now !== "function") {
    throw new TypeError("Google Calendar canonical actor authorizer dependencies are required.");
  }
  return Object.freeze({
    async authorizeActor({accountId,actorUid}) {
      if (!ID.test(accountId ?? "") || !ID.test(actorUid ?? "")) {
        const error = new Error("Google Calendar actor selector is invalid.");
        error.code = "invalid-argument";
        throw error;
      }
      const timestamp = now();
      if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
        const error = new Error("Google Calendar authorization clock is invalid.");
        error.code = "unavailable";
        throw error;
      }
      const accountRef = firestore.doc(`accounts/${accountId}`);
      const memberRef = firestore.doc(`accounts/${accountId}/members/${actorUid}`);
      const [accountSnapshot,memberSnapshot] = await Promise.all([
        accountRef.get(),memberRef.get()
      ]);
      if (!accountSnapshot?.exists || !memberSnapshot?.exists) return null;
      const account = accountSnapshot.data?.() ?? {};
      if (accountSnapshot.id !== accountId || account.accountId !== accountId ||
          account.status !== "active" || !Number.isSafeInteger(account.schemaVersion) ||
          account.schemaVersion < 1 || !Number.isSafeInteger(account.version) ||
          account.version < 1) return null;
      const principal = resolveCanonicalMembership({
        uid:actorUid,accountId,membership:memberSnapshot.data?.() ?? {},
        nowMs:timestamp
      });
      if (!principal) return null;
      return Object.freeze({...principal,status:"active"});
    }
  });
}
