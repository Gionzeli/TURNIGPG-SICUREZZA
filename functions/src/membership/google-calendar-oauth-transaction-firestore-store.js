const ID = /^[A-Za-z0-9_-]{1,128}$/;
const STATE_HASH = /^[a-f0-9]{64}$/;
const PROVIDER = "google_calendar_api";

/**
 * Server-only one-time OAuth transaction persistence. PKCE verifiers are
 * stored under a fixed collection and atomically deleted when consumed.
 * Firestore access must remain Admin-SDK-only; browser clients get no path.
 */
export function createGoogleCalendarOAuthTransactionFirestoreStore({firestore,now=()=>Date.now()}) {
  if (!firestore || typeof firestore.doc !== "function" ||
      typeof firestore.runTransaction !== "function") {
    throw new TypeError("Google Calendar OAuth transaction Firestore dependency is required.");
  }
  function refFor(stateHash) {
    if (typeof stateHash !== "string" || !STATE_HASH.test(stateHash)) {
      const error = new Error("Google Calendar OAuth transaction identity is invalid.");
      error.code = "invalid-argument";
      throw error;
    }
    return firestore.doc("googleCalendarOAuthTransactions/" + stateHash);
  }
  function validate(transaction,stateHash) {
    return !!transaction && typeof transaction === "object" &&
      !Array.isArray(transaction) && transaction.stateHash === stateHash &&
      ID.test(transaction.accountId ?? "") && ID.test(transaction.actorUid ?? "") &&
      transaction.provider === PROVIDER &&
      typeof transaction.verifier === "string" &&
      /^[A-Za-z0-9_-]{43}$/.test(transaction.verifier) &&
      Number.isSafeInteger(transaction.createdAt) && transaction.createdAt > 0 &&
      Number.isSafeInteger(transaction.expiresAt) &&
      transaction.expiresAt > transaction.createdAt &&
      transaction.used === false;
  }
  return Object.freeze({
    async saveTransaction({stateHash,transaction}) {
      const ref=refFor(stateHash);
      if(!validate(transaction,stateHash)) {
        const error=new Error("Google Calendar OAuth transaction payload is invalid.");
        error.code="invalid-argument";throw error;
      }
      await firestore.runTransaction(async tx=>{
        const snapshot=await tx.get(ref);
        if(snapshot?.exists) {
          const error=new Error("Google Calendar OAuth transaction already exists.");
          error.code="already-exists";throw error;
        }
        tx.create(ref,{...transaction});
      });
      return true;
    },
    async consumeTransaction({stateHash}) {
      const ref=refFor(stateHash);
      let consumed=null;
      const timestamp=now();
      if(!Number.isSafeInteger(timestamp)||timestamp<0) {
        const error=new Error("Google Calendar OAuth transaction clock is invalid.");
        error.code="unavailable";throw error;
      }
      await firestore.runTransaction(async tx=>{
        const snapshot=await tx.get(ref);
        if(!snapshot?.exists)return;
        const value=snapshot.data?.()||{};
        // Delete even malformed/expired records so an invalid state cannot be replayed.
        tx.delete(ref);
        if(validate(value,stateHash) && value.expiresAt>timestamp) consumed=Object.freeze({...value});
      });
      return consumed;
    }
  });
}
