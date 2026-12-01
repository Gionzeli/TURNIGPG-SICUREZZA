import { buildGoogleCalendarEventFromShift } from "./google-calendar-shift-event-mapper.js";
import { googleCalendarEventIdForShift } from "./google-calendar-api-client.js";

const ID=/^[A-Za-z0-9_-]{1,128}$/;

/** Processes one durable outbox job. All OAuth material and connection metadata come from trusted server adapters. */
export function createGoogleCalendarShiftOutboxWorker({outbox,loadActiveConnection,loadCurrentShiftState,loadOAuthClientSecret,tokenLifecycle,calendarApi}){
 if(!outbox||typeof outbox.claim!=="function"||typeof outbox.complete!=="function"||typeof outbox.retry!=="function"||
  typeof loadActiveConnection!=="function"||typeof loadCurrentShiftState!=="function"||typeof loadOAuthClientSecret!=="function"||!tokenLifecycle||typeof tokenLifecycle.ensureFresh!=="function"||
  !calendarApi||typeof calendarApi.upsertEvent!=="function"||typeof calendarApi.deleteEvent!=="function")throw new TypeError("Google Calendar shift worker dependencies are required.");
 return Object.freeze({
  async process({accountId,jobId}){
   if(!ID.test(accountId??"")||!/^[a-f0-9]{64}$/.test(jobId??"")){const error=new Error("Google Calendar outbox job selector is invalid.");error.code="invalid-argument";throw error;}
   const lease=await outbox.claim({accountId,jobId});
   if(!lease)return Object.freeze({status:"already_complete"});
   try{
    const current=await loadCurrentShiftState({accountId,shiftId:lease.shiftId});
    const expectedStatus=lease.action==="delete"?"deleted":"active";
    if(!current||current.status!==expectedStatus||current.revision!==lease.revision){
      await outbox.complete({accountId,jobId,lease});
      return Object.freeze({status:"superseded",action:lease.action,shiftId:lease.shiftId});
    }
    const connection=await loadActiveConnection({accountId,connectionId:lease.connectionId});
    if(!connection||connection.status!=="active"||connection.provider!=="google_calendar_api"||
      typeof connection.secretRef!=="string"||typeof connection.clientId!=="string"||typeof connection.calendarId!=="string"){
      const error=new Error("Google Calendar connection is not active.");error.code="failed-precondition";throw error;
    }
    const clientSecret=await loadOAuthClientSecret();
    if(typeof clientSecret!=="string"||clientSecret.length<16){const error=new Error("Google Calendar OAuth client configuration is unavailable.");error.code="failed-precondition";throw error;}
    const token=await tokenLifecycle.ensureFresh({accountId,connectionId:lease.connectionId,provider:"google_calendar_api",
      secretRef:connection.secretRef,clientId:connection.clientId,clientSecret});
    if(!token||token.status!=="active"||typeof token.accessToken!=="string"||token.accessToken.length<16){
      const error=new Error("Google Calendar access token is unavailable.");error.code="unavailable";throw error;
    }
    if(lease.action==="upsert"){
      const event=buildGoogleCalendarEventFromShift(lease.shift);
      await calendarApi.upsertEvent({calendarId:connection.calendarId,event,accessToken:token.accessToken});
    }else{
      await calendarApi.deleteEvent({calendarId:connection.calendarId,eventId:googleCalendarEventIdForShift(lease.shiftId),accessToken:token.accessToken});
    }
    await outbox.complete({accountId,jobId,lease});
    return Object.freeze({status:"synced",action:lease.action,shiftId:lease.shiftId});
   }catch(error){
    const retry=await outbox.retry({accountId,jobId,lease,errorCode:error?.code||"unavailable"});
    return Object.freeze({status:retry.status,action:lease.action,shiftId:lease.shiftId,attempts:retry.attempts,nextAttemptAt:retry.nextAttemptAt});
   }
  }
 });
}
