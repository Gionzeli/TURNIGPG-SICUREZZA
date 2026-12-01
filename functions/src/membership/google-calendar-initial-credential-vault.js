import { randomUUID } from "node:crypto";

const PROVIDER = "google_calendar_api";
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const OPAQUE = /^[A-Za-z0-9_-]{16,128}$/;
const MAX_TOKEN = 16_384;

/** Creates the first immutable Calendar credential version and pointer through
 * the journaled CAS backend. It never writes token material to Firestore. */
export function createGoogleCalendarInitialCredentialVault({backend,createId=()=>randomUUID()}) {
  if(!backend || typeof backend.createSecret!=="function") {
    throw new TypeError("Google Calendar initial credential bootstrap backend is required.");
  }
  return Object.freeze({
    async create({accountId,connectionId,provider,secretMaterial,leaseProof,operationId}) {
      if(!ID.test(accountId??"") || !ID.test(connectionId??"") || provider!==PROVIDER ||
         !secretMaterial || typeof secretMaterial!=="object" || Array.isArray(secretMaterial) ||
         typeof secretMaterial.accessToken!=="string" || secretMaterial.accessToken.length<16 ||
         secretMaterial.accessToken.length>MAX_TOKEN ||
         (secretMaterial.refreshToken!=null && (typeof secretMaterial.refreshToken!=="string" ||
           secretMaterial.refreshToken.length<16 || secretMaterial.refreshToken.length>MAX_TOKEN)) ||
         !Number.isSafeInteger(secretMaterial.expiresAt) || secretMaterial.expiresAt<1 ||
         !leaseProof || typeof leaseProof.ownerId!=="string" ||
         !/^[A-Za-z0-9_-]{16,128}$/.test(leaseProof.ownerId) ||
         !Number.isSafeInteger(leaseProof.fencingToken) || leaseProof.fencingToken<1 ||
         typeof operationId!=="string" || !OPAQUE.test(operationId) ||
         (secretMaterial.scopes!==undefined && (!Array.isArray(secretMaterial.scopes) ||
           secretMaterial.scopes.length>20 || !secretMaterial.scopes.every(x=>typeof x==="string"&&x.length<=256)))) {
        throw new Error("Google Calendar initial credential request rejected.");
      }
      const opaqueId=createId();
      if(typeof opaqueId!=="string" || !OPAQUE.test(opaqueId)) {
        throw new Error("Google Calendar credential identity unavailable.");
      }
      const secretRef="google-calendar/"+accountId+"/"+connectionId+"/"+opaqueId;
      const payload={
        provider:PROVIDER,accessToken:secretMaterial.accessToken,
        ...(secretMaterial.refreshToken?{refreshToken:secretMaterial.refreshToken}:{}),
        expiresAt:secretMaterial.expiresAt,
        ...(secretMaterial.scopes?{scopes:[...new Set(secretMaterial.scopes)]}:{})
      };
      try {
        const result=await backend.createSecret({secretRef,payload,leaseProof,operationId});
        if(!result || typeof result.version!=="string" || !/^[1-9][0-9]{0,19}$/.test(result.version)) {
          throw new Error("invalid bootstrap result");
        }
        return Object.freeze({secretRef,version:result.version});
      } catch {
        throw new Error("Google Calendar initial credential persistence failed.");
      }
    }
  });
}
