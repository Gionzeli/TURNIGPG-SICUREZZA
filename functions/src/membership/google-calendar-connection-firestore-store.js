const ID=/^[A-Za-z0-9_-]{1,128}$/;
const OPAQUE=/^[A-Za-z0-9_-]{16,128}$/;
const VERSION=/^[1-9][0-9]{0,19}$/;
const PROVIDER="google_calendar_api";
const REQUIRED_SCOPES=new Set(["https://www.googleapis.com/auth/calendar.events","openid","email"]);
function fail(code,message){const error=new Error(message);error.code=code;throw error;}
function validScopeList(scopes){
  return Array.isArray(scopes)&&scopes.length<=20&&
    scopes.every(x=>typeof x==="string"&&x.length<=256)&&
    [...REQUIRED_SCOPES].every(scope=>scopes.includes(scope));
}
function secretParts(secretRef){
  const match=typeof secretRef==="string"&&/^google-calendar\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/[A-Za-z0-9_-]{16,128}$/.exec(secretRef);
  return match?{accountId:match[1],connectionId:match[2]}:null;
}

/**
 * Admin-SDK-only Calendar connection metadata state machine.
 * It stores references and verified identity metadata only; OAuth tokens
 * are accepted exclusively by the Secret Manager vault.
 */
export function createGoogleCalendarConnectionFirestoreStore({firestore,now=()=>Date.now()}){
  if(!firestore||typeof firestore.doc!=="function"||typeof firestore.runTransaction!=="function")
    throw new TypeError("Google Calendar connection Firestore dependency is required.");
  function refFor(accountId,connectionId){
    if(!ID.test(accountId??"")||!ID.test(connectionId??""))fail("invalid-argument","Google Calendar connection scope is invalid.");
    return firestore.doc("accounts/"+accountId+"/googleCalendarConnections/"+connectionId);
  }
  function clock(){const value=now();if(!Number.isSafeInteger(value)||value<1)fail("unavailable","Google Calendar connection clock is invalid.");return value;}
  return Object.freeze({
    async createProvisioning({accountId,connectionId,ownerUid,provider,calendarAddress,providerUserId,calendarId,clientId,scopes}){
      if(provider!==PROVIDER||!ID.test(ownerUid??"")||
        typeof calendarAddress!=="string"||calendarAddress.length>254||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(calendarAddress)||
        typeof providerUserId!=="string"||providerUserId.length<1||providerUserId.length>256||
        calendarId!=="primary"||typeof clientId!=="string"||clientId.length<8||clientId.length>256||
        !validScopeList(scopes))fail("invalid-argument","Google Calendar provisioning metadata is invalid.");
      const ref=refFor(accountId,connectionId),createdAt=clock();
      await firestore.runTransaction(async tx=>{
        const snapshot=await tx.get(ref);
        if(snapshot?.exists)fail("already-exists","Google Calendar connection already exists.");
        tx.create(ref,{accountId,connectionId,ownerUid,provider,status:"provisioning",
          calendarAddress:calendarAddress.trim().toLowerCase(),providerUserId,calendarId,
          clientId,scopes:[...new Set(scopes)],createdAt,secretRef:null,credentialVersion:null});
      });
      return Object.freeze({status:"provisioning",connectionId});
    },
    async attachCredentials({accountId,connectionId,ownerUid,secretRef,credentialVersion}){
      const parts=secretParts(secretRef);
      if(!parts||parts.accountId!==accountId||parts.connectionId!==connectionId||
        !ID.test(ownerUid??"")||typeof credentialVersion!=="string"||!VERSION.test(credentialVersion))
        fail("invalid-argument","Google Calendar credential reference is invalid.");
      const ref=refFor(accountId,connectionId);
      await firestore.runTransaction(async tx=>{
        const snapshot=await tx.get(ref),current=snapshot?.data?.()||{};
        if(!snapshot?.exists||current.ownerUid!==ownerUid||current.provider!==PROVIDER||
          current.status!=="provisioning"||current.secretRef!==null||current.credentialVersion!==null)
          fail("failed-precondition","Google Calendar connection is not awaiting credentials.");
        tx.update(ref,{secretRef,credentialVersion,credentialsAttachedAt:clock()});
      });
      return true;
    },
    async activate({accountId,connectionId,ownerUid}){
      const ref=refFor(accountId,connectionId);
      await firestore.runTransaction(async tx=>{
        const snapshot=await tx.get(ref),current=snapshot?.data?.()||{};
        if(!snapshot?.exists||current.ownerUid!==ownerUid||current.provider!==PROVIDER||
          current.status!=="provisioning"||!secretParts(current.secretRef)||
          secretParts(current.secretRef).accountId!==accountId||
          secretParts(current.secretRef).connectionId!==connectionId||
          typeof current.credentialVersion!=="string"||!VERSION.test(current.credentialVersion)||
          !validScopeList(current.scopes)||current.calendarId!=="primary")
          fail("failed-precondition","Google Calendar connection cannot be activated.");
        tx.update(ref,{status:"active",connectedAt:clock()});
      });
      return Object.freeze({status:"active",connectionId});
    },
    async markProvisioningFailed({accountId,connectionId,ownerUid,secretRef=null,cleanupRequired=false}){
      const parts=secretRef===null?null:secretParts(secretRef);
      if(!ID.test(ownerUid??"")||typeof cleanupRequired!=="boolean"||
        (cleanupRequired!==Boolean(parts))||(secretRef!==null&&!parts)||
        (parts&&(parts.accountId!==accountId||parts.connectionId!==connectionId)))
        fail("invalid-argument","Google Calendar provisioning cleanup identity is invalid.");
      const ref=refFor(accountId,connectionId);
      await firestore.runTransaction(async tx=>{
        const snapshot=await tx.get(ref),current=snapshot?.data?.()||{};
        if(!snapshot?.exists||current.ownerUid!==ownerUid||current.provider!==PROVIDER||
          !["provisioning","cleanup_required"].includes(current.status)||
          (current.secretRef!==null&&current.secretRef!==secretRef))
          fail("failed-precondition","Google Calendar provisioning cleanup compare-and-set failed.");
        tx.update(ref,{
          status:cleanupRequired?"cleanup_required":"failed",
          ...(cleanupRequired?{secretRef}:{}),
          provisioningFailedAt:clock(),
          cleanupRequired
        });
      });
      return Object.freeze({status:cleanupRequired?"cleanup_required":"failed"});
    },
    async markProvisioningRevoked({accountId,connectionId,ownerUid,secretRef}){
      const parts=secretParts(secretRef);
      if(!parts||parts.accountId!==accountId||parts.connectionId!==connectionId||!ID.test(ownerUid??""))
        fail("invalid-argument","Google Calendar provisioning revocation identity is invalid.");
      const ref=refFor(accountId,connectionId);
      await firestore.runTransaction(async tx=>{
        const snapshot=await tx.get(ref),current=snapshot?.data?.()||{};
        if(!snapshot?.exists||current.ownerUid!==ownerUid||current.provider!==PROVIDER||
          current.status!=="cleanup_required"||current.secretRef!==secretRef)
          fail("failed-precondition","Google Calendar provisioning revocation compare-and-set failed.");
        tx.update(ref,{status:"revoked",cleanupRequired:false,revokedAt:clock()});
      });
      return Object.freeze({status:"revoked"});
    },
    async markRevoking({accountId,connectionId,ownerUid,expectedSecretRef}){
      const ref=refFor(accountId,connectionId);
      await firestore.runTransaction(async tx=>{
        const snapshot=await tx.get(ref),current=snapshot?.data?.()||{};
        if(!snapshot?.exists||current.ownerUid!==ownerUid||current.provider!==PROVIDER||
          current.secretRef!==expectedSecretRef||
          !["active","revoking"].includes(current.status))
          fail("failed-precondition","Google Calendar connection revocation compare-and-set failed.");
        if(current.status==="active")tx.update(ref,{status:"revoking",revokingAt:clock()});
      });
      return true;
    },
    async listRevocationCandidates({accountId,limit=25}){
      if(!ID.test(accountId??"")||!Number.isSafeInteger(limit)||limit<1||limit>100)
        fail("invalid-argument","Google Calendar revocation scan bounds are invalid.");
      const snapshot=await firestore.collection("accounts/"+accountId+"/googleCalendarConnections")
        .where("status","in",["cleanup_required","revoking"]).limit(limit).get();
      return Object.freeze((snapshot.docs||[]).flatMap(doc=>{
        const value=doc.data?.()||{};
        const parts=secretParts(value.secretRef);
        if(!parts||parts.accountId!==accountId||parts.connectionId!==doc.id||
          value.accountId!==accountId||value.connectionId!==doc.id||
          value.provider!==PROVIDER||!ID.test(value.ownerUid??"")||
          !["cleanup_required","revoking"].includes(value.status)||
          (value.status==="cleanup_required"&&value.cleanupRequired!==true))return [];
        return [Object.freeze({accountId,connectionId:doc.id,ownerUid:value.ownerUid,
          provider:PROVIDER,status:value.status,secretRef:value.secretRef})];
      }));
    },
    async loadRevocationCandidate({accountId,connectionId}){
      const snapshot=await refFor(accountId,connectionId).get();
      if(!snapshot?.exists)return null;
      const value=snapshot.data(),parts=secretParts(value.secretRef);
      if(!parts||parts.accountId!==accountId||parts.connectionId!==connectionId||
        value.accountId!==accountId||value.connectionId!==connectionId||
        value.provider!==PROVIDER||!ID.test(value.ownerUid??"")||
        !["cleanup_required","revoking"].includes(value.status)||
        (value.status==="cleanup_required"&&value.cleanupRequired!==true))return null;
      return Object.freeze({accountId,connectionId,ownerUid:value.ownerUid,
        provider:PROVIDER,status:value.status,secretRef:value.secretRef});
    },
    async markRevoked({accountId,connectionId,ownerUid,expectedSecretRef}){
      const parts=secretParts(expectedSecretRef);
      if(!parts||parts.accountId!==accountId||parts.connectionId!==connectionId||!ID.test(ownerUid??""))
        fail("invalid-argument","Google Calendar revocation completion identity is invalid.");
      const ref=refFor(accountId,connectionId);
      await firestore.runTransaction(async tx=>{
        const snapshot=await tx.get(ref),current=snapshot?.data?.()||{};
        if(!snapshot?.exists||current.accountId!==accountId||current.connectionId!==connectionId||
          current.ownerUid!==ownerUid||current.provider!==PROVIDER||
          current.secretRef!==expectedSecretRef||
          !["cleanup_required","revoking"].includes(current.status)||
          (current.status==="cleanup_required"&&current.cleanupRequired!==true))
          fail("failed-precondition","Google Calendar revocation completion compare-and-set failed.");
        tx.update(ref,{status:"revoked",cleanupRequired:false,revokedAt:clock()});
      });
      return Object.freeze({status:"revoked"});
    },
    async loadActive({accountId,connectionId}){
      const snapshot=await refFor(accountId,connectionId).get();
      if(!snapshot?.exists)return null;
      const value=snapshot.data();
      if(value.accountId!==accountId||value.connectionId!==connectionId||
        value.provider!==PROVIDER||value.status!=="active"||
        !secretParts(value.secretRef)||secretParts(value.secretRef).accountId!==accountId||
        secretParts(value.secretRef).connectionId!==connectionId||
        typeof value.credentialVersion!=="string"||!VERSION.test(value.credentialVersion)||
        value.calendarId!=="primary"||typeof value.clientId!=="string"||
        !validScopeList(value.scopes))return null;
      return Object.freeze({...value});
    }
  });
}
