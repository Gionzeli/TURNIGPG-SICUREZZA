const REF_RE = /^google-calendar\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{16,128})$/;
const VERSION_RE = /^[1-9][0-9]{0,19}$/;
function parseRef(secretRef) {
  if (typeof secretRef !== "string") throw new Error("invalid ref");
  const match = REF_RE.exec(secretRef);
  if (!match) throw new Error("invalid ref");
  return {accountId:match[1],connectionId:match[2],opaqueId:match[3]};
}
function conflict() { const error=new Error("version or lease conflict"); error.code="conflict"; return error; }

export function createGoogleCalendarSecretManagerTokenCasBackend({
  secretManager,firestore,secretNameForRef,pointerRefForRef,
  leaseRefForConnection,operationJournal,allowUnjournaledOperations=false,now=()=>Date.now()
}) {
  if(!secretManager || typeof secretManager.accessSecretVersion!=="function" ||
     typeof secretManager.addSecretVersion!=="function" ||
     typeof secretManager.destroySecretVersion!=="function" ||
     !firestore || typeof firestore.runTransaction!=="function" ||
     typeof secretNameForRef!=="function" || typeof pointerRefForRef!=="function") {
    throw new TypeError("Google Secret Manager and Firestore CAS dependencies are required.");
  }
  if(typeof leaseRefForConnection!=="function") {
    throw new TypeError("A trusted Firestore google-calendar lease mapper is required.");
  }
  if(!operationJournal && allowUnjournaledOperations !== true) {
    throw new TypeError("A durable google-calendar vault operation journal is required.");
  }
  if(operationJournal !== undefined && (!operationJournal || typeof operationJournal.begin !== "function" || typeof operationJournal.claimProviderWrite !== "function" || typeof operationJournal.complete !== "function" || typeof operationJournal.recordReview !== "function")) {
    throw new TypeError("A valid google-calendar vault operation journal is required.");
  }
  async function recordReview(parts,operationId,reason) {
    if(!operationJournal) return;
    if(typeof operationId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(operationId)) {
      const error=new Error("Google Calendar vault operation identity is required."); error.code="failed-precondition"; throw error;
    }
    try {
      await operationJournal.recordReview({accountId:parts.accountId,connectionId:parts.connectionId,operationId,reason});
    } catch {
      const error=new Error("Google Calendar vault review could not be durably recorded."); error.code="review-record-failed"; throw error;
    }
  }
  async function completeOperation(parts,operationId) {
    if(!operationJournal) return;
    try {
      await operationJournal.complete({accountId:parts.accountId,connectionId:parts.connectionId,operationId});
    } catch {
      await recordReview(parts,operationId,"journal_completion_failed");
      const error=new Error("Google Calendar vault operation completion could not be durably recorded.");
      error.code="review-record-failed"; throw error;
    }
  }
  function resources(secretRef) {
    const parts=parseRef(secretRef);
    const secretName=secretNameForRef(Object.freeze(parts));
    const pointerRef=pointerRefForRef(Object.freeze(parts));
    if(typeof secretName!=="string" ||
       !/^projects\/[A-Za-z0-9.-]+\/secrets\/[A-Za-z0-9_-]+$/.test(secretName) ||
       !pointerRef || typeof pointerRef.get!=="function") throw new Error("invalid trusted resource mapping");
    return {parts,secretName,pointerRef};
  }
  function leaseResource(parts,proof) {
    if(!proof || typeof proof.ownerId!=="string" ||
       !/^[A-Za-z0-9_-]{16,128}$/.test(proof.ownerId) ||
       !Number.isSafeInteger(proof.fencingToken) || proof.fencingToken<1 ||
       typeof leaseRefForConnection!=="function") throw new Error("invalid lease proof");
    const ref=leaseRefForConnection({accountId:parts.accountId,connectionId:parts.connectionId});
    if(!ref || typeof ref.get!=="function") throw new Error("invalid trusted lease mapping");
    return ref;
  }
  async function readVersion(secretName,version) {
    const [result]=await secretManager.accessSecretVersion({name:secretName+"/versions/"+version});
    const encoded=result?.payload?.data;
    if(!encoded) throw new Error("missing secret payload");
    const bytes=Buffer.isBuffer(encoded)?encoded:Buffer.from(encoded);
    if(bytes.length>32768) throw new Error("secret payload too large");
    return JSON.parse(bytes.toString("utf8"));
  }
  async function createSecret({secretRef,payload,leaseProof,operationId}) {
    const {parts,secretName,pointerRef}=resources(secretRef);
    if(!leaseProof || typeof leaseProof.ownerId!=="string" ||
       !/^[A-Za-z0-9_-]{16,128}$/.test(leaseProof.ownerId) ||
       !Number.isSafeInteger(leaseProof.fencingToken) || leaseProof.fencingToken<1) {
      const error=new Error("A live google-calendar lease proof is required."); error.code="failed-precondition"; throw error;
    }
    const leaseRef=leaseResource(parts,leaseProof);
    if(operationJournal) {
      if(typeof operationId!=="string" || !/^[A-Za-z0-9_-]{16,128}$/.test(operationId)) {
        const error=new Error("A durable google-calendar operation identity is required."); error.code="failed-precondition"; throw error;
      }
      await operationJournal.begin({accountId:parts.accountId,connectionId:parts.connectionId,operationId});
      try { await operationJournal.claimProviderWrite({accountId:parts.accountId,connectionId:parts.connectionId,operationId}); }
      catch(claimError) {
        const reason=claimError?.code==="failed-precondition"?"operation_interrupted":"provider_write_claim_ambiguous";
        await recordReview(parts,operationId,reason);
        const error=new Error("Google Calendar bootstrap write claim is uncertain."); error.code="review-record-failed"; throw error;
      }
    }
    let version;
    try {
      const [created]=await secretManager.addSecretVersion({
        parent:secretName,payload:{data:Buffer.from(JSON.stringify(payload),"utf8")}
      });
      const match=/\\/versions\\/([1-9][0-9]{0,19})$/.exec(created?.name||"");
      if(!match) { await recordReview(parts,operationId,"created_version_unaddressable"); throw new Error("invalid created version"); }
      version=match[1];
    } catch(error) {
      if(error?.code==="review-record-failed") throw error;
      await recordReview(parts,operationId,"create_response_ambiguous");
      throw new Error("Google Calendar initial secret version creation failed.");
    }
    try {
      await firestore.runTransaction(async transaction=>{
        const pointerSnapshot=await transaction.get(pointerRef);
        const leaseSnapshot=await transaction.get(leaseRef);
        const current=leaseSnapshot?.data?.()||{};
        const checkedAt=now();
        if(pointerSnapshot?.exists ||
           !leaseSnapshot?.exists ||
           current.revocationPending===true ||
           (current.revocationPending!==undefined && typeof current.revocationPending!=="boolean") ||
           current.ownerId!==leaseProof.ownerId || current.fencingToken!==leaseProof.fencingToken ||
           !Number.isSafeInteger(current.expiresAt) || current.expiresAt<=checkedAt ||
           !Number.isSafeInteger(checkedAt) || checkedAt<0) throw conflict();
        transaction.create(pointerRef,{version,createdAt:checkedAt,provider:"google_calendar_api"});
      });
      await completeOperation(parts,operationId);
      return {version};
    } catch(error) {
      if(error?.code==="review-record-failed") throw error;
      if(error?.code==="conflict") {
        try { await secretManager.destroySecretVersion({name:secretName+"/versions/"+version}); }
        catch {
          await recordReview(parts,operationId,"conflict_cleanup_failed");
          const cleanupError=new Error("Google Calendar bootstrap orphan cleanup failed."); cleanupError.code="cleanup-failed"; throw cleanupError;
        }
        await completeOperation(parts,operationId);
        throw error;
      }
      await recordReview(parts,operationId,"pointer_commit_ambiguous");
      throw new Error("Google Calendar initial credential pointer creation failed.");
    }
  }

  return Object.freeze({
    createSecret,

    async revokeSecret({secretRef, operationId}) {
      const {parts, secretName, pointerRef} = resources(secretRef);
      const leaseRef = leaseRefForConnection({accountId:parts.accountId, connectionId:parts.connectionId});
      if (!leaseRef || typeof leaseRef.get !== "function") throw new Error("invalid trusted lease mapping");
      if (operationJournal) {
        if (typeof operationId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(operationId)) {
          const error = new Error("A durable google-calendar operation identity is required.");
          error.code = "failed-precondition"; throw error;
        }
        await operationJournal.begin({accountId:parts.accountId, connectionId:parts.connectionId, operationId});
        try {
          await operationJournal.claimProviderWrite({accountId:parts.accountId, connectionId:parts.connectionId, operationId});
        } catch (claimError) {
          const reason = claimError?.code === "failed-precondition" ? "operation_interrupted" : "provider_write_claim_ambiguous";
          await recordReview(parts, operationId, reason);
          const error = new Error("Google Calendar revocation claim is uncertain.");
          error.code = "review-record-failed"; throw error;
        }
      }
      let version = null;
      const revokedAt = now();
      if (!Number.isSafeInteger(revokedAt) || revokedAt < 0) throw new Error("invalid revocation clock");
      try {
        await firestore.runTransaction(async transaction => {
          const [pointerSnapshot, leaseSnapshot] = await Promise.all([
            transaction.get(pointerRef), transaction.get(leaseRef)
          ]);
          const pointer = pointerSnapshot?.data?.() || {};
          const lease = leaseSnapshot?.data?.() || {};
          if (pointerSnapshot?.exists && pointer.provider !== "google_calendar_api") throw conflict();
          if (!leaseSnapshot?.exists || lease.revocationPending !== true) {
            const error = new Error("Google Calendar revocation gate is not active.");
            error.code = "failed-precondition"; throw error;
          }
          if (typeof lease.ownerId === "string" && lease.expiresAt > revokedAt) {
            const error = new Error("Google Calendar token lease is still active.");
            error.code = "lease-held"; throw error;
          }
          if (!pointerSnapshot?.exists) return;
          if (pointer.revokedAt != null || pointer.version == null) {
            if (typeof pointer.revokedVersion === "string" && VERSION_RE.test(pointer.revokedVersion)) {
              version = pointer.revokedVersion;
            }
            return;
          }
          if (typeof pointer.version !== "string" || !VERSION_RE.test(pointer.version)) throw conflict();
          version = pointer.version;
          transaction.update(pointerRef, {
            version:null, revokedVersion:version, revokedAt, provider:"google_calendar_api"
          });
        });
      } catch (error) {
        if (["failed-precondition", "lease-held", "conflict"].includes(error?.code)) {
          await completeOperation(parts, operationId);
          throw error;
        }
        await recordReview(parts, operationId, "pointer_commit_ambiguous");
        throw new Error("Google Calendar credential tombstone outcome is uncertain.");
      }
      if (version) {
        try {
          await secretManager.destroySecretVersion({name:secretName+"/versions/"+version});
        } catch {
          await recordReview(parts, operationId, "revocation_destroy_failed");
          const error = new Error("Google Calendar credential version destruction needs reconciliation.");
          error.code = "cleanup-failed"; throw error;
        }
      }
      await completeOperation(parts, operationId);
      return Object.freeze({status:"revoked", destroyedVersion:version});
    },
    async readSecret({secretRef}) {
      try {
        const {secretName,pointerRef}=resources(secretRef);
        const snapshot=await pointerRef.get();
        const version=snapshot?.data?.()?.version;
        if(!snapshot?.exists || typeof version!=="string" || !VERSION_RE.test(version)) throw new Error("invalid secret pointer");
        return {payload:await readVersion(secretName,version),version};
      } catch {
        throw new Error("secret backend read failed");
      }
    },
    async replaceSecret({secretRef,payload,expectedVersion,leaseProof,operationId}) {
      if(leaseProof===undefined) {
        const error=new Error("A live google-calendar lease proof is required."); error.code="failed-precondition"; throw error;
      }
      if(typeof expectedVersion!=="string" || !VERSION_RE.test(expectedVersion)) throw new Error("invalid expected version");
      const {parts,secretName,pointerRef}=resources(secretRef);
      const leaseRef=leaseResource(parts,leaseProof);
      if(operationJournal) {
        if(typeof operationId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(operationId)) {
          const error=new Error("A durable google-calendar operation identity is required."); error.code="failed-precondition"; throw error;
        }
        await operationJournal.begin({accountId:parts.accountId,connectionId:parts.connectionId,operationId});
        try {
          await operationJournal.claimProviderWrite({accountId:parts.accountId,connectionId:parts.connectionId,operationId});
        } catch (claimError) {
          const reason=claimError?.code==="failed-precondition"?"operation_interrupted":"provider_write_claim_ambiguous";
          await recordReview(parts,operationId,reason);
          const error=new Error("Google Calendar vault provider-write claim is uncertain.");
          error.code="review-record-failed"; throw error;
        }
      }
      let newVersion;
      let createFailureReason="create_response_ambiguous";
      try {
        const [created]=await secretManager.addSecretVersion({
          parent:secretName,payload:{data:Buffer.from(JSON.stringify(payload),"utf8")}
        });
        const match=/\/versions\/([1-9][0-9]{0,19})$/.exec(created?.name||"");
        if(!match) {
          createFailureReason="created_version_unaddressable";
          throw new Error("invalid created version");
        }
        newVersion=match[1];
      } catch {
        await recordReview(parts,operationId,createFailureReason);
        throw new Error("secret version creation failed");
      }
      try {
        await firestore.runTransaction(async transaction=>{
          const pointerSnapshot=await transaction.get(pointerRef);
          const leaseSnapshot=await transaction.get(leaseRef);
          const currentVersion=pointerSnapshot?.data?.()?.version;
          if(!pointerSnapshot?.exists || currentVersion!==expectedVersion) throw conflict();
          const current=leaseSnapshot?.data?.()||{};
          const checkedAt=now();
          if(!leaseSnapshot?.exists ||
             (current.revocationPending !== undefined && typeof current.revocationPending !== "boolean") ||
             current.revocationPending === true ||
             current.ownerId!==leaseProof.ownerId ||
             current.fencingToken!==leaseProof.fencingToken ||
             !Number.isSafeInteger(current.expiresAt) || current.expiresAt < 0 ||
             !Number.isSafeInteger(checkedAt) || checkedAt < 0 || current.expiresAt<=checkedAt) throw conflict();
          transaction.update(pointerRef,{version:newVersion});
        });
        await completeOperation(parts,operationId);
        return {version:newVersion};
      } catch(error) {
        if(error?.code==="review-record-failed") throw error;
        if(error?.code==="conflict") {
          // A conflict is raised only by our pre-write pointer/lease checks,
          // so this immutable version is definitely not the active pointer.
          try {
            await secretManager.destroySecretVersion({
              name:secretName+"/versions/"+newVersion
            });
          } catch {
            await recordReview(parts,operationId,"conflict_cleanup_failed");
            const cleanupError=new Error("orphaned secret version cleanup failed");
            cleanupError.code="cleanup-failed";
            throw cleanupError;
          }
          await completeOperation(parts,operationId);
          throw error;
        }
        // A non-conflict transaction error may have an ambiguous commit
        // outcome. Keep the version rather than risk destroying an active one.
        await recordReview(parts,operationId,"pointer_commit_ambiguous");
        throw new Error("secret pointer update failed");
      }
    }
  });
}
