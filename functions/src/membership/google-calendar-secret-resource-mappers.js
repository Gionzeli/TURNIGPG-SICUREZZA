import {createHash} from "node:crypto";

const ID=/^[A-Za-z0-9_-]{1,128}$/;
const OPAQUE=/^[A-Za-z0-9_-]{16,128}$/;
const PROJECT=/^(?:[a-z][a-z0-9-]{4,28}[a-z0-9]|[0-9]{6,20})$/;

function fail(code,message){const error=new Error(message);error.code=code;throw error;}
function isNotFound(error){return error?.code===5||error?.code===404||error?.code==="NOT_FOUND";}
function isAlreadyExists(error){return error?.code===6||error?.code===409||error?.code==="ALREADY_EXISTS";}

/**
 * Trusted Calendar Secret Manager resource and Firestore pointer mappers.
 * One Secret Manager resource is isolated per account/connection; each opaque
 * credential reference maps to a distinct Firestore version-pointer document.
 * Resource creation is explicit and idempotent; this module never stores tokens.
 */
export function createGoogleCalendarSecretResourceMappers({projectId,firestore,secretManager}){
 if(typeof projectId!=="string"||!PROJECT.test(projectId)||
  !firestore||typeof firestore.doc!=="function"||
  !secretManager||typeof secretManager.getSecret!=="function"||
  typeof secretManager.createSecret!=="function")
  throw new TypeError("Trusted Google Calendar Secret Manager mapper dependencies are required.");

 function partsFor(value){
  if(!value||!ID.test(value.accountId??"")||!ID.test(value.connectionId??"")||
   !OPAQUE.test(value.opaqueId??""))fail("invalid-argument","Google Calendar secret reference scope is invalid.");
  return value;
 }
 function secretIdFor({accountId,connectionId}){
  const digest=createHash("sha256").update("google-calendar-secret-resource:v1|")
   .update(accountId).update("|").update(connectionId).digest("hex").slice(0,40);
  return "google-calendar-"+digest;
 }
 function secretNameForRef(value){
  const parts=partsFor(value);
  return "projects/"+projectId+"/secrets/"+secretIdFor(parts);
 }
 function pointerRefForRef(value){
  const parts=partsFor(value);
  return firestore.doc("accounts/"+parts.accountId+
   "/googleCalendarConnections/"+parts.connectionId+
   "/credentialPointers/"+parts.opaqueId);
 }
 async function ensureSecretForConnection({accountId,connectionId}){
  if(!ID.test(accountId??"")||!ID.test(connectionId??""))
   fail("invalid-argument","Google Calendar Secret Manager connection scope is invalid.");
  const secretId=secretIdFor({accountId,connectionId});
  const name="projects/"+projectId+"/secrets/"+secretId;
  async function read(){
   try{
    const [secret]=await secretManager.getSecret({name});
    if(secret?.name!==name)fail("failed-precondition","Google Calendar Secret Manager resource identity mismatch.");
    return secret;
   }catch(error){
    if(isNotFound(error))return null;
    if(error?.code==="failed-precondition")throw error;
    fail("unavailable","Google Calendar Secret Manager resource lookup failed.");
   }
  }
  const existing=await read();
  if(existing)return Object.freeze({name,created:false});
  try{
   const [created]=await secretManager.createSecret({
    parent:"projects/"+projectId,secretId,
    secret:{
     replication:{automatic:{}},
     labels:{application:"turnigpg",provider:"google-calendar-api"}
    }
   });
   if(created?.name!==name)fail("unavailable","Google Calendar Secret Manager resource creation was not confirmed.");
   return Object.freeze({name,created:true});
  }catch(error){
   if(!isAlreadyExists(error)) {
    if(error?.code==="unavailable"||error?.code==="failed-precondition")throw error;
    fail("unavailable","Google Calendar Secret Manager resource creation failed.");
   }
   const raced=await read();
   if(!raced)fail("unavailable","Google Calendar Secret Manager resource creation could not be confirmed.");
   return Object.freeze({name,created:false});
  }
 }
 return Object.freeze({secretNameForRef,pointerRefForRef,ensureSecretForConnection});
}
