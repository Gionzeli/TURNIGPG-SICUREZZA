import { createHash } from "node:crypto";

const ALLOWED = new Set(["google_calendar_api", "google_calendar_api"]);
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const REFRESH_SKEW_MS = 5 * 60 * 1000;
const MAX_TOKEN_LIFETIME_MS = 31_536_000 * 1000;

function operationIdFor({accountId, connectionId, provider, secretRef, version}) {
  if (typeof version !== "string" || version.length < 1 || version.length > 128) {
    const error = new Error("Google Calendar credential version is unavailable.");
    error.code = "unavailable";
    throw error;
  }
  const tuple = [accountId, connectionId, provider, secretRef, version]
    .map(value => value.length + ":" + value).join("|");
  return createHash("sha256").update("google-calendar-token-refresh-operation:v1|")
    .update(tuple).digest("hex");
}

function readClock(now) {
  const value = now();
  if (!Number.isSafeInteger(value) || value < 0 ||
      value > Number.MAX_SAFE_INTEGER - MAX_TOKEN_LIFETIME_MS - REFRESH_SKEW_MS) {
    const error = new Error("Google Calendar token lifecycle clock is invalid.");
    error.code = "unavailable";
    throw error;
  }
  return value;
}

export function createGoogle CalendarTokenLifecycleCoordinator({ vault, refreshService, leaseService, operationJournal, allowUnjournaledOperations = false, now = () => Date.now() }) {
  if (!vault || typeof vault.loadSecret !== "function" || typeof vault.storeSecret !== "function" ||
      !refreshService || typeof refreshService.refresh !== "function" ||
      !leaseService || typeof leaseService.acquire !== "function" ||
      typeof leaseService.renew !== "function" || typeof leaseService.release !== "function" ||
      (!operationJournal && allowUnjournaledOperations !== true) ||
      (operationJournal !== undefined && (!operationJournal || typeof operationJournal.getOrCreateForTokenVersion !== "function" ||
        typeof operationJournal.begin !== "function" || typeof operationJournal.claimProviderRefresh !== "function" ||
        typeof operationJournal.recordReview !== "function"))) {
    throw new TypeError("Google Calendar token lifecycle dependencies are required.");
  }
  const inFlight = new Map();
  return Object.freeze({
    async ensureFresh({accountId,connectionId,provider,secretRef,clientId,clientSecret,tenant}) {
      if (typeof accountId !== "string" || !ID_RE.test(accountId) ||
          typeof connectionId !== "string" || !ID_RE.test(connectionId) ||
          typeof secretRef !== "string" || secretRef.length < 1 || secretRef.length > 512 ||
          !ALLOWED.has(provider)) {
        const error=new Error("Token lifecycle input is invalid."); error.code="invalid-argument"; throw error;
      }
      const lockKey=JSON.stringify([accountId,connectionId]);
      if(inFlight.has(lockKey)) {
        const pending=inFlight.get(lockKey);
        if(pending.secretRef!==secretRef || pending.provider!==provider) {
          const error=new Error("Google Calendar connection token scope is inconsistent."); error.code="failed-precondition"; throw error;
        }
        return pending.operation;
      }
      const operation=(async()=>{
        let lease;
        try {
          readClock(now);
          const load=async()=>{
            let value;
            try { value=await vault.loadSecret({secretRef}); }
            catch { const error=new Error("Google Calendar credential unavailable."); error.code="reauth-required"; throw error; }
            if(!value || typeof value.accessToken!=="string" || value.accessToken.length<16) {
              const error=new Error("Google Calendar credential unavailable."); error.code="reauth-required"; throw error;
            }
            return value;
          };
          let stored=await load();
          if(Number.isSafeInteger(stored.expiresAt) && stored.expiresAt>readClock(now)+REFRESH_SKEW_MS) {
            return Object.freeze({status:"active",accessToken:stored.accessToken,expiresAt:stored.expiresAt,refreshed:false});
          }
          {
            try { lease=await leaseService.acquire({accountId,connectionId,ttlMs:120_000}); }
            catch { const error=new Error("Google Calendar refresh coordination is unavailable."); error.code="unavailable"; throw error; }
            // Re-read under the lease: a competing instance may have refreshed after our first read.
            stored=await load();
            if(Number.isSafeInteger(stored.expiresAt) && stored.expiresAt>readClock(now)+REFRESH_SKEW_MS) {
              return Object.freeze({status:"active",accessToken:stored.accessToken,expiresAt:stored.expiresAt,refreshed:false});
            }
          }
          if(typeof stored.refreshToken!=="string" || stored.refreshToken.length<16) {
            const error=new Error("Google Calendar requires reauthentication."); error.code="reauth-required"; throw error;
          }
          const operationId=operationJournal
            ? await operationJournal.getOrCreateForTokenVersion({accountId,connectionId,provider,secretRef,version:stored.version})
            : operationIdFor({accountId,connectionId,provider,secretRef,version:stored.version});
          if(operationJournal) {
            const identity={accountId,connectionId,operationId};
            await operationJournal.begin(identity);
            try { await operationJournal.claimProviderRefresh(identity); }
            catch (claimError) {
              const reason=claimError?.code==="failed-precondition"?"operation_interrupted":"provider_refresh_claim_ambiguous";
              try { await operationJournal.recordReview({...identity,reason}); }
              catch { const error=new Error("Google Calendar refresh review could not be durably recorded."); error.code="review-record-failed"; throw error; }
              const error=new Error("Google Calendar refresh requires manual review."); error.code="review-required"; throw error;
            }
          }
          let fresh;
          try { fresh=await refreshService.refresh({provider,refreshToken:stored.refreshToken,clientId,clientSecret,tenant}); }
          catch(error) {
            if(operationJournal) {
              try { await operationJournal.recordReview({accountId,connectionId,operationId,reason:"refresh_response_ambiguous"}); }
              catch { const reviewError=new Error("Google Calendar refresh review could not be durably recorded."); reviewError.code="review-record-failed"; throw reviewError; }
            }
            const e=new Error("Google Calendar requires reauthentication or manual review.");
            e.code=error?.code==="unavailable"?"unavailable":"reauth-required"; throw e;
          }
          if(!fresh || typeof fresh.accessToken!=="string" || fresh.accessToken.length<16 ||
             !Number.isSafeInteger(fresh.expiresInSeconds) || fresh.expiresInSeconds<1 ||
             fresh.expiresInSeconds>31_536_000 ||
             (fresh.refreshToken!=null && (typeof fresh.refreshToken!=="string" || fresh.refreshToken.length<16))) {
            if(operationJournal) {
              try { await operationJournal.recordReview({accountId,connectionId,operationId,reason:"refresh_response_ambiguous"}); }
              catch { const reviewError=new Error("Google Calendar refresh review could not be durably recorded."); reviewError.code="review-record-failed"; throw reviewError; }
            }
            const error=new Error("Google Calendar provider returned invalid token material."); error.code="unavailable"; throw error;
          }
          const refreshedAt = readClock(now);
          const newExpiry=refreshedAt+fresh.expiresInSeconds*1000;
          if (!Number.isSafeInteger(newExpiry)) {
            const error=new Error("Google Calendar token expiry is invalid."); error.code="unavailable"; throw error;
          }
          const nextSecret={
            accessToken:fresh.accessToken,
            refreshToken:fresh.refreshToken||stored.refreshToken,
            expiresAt:newExpiry,
            scopes:fresh.scope?fresh.scope.split(" ").filter(Boolean):stored.scopes
          };
          let leaseProof;
          {
            try {
              lease=await leaseService.renew({accountId,connectionId,lease,ttlMs:120_000});
              leaseProof=Object.freeze({ownerId:lease.ownerId,fencingToken:lease.fencingToken});
            } catch { const error=new Error("Google Calendar refresh lease was lost."); error.code="unavailable"; throw error; }
          }
          try { await vault.storeSecret({secretRef,secretMaterial:nextSecret,expectedVersion:stored.version,leaseProof,operationId}); }
          catch { const error=new Error("Google Calendar credential persistence failed."); error.code="unavailable"; throw error; }
          return Object.freeze({status:"active",accessToken:fresh.accessToken,expiresAt:newExpiry,refreshed:true});
        } finally {
          if(lease) {
            try { await leaseService.release({accountId,connectionId,lease}); }
            catch { /* Expiry permits recovery; do not mask the primary outcome. */ }
          }
        }
      })();
      const pending={secretRef,provider,operation};
      inFlight.set(lockKey,pending);
      try { return await operation; }
      finally { if(inFlight.get(lockKey)===pending) inFlight.delete(lockKey); }
    }
  });
}
