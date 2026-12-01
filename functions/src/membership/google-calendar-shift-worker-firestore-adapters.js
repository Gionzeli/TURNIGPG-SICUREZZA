const ID=/^[A-Za-z0-9_-]{1,128}$/;
function fail(code,message){const error=new Error(message);error.code=code;throw error;}

/** Trusted read-only Firestore lookups for the internal Calendar outbox worker. */
export function createGoogleCalendarShiftWorkerFirestoreAdapters({firestore}){
 if(!firestore||typeof firestore.doc!=="function")throw new TypeError("Trusted Firestore is required.");
 return Object.freeze({
  async loadActiveConnection({accountId,connectionId}){
   if(!ID.test(accountId??"")||!ID.test(connectionId??""))fail("invalid-argument","Calendar connection selector is invalid.");
   const snapshot=await firestore.doc("accounts/"+accountId+"/googleCalendarConnections/"+connectionId).get();
   if(!snapshot.exists)return null;
   const value=snapshot.data();
   if(!value||value.accountId!==accountId||value.connectionId!==connectionId||
    value.provider!=="google_calendar_api"||value.status!=="active"||
    typeof value.calendarId!=="string"||!value.calendarId||value.calendarId.length>256||
    typeof value.clientId!=="string"||!value.clientId||
    typeof value.secretRef!=="string"||
    !value.secretRef.startsWith("google-calendar/"+accountId+"/"+connectionId+"/")){
    fail("failed-precondition","Google Calendar connection metadata is invalid or inactive.");
   }
   return Object.freeze({accountId,connectionId,provider:value.provider,status:value.status,
    calendarId:value.calendarId,clientId:value.clientId,secretRef:value.secretRef});
  },
  async loadCurrentShiftState({accountId,shiftId}){
   if(!ID.test(accountId??"")||!ID.test(shiftId??""))fail("invalid-argument","Calendar shift selector is invalid.");
   const snapshot=await firestore.doc("accounts/"+accountId+"/employeeShifts/"+shiftId).get();
   if(!snapshot.exists)return null;
   const value=snapshot.data();
   if(!value||value.accountId!==accountId||!Number.isSafeInteger(value.revision)||value.revision<1||
    !["active","deleted"].includes(value.status))fail("failed-precondition","Calendar source shift metadata is invalid.");
   return Object.freeze({status:value.status,revision:value.revision});
  }
 });
}
